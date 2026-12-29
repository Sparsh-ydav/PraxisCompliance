"use client";

import { useState } from "react";
import type { ComplianceFinding } from "@/lib/schemas";
import { getRemediationOptions } from "@/fixtures/remediations";
import { logAuditEvent } from "@/lib/audit-trail";

interface FindingCardProps {
  finding: ComplianceFinding;
  isSelected?: boolean;
  onSelect?: () => void;
  onViewEvidenceChain?: () => void;
  hasVisualEvidence?: boolean;
}

export default function FindingCard({
  finding,
  isSelected = false,
  onSelect,
  onViewEvidenceChain,
  hasVisualEvidence = true,
}: FindingCardProps) {
  const [showRemediations, setShowRemediations] = useState(false);

  const isResolved = finding.resolved === true;
  const isBlocking = finding.severity === "blocking";
  const canShowOnDrawing = Boolean(onSelect && hasVisualEvidence && finding.elementId);
  const remediations = getRemediationOptions(finding.id, finding.clauseId);

  const status = isResolved
    ? "Resolved by the change"
    : finding.isRippleEffect
      ? finding.rippleLabel || "Surfaced by recheck"
      : isBlocking
        ? "Must fix"
        : "Advisory";
  const source = [
    finding.checkedInCode && "Exact check, not AI",
    finding.source === "learned_pattern" ? "Sample pattern" : "Sample clause",
  ]
    .filter(Boolean)
    .join(". ");

  const toggleRemediations = () => {
    setShowRemediations(!showRemediations);
    if (!showRemediations) {
      logAuditEvent(
        "remediation_viewed",
        "Applicant",
        finding.id,
        `Viewed ${remediations.length} remediation options with tradeoffs for finding ${finding.id}`
      );
    }
  };

  return (
    <article className={isResolved ? "text-muted" : ""}>
      <p className={`text-base font-semibold ${isBlocking && !isResolved ? "text-alert" : "text-muted"}`}>{status}</p>
      <h4
        className={`mt-1 max-w-2xl text-2xl font-medium leading-tight tracking-tight ${isResolved ? "line-through" : ""}`}
      >
        {finding.issue}
      </h4>
      <p className="mt-3 max-w-2xl text-base leading-relaxed">{finding.detail}</p>
      <p className="mt-3 max-w-2xl text-sm text-muted">
        {source} {finding.clauseId}: {finding.clauseCitation}
        {finding.evidence && (
          <>
            <br />
            Evidence: {finding.evidence}
          </>
        )}
      </p>

      <p className="mt-2 flex flex-wrap gap-x-7 text-base font-semibold">
        {canShowOnDrawing && (
          <TextButton isOn={isSelected} onClick={onSelect!}>
            {isSelected ? "Shown on the drawing" : "Show on the drawing"}
          </TextButton>
        )}
        <TextButton isOpen={showRemediations} onClick={toggleRemediations}>
          {showRemediations ? "Hide fixes" : `Ways to fix it (${remediations.length})`}
        </TextButton>
        {onViewEvidenceChain && <TextButton onClick={onViewEvidenceChain}>Trace the evidence</TextButton>}
      </p>

      {showRemediations && (
        <div className="mt-4 max-w-2xl space-y-6 pl-6">
          {remediations.map((option) => (
            <div key={option.id}>
              <h5 className="text-lg font-medium leading-snug">{option.title}</h5>
              <p className="mt-1 text-base">{option.description}</p>
              <p className="mt-1 text-base text-muted">{option.tradeoff}</p>
              {(option.costEstimate || option.approvalLikelihood) && (
                <p className="mt-1 text-sm text-muted">
                  {[option.costEstimate, option.approvalLikelihood].filter(Boolean).join(". ")}
                </p>
              )}
            </div>
          ))}
          <p className="text-sm text-muted">Hand-written samples. Example figures, not quotes.</p>
        </div>
      )}
    </article>
  );
}

function TextButton({
  isOn,
  isOpen,
  onClick,
  children,
}: {
  isOn?: boolean;
  isOpen?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      aria-expanded={isOpen}
      onClick={onClick}
      className={`min-h-11 cursor-pointer underline-offset-4 hover:underline ${
        isOn ? "bg-daylight px-3 text-daylight-ink" : "text-accent"
      }`}
    >
      {children}
    </button>
  );
}
