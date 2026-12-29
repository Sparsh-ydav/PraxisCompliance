// Compliance Checker API route — the core agent of PraxisCompliance.
// Accepts a blueprintId, retrieves relevant regulations + learned patterns,
// runs the compliance check (LLM or fallback), adds the exact measurement checks,
// and returns validated findings.

import type { NextRequest } from "next/server";
import { getBlueprintById } from "@/fixtures/blueprints";
import { LEARNED_PATTERNS } from "@/fixtures/learned-patterns";
import { FALLBACKS } from "@/fixtures/fallbacks";
import { retrieveRegulations, deriveTopics } from "@/lib/retriever";
import { callLLM } from "@/lib/llm";
import { checkMeasurements, withoutMeasured } from "@/lib/measurement-checks";
import { ComplianceAIResultSchema } from "@/lib/schemas";
import type { ComplianceResult } from "@/lib/schemas";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const blueprintId: unknown = body?.blueprintId;

    if (!blueprintId || typeof blueprintId !== "string") {
      return Response.json({ error: "blueprintId is required" }, { status: 400 });
    }

    const blueprint = getBlueprintById(blueprintId);
    if (!blueprint) {
      return Response.json({ error: `Blueprint '${blueprintId}' not found` }, { status: 404 });
    }

    const fallback = FALLBACKS[blueprintId];
    if (!fallback) {
      return Response.json({ error: `No fallback data for blueprint '${blueprintId}'` }, { status: 500 });
    }

    // 1. Retrieve relevant regulation clauses
    const topics = deriveTopics(blueprint);
    const clauses = retrieveRegulations(topics);

    // 2. Build the LLM prompt
    const prompt = buildCompliancePrompt(blueprint, clauses, LEARNED_PATTERNS);

    // 3. Call LLM (with Zod validation + fallback). There are only a few sample blueprints,
    //    so each successful AI result is saved for 24 hours and reused.
    const { result, usedFallback, checkedAt } = await callLLM<ComplianceResult>({
      prompt,
      schema: ComplianceAIResultSchema,
      fallback,
      agentName: "ComplianceChecker",
      reuseFor24Hours: true,
    });

    // 4. Add the exact measurement checks. They run in code on every request, so they are
    //    never saved with the AI result and also apply to the saved sample result.
    const exact = checkMeasurements(blueprint);
    const problems = result.findings.filter((finding) => finding.isProblem !== false);
    const others = withoutMeasured(problems, blueprint);
    const governanceNote =
      exact.length === 0 && others.length === result.findings.length
        ? result.governanceNote
        : `${usedFallback ? "Saved sample findings" : `Found by the AI against ${clauses.length} sample clauses`}: ${others.length}. Found by exact checks in code: ${exact.length}. Not a permit decision.`;

    return Response.json({ ...result, findings: [...others, ...exact], governanceNote, usedFallback, checkedAt });
  } catch (err) {
    console.error("[ComplianceChecker] Unhandled error:", err);
    return Response.json({ error: "Internal server error" }, { status: 500 });
  }
}

function buildCompliancePrompt(
  blueprint: ReturnType<typeof getBlueprintById>,
  clauses: ReturnType<typeof retrieveRegulations>,
  patterns: typeof LEARNED_PATTERNS
): string {
  const clauseText = clauses
    .map((c) => `[${c.id}] ${c.section} — ${c.title}\n${c.text}`)
    .join("\n\n");

  const patternText = patterns
    .map(
      (p) =>
        `[${p.id}] ${p.title} (confidence: ${p.confidenceLevel})\n${p.description}\nEnforcement: ${p.enforcementBehavior}`
    )
    .join("\n\n");

  return `You are a building permit compliance checker for a student prototype. Analyze the sample blueprint against the sample NBC 2016 clauses and sample reviewer patterns below. Return ONLY valid JSON matching the schema exactly.

## Blueprint Data
${JSON.stringify(blueprint, null, 2)}

## Relevant Regulation Clauses (${clauses.length} clauses)
${clauseText}

## Sample Reviewer Patterns (${patterns.length} patterns)
${patternText}

## Instructions
1. Check every regulation clause against the blueprint data.
2. Also apply the sample reviewer patterns — if a pattern indicates reviewers flag something, include it as a finding with source "learned_pattern".
3. List only real problems, where the blueprint breaks a clause or a pattern applies to it. If something meets its clause, leave it out. "isProblem" is false if your own detail says the blueprint complies.
4. For each finding, assign severity: "blocking" (must fix before permit) or "advisory" (should address, may be waived).
5. For each finding, cite the specific blueprint element in "evidence" (e.g. "Window W2, basement bedroom (south wall) — net clear opening: 16\" × 22\"").
6. Always include the governance note: "X issues found by the AI against N sample clauses. Not a permit decision."
7. If no issues are found, return an empty findings array and note: "No issues found by the AI against N sample clauses. Not a permit decision."

## Required JSON Schema
{
  "blueprintId": "${blueprint!.id}",
  "clausesChecked": <number of clauses checked>,
  "findings": [
    {
      "id": "f-<unique>",
      "issue": "<short issue title>",
      "detail": "<detailed explanation including specific dimensions/values>",
      "clauseId": "<regulation clause ID like FE-102>",
      "clauseCitation": "<section and title>",
      "evidence": "<specific blueprint element, e.g. Window W2, basement bedroom (south wall) — 16\" x 22\">",
      "severity": "blocking" | "advisory",
      "source": "written_code" | "learned_pattern",
      "confidence": <0.0 to 1.0>,
      "isProblem": true | false
    }
  ],
  "governanceNote": "<required governance framing>",
  "agentReasoning": "<brief explanation of what was checked and what was found; describe the clauses and patterns as sample ones, never as historical or official>"
}

Return only the JSON object, no markdown, no explanation.`;
}
