import type { RegulationConflict } from "@/lib/conflict-detector";

export default function RegulationConflictCard({ conflict }: { conflict: RegulationConflict }) {
  return (
    <details className="group max-w-2xl">
      <summary className="text-lg font-medium leading-snug underline-offset-4 hover:underline">
        {conflict.title}
      </summary>
      <div className="mt-3 space-y-4 pb-4 pl-5 text-base leading-relaxed">
        <p>{conflict.conflictDescription}</p>
        {[conflict.clauseA, conflict.clauseB].map((clause) => (
          <p key={clause.id}>
            <span className="font-semibold">
              {clause.id}, {clause.section}.
            </span>{" "}
            {clause.requirement}
          </p>
        ))}
        <p>
          <span className="font-semibold">Suggested action (sample).</span> {conflict.recommendedResolution}
        </p>
      </div>
    </details>
  );
}
