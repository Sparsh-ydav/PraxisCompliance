"use client";

import { useState } from "react";
import { LEARNED_PATTERNS } from "@/fixtures/learned-patterns";
import Choices from "@/app/components/Choices";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "stricter_than_code", label: "Stricter than the code" },
  { id: "lenient_than_code", label: "More lenient" },
];

const KINDS: Record<string, string> = {
  stricter_than_code: "Stricter than the code",
  lenient_than_code: "More lenient than the code",
};

export default function JurisdictionMemoryPanel() {
  const [filter, setFilter] = useState("all");
  const patterns = LEARNED_PATTERNS.filter((pattern) => filter === "all" || pattern.patternType === filter);

  return (
    <div>
      <p className="max-w-2xl text-lg">
        Hand-written examples of how a reviewer might apply the code. No past permits were analyzed. They cite sample
        correction letters, and are kept separate from the sample NBC 2016 clauses.
      </p>
      <Choices label="Show patterns" options={FILTERS} value={filter} onChange={setFilter} />

      <div className="mt-8 max-w-3xl space-y-2">
        {patterns.map((pattern) => (
          <details key={pattern.id}>
            <summary className="text-xl font-medium leading-snug tracking-tight underline-offset-4 hover:underline">
              {pattern.title}
            </summary>
            <div className="mt-2 space-y-2 pb-6 pl-6 text-base leading-relaxed">
              <p>{pattern.description}</p>
              <p>
                <span className="font-semibold">Sample reviewer behavior.</span> {pattern.enforcementBehavior}
              </p>
              <p className="text-sm text-muted">
                {KINDS[pattern.patternType] ?? "In line with the code"}. {pattern.codeReference}. From{" "}
                {pattern.evidenceCount} sample {pattern.evidenceCount === 1 ? "letter" : "letters"}:{" "}
                {pattern.sourceCases.join(", ")}.
              </p>
            </div>
          </details>
        ))}
      </div>
    </div>
  );
}
