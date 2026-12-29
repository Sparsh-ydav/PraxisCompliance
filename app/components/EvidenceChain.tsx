"use client";

import { useState } from "react";
import type { ComplianceFinding } from "@/lib/schemas";
import type { Blueprint } from "@/fixtures/blueprints";
import type { RippleEffectResult } from "@/lib/ripple-effect";
import { buildChangeImpactGraph, buildEvidenceGraph, type EvidenceGraphNode } from "@/lib/evidence-graph";

interface EvidenceChainProps {
  finding?: ComplianceFinding | null;
  rippleResult?: RippleEffectResult | null;
  blueprint?: Blueprint;
  onClose?: () => void;
}

type View = "evidence" | "impact";

function captionOf({ type, severity }: EvidenceGraphNode): string {
  if (type === "proposedChange") return "If this changes";
  if (type === "blueprintElement") return "On the drawing";
  if (type === "regulationClause") return "In the sample code";
  if (type === "historicalPattern") return "Related sample pattern";
  if (severity === "resolved") return "This finding goes away";
  return severity === "surfaced" ? "This problem appears" : "The finding";
}

/** Follows a finding back to its measurement and clause, or a simulated change on to what it affects. */
export default function EvidenceChain({ finding, rippleResult, blueprint, onClose }: EvidenceChainProps) {
  const [chosen, setChosen] = useState<View>(finding ? "evidence" : "impact");

  const graphs = {
    evidence: finding ? buildEvidenceGraph(finding, blueprint) : null,
    impact: rippleResult ? buildChangeImpactGraph(rippleResult, blueprint) : null,
  };
  const graph = graphs[chosen] ?? graphs.evidence ?? graphs.impact;
  if (!graph) return null;

  return (
    <section aria-label="Evidence" className="max-w-2xl">
      <p className="text-base text-muted">{graph.description}</p>

      {graphs.evidence && graphs.impact && (
        <p className="mt-2 flex gap-7 text-base font-semibold">
          {(["evidence", "impact"] as const).map((view) => (
            <button
              key={view}
              type="button"
              aria-pressed={graph === graphs[view]}
              onClick={() => setChosen(view)}
              className={`min-h-11 cursor-pointer underline-offset-4 hover:underline ${
                graph === graphs[view] ? "" : "text-accent"
              }`}
            >
              {view === "evidence" ? "This finding" : "The window move"}
            </button>
          ))}
        </p>
      )}

      <ol className="mt-4 space-y-5">
        {graph.nodes.map((node, index) => (
          <li key={`${node.id}-${index}`}>
            <p className="text-sm text-muted">{captionOf(node)}</p>
            <p className="text-lg font-medium leading-snug">{node.label}</p>
            {node.subtitle && <p className="mt-1 text-base text-muted">{node.subtitle}</p>}
          </li>
        ))}
      </ol>

      {onClose && finding && (
        <button
          type="button"
          onClick={onClose}
          className="mt-3 min-h-11 cursor-pointer text-base font-semibold text-accent underline-offset-4 hover:underline"
        >
          Close
        </button>
      )}
    </section>
  );
}
