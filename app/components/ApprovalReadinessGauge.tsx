interface ApprovalReadinessGaugeProps {
  score: number;
  blockingCount: number;
  advisoryCount: number;
  previousScore?: number | null;
  statusNote?: string | null;
}

/** Each finding takes a share of what is left, so one more problem always lowers the score. */
export function calculateReadinessScore(blockingCount: number, advisoryCount: number): number {
  return Math.round(100 * 0.8 ** blockingCount * 0.95 ** advisoryCount);
}

/** The score, as large as it matters. Its letters widen as it rises, like the number on the landing page. */
export default function ApprovalReadinessGauge({
  score,
  blockingCount,
  advisoryCount,
  previousScore,
  statusNote,
}: ApprovalReadinessGaugeProps) {
  const hasChanged = previousScore != null && previousScore !== score;
  const summary = [
    blockingCount > 0 && `${blockingCount} to fix`,
    advisoryCount > 0 && `${advisoryCount} to consider`,
  ].filter(Boolean);

  return (
    <div>
      <p className="flex items-end gap-4">
        <span className="sr-only">Readiness score: </span>
        <span
          className="-ml-[0.05em] text-[min(11rem,38vw)] font-light leading-[0.76] tracking-[-0.06em]"
          style={{ fontStretch: `${62 + score * 0.63}%` }}
        >
          {score}
        </span>
        <span className="text-xl leading-none text-muted">of 100</span>
      </p>
      <p className="mt-6 text-2xl font-medium leading-tight tracking-tight">
        {summary.length > 0 ? summary.join(", ") : "Nothing found in this check"}
        {hasChanged && <span className="text-muted">. It was {previousScore} before the change.</span>}
      </p>
      <p className="mt-2 max-w-md text-base text-muted">
        A demo score. It starts at 100, and each must-fix finding takes off 20% of what is left, each advisory one 5%.
        It is not an approval decision.
      </p>
      {statusNote && (
        <p role="status" className="mt-4 max-w-md text-base">
          {statusNote}
        </p>
      )}
    </div>
  );
}
