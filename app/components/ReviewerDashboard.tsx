"use client";

import { useRef, useState } from "react";
import type { QueuedApplication, ApplicationStatus } from "@/fixtures/reviewer-queue";
import { QUEUED_APPLICATIONS, sortBySeverity } from "@/fixtures/reviewer-queue";
import FindingCard from "@/app/components/FindingCard";
import ApprovalReadinessGauge, { calculateReadinessScore } from "@/app/components/ApprovalReadinessGauge";
import AuditLog from "@/app/components/AuditLog";
import JurisdictionMemoryPanel from "@/app/components/JurisdictionMemoryPanel";
import Choices from "@/app/components/Choices";
import { logAuditEvent } from "@/lib/audit-trail";

type View = "queue" | "audit" | "jurisdiction";

const VIEWS: { id: View; label: string }[] = [
  { id: "queue", label: "Applications" },
  { id: "audit", label: "Activity" },
  { id: "jurisdiction", label: "Reviewer patterns" },
];

const TEXT_BUTTON =
  "min-h-11 cursor-pointer text-base font-semibold text-accent underline-offset-4 hover:underline disabled:cursor-default disabled:opacity-60";
const PAPER = "mt-4 bg-[#f3efe7] p-6 text-base leading-relaxed text-[#1c1610] sm:p-9";

export default function ReviewerDashboard() {
  const [view, setView] = useState<View>("queue");
  const [applications, setApplications] = useState<QueuedApplication[]>(sortBySeverity(QUEUED_APPLICATIONS));
  const [selectedApp, setSelectedApp] = useState<QueuedApplication | null>(null);
  const [draftLetter, setDraftLetter] = useState<string>("");
  const [usedFallback, setUsedFallback] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [letterError, setLetterError] = useState(false);

  // Session counters
  const [approvedAsIs, setApprovedAsIs] = useState(0);
  const [editedBeforeApproval, setEditedBeforeApproval] = useState(0);
  const [rejected, setRejected] = useState(0);

  // Letters already written this session, so opening a case again doesn't ask the AI again.
  const letters = useRef(new Map<string, { text: string; usedFallback: boolean }>());
  const openCase = useRef<string | null>(null);

  async function loadApplication(app: QueuedApplication) {
    openCase.current = app.id;
    setSelectedApp(app);
    setIsEditing(false);
    setLetterError(false);

    const known = letters.current.get(app.id);
    setDraftLetter(known?.text ?? "");
    setUsedFallback(known?.usedFallback ?? false);
    setLoading(!known);
    if (known) return;

    try {
      const res = await fetch("/api/correction-drafter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: app.id, mode: "reviewer" }),
      });
      if (!res.ok) throw new Error(`The letter route answered ${res.status}`);
      const data = await res.json();
      const letter = { text: data.letterText as string, usedFallback: data.usedFallback === true };
      letters.current.set(app.id, letter);
      if (openCase.current !== app.id) return; // another case was opened meanwhile
      setDraftLetter(letter.text);
      setUsedFallback(letter.usedFallback);
    } catch (err) {
      console.error("Loading the letter failed:", err);
      if (openCase.current === app.id) setLetterError(true);
    } finally {
      if (openCase.current === app.id) setLoading(false);
    }
  }

  function closeCase() {
    openCase.current = null;
    setSelectedApp(null);
  }

  function updateStatus(appId: string, newStatus: ApplicationStatus, wasEdited: boolean = false) {
    const targetApp = applications.find((a) => a.id === appId);
    const targetName = targetApp ? `${targetApp.applicantName} (${targetApp.caseNumber})` : appId;

    setApplications((prev) =>
      prev.map((app) => (app.id === appId ? { ...app, status: newStatus } : app))
    );

    if (newStatus === "approved") {
      if (wasEdited) {
        setEditedBeforeApproval((prev) => prev + 1);
        logAuditEvent(
          "reviewer_approved",
          "Reviewer",
          targetName,
          `Marked as approved in this demo after opening the letter for edits. Nothing was issued.`
        );
      } else {
        setApprovedAsIs((prev) => prev + 1);
        logAuditEvent(
          "reviewer_approved",
          "Reviewer",
          targetName,
          `Marked as approved in this demo. Nothing was issued.`
        );
      }
    } else if (newStatus === "rejected") {
      setRejected((prev) => prev + 1);
      logAuditEvent(
        "reviewer_rejected",
        "Reviewer",
        targetName,
        `Marked as rejected in this demo. Nothing was sent.`
      );
    }

    closeCase();
  }

  const pendingApps = applications.filter((app) => app.status === "pending");
  const decided = [
    approvedAsIs && `${approvedAsIs} approved as is`,
    editedBeforeApproval && `${editedBeforeApproval} edited and approved`,
    rejected && `${rejected} rejected`,
  ].filter(Boolean);

  if (selectedApp) {
    return (
      <main className="px-5 pt-10 sm:px-10 sm:pt-16 lg:px-14">
        <button type="button" onClick={closeCase} className={TEXT_BUTTON}>
          Back to all applications
        </button>
        <h1 className="mt-4 text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl">
          {selectedApp.applicantName}
        </h1>
        <p className="mt-5 text-lg text-muted">
          {selectedApp.projectType}, {selectedApp.projectAddress}. Case {selectedApp.caseNumber}, filed{" "}
          {selectedApp.submittedDate}.
        </p>

        <div className="mt-16 grid gap-x-16 gap-y-16 lg:grid-cols-2">
          <div>
            <ApprovalReadinessGauge
              score={calculateReadinessScore(selectedApp.blockingCount, selectedApp.advisoryCount)}
              blockingCount={selectedApp.blockingCount}
              advisoryCount={selectedApp.advisoryCount}
            />
            <h2 className="sr-only">Findings</h2>
            {selectedApp.findings.length > 0 ? (
              <div className="mt-16 space-y-14">
                {selectedApp.findings.map((finding) => (
                  <FindingCard key={finding.id} finding={finding} />
                ))}
              </div>
            ) : (
              <p className="mt-10 text-lg">No issues in the saved findings for this sample application.</p>
            )}
          </div>

          <div className="lg:sticky lg:top-10 lg:self-start">
            <h2 className="text-2xl font-medium leading-tight tracking-tight">
              {isEditing ? "Edit the letter" : "Draft letter"}
            </h2>
            {usedFallback && (
              <p role="status" className="mt-3 w-fit bg-daylight px-4 py-2 text-base font-semibold text-daylight-ink">
                Showing a saved sample result
              </p>
            )}
            {isEditing ? (
              <textarea
                aria-label="Letter text"
                value={draftLetter}
                onChange={(e) => {
                  setDraftLetter(e.target.value);
                  letters.current.set(selectedApp.id, { text: e.target.value, usedFallback });
                }}
                className={`${PAPER} block h-[70svh] w-full resize-y outline-none focus:ring-4 focus:ring-daylight`}
              />
            ) : (
              <p
                aria-busy={loading}
                className={`${PAPER} max-h-[70svh] overflow-y-auto whitespace-pre-wrap wrap-anywhere`}
              >
                {loading ? "Writing the letter…" : letterError ? "The letter didn't load." : draftLetter}
              </p>
            )}

            {letterError && (
              <button type="button" onClick={() => loadApplication(selectedApp)} className={TEXT_BUTTON}>
                Try again
              </button>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-x-7 gap-y-2">
              <button
                type="button"
                disabled={loading || letterError}
                onClick={() => {
                  setIsEditing(false);
                  updateStatus(selectedApp.id, "approved", isEditing);
                }}
                className="h-13 cursor-pointer bg-daylight px-7 text-base font-semibold text-daylight-ink transition-colors hover:bg-foreground hover:text-background disabled:cursor-default disabled:opacity-60"
              >
                {isEditing ? "Mark as approved with edits" : "Mark as approved"}
              </button>
              {isEditing ? (
                <button type="button" onClick={() => setIsEditing(false)} className={TEXT_BUTTON}>
                  Stop editing
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={loading || letterError}
                    onClick={() => {
                      setIsEditing(true);
                      logAuditEvent(
                        "reviewer_edited",
                        "Reviewer",
                        selectedApp.caseNumber,
                        "Reviewer opened draft correction letter for manual edits."
                      );
                    }}
                    className={TEXT_BUTTON}
                  >
                    Edit the letter
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (confirm("Reject this application?")) updateStatus(selectedApp.id, "rejected");
                    }}
                    className={TEXT_BUTTON}
                  >
                    Reject
                  </button>
                </>
              )}
            </div>
            <p className="mt-3 text-base text-muted">A demo: nothing is sent or issued.</p>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="px-5 pt-10 sm:px-10 sm:pt-16 lg:px-14">
      <h1 className="text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl lg:text-8xl">
        {pendingApps.length > 0 ? `${pendingApps.length} waiting` : "All done"}
      </h1>
      <p className="mt-6 max-w-2xl text-lg">
        Sample applications with saved sample findings, the most serious first.
        {decided.length > 0 && ` This session: ${decided.join(", ")}.`}
      </p>
      <Choices label="Show" options={VIEWS} value={view} onChange={(id) => setView(id as View)} />

      <div className="mt-12">
        {view === "audit" && <AuditLog />}
        {view === "jurisdiction" && <JurisdictionMemoryPanel />}
        {view === "queue" && (
          <ul className="space-y-2">
            {pendingApps.map((app) => (
              <li key={app.id}>
                <button
                  type="button"
                  onClick={() => loadApplication(app)}
                  className="group flex w-full max-w-5xl cursor-pointer flex-wrap items-baseline justify-between gap-x-10 py-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-3xl font-light leading-tight tracking-[-0.03em] decoration-1 underline-offset-[0.14em] group-hover:underline sm:text-4xl">
                      {app.applicantName}
                    </span>
                    <span className="mt-1 block text-base text-muted">
                      {app.projectType}, {app.projectAddress}. Case {app.caseNumber}, filed {app.submittedDate}.
                    </span>
                  </span>
                  <span className={`text-lg font-medium ${app.blockingCount > 0 ? "text-alert" : "text-muted"}`}>
                    {[
                      app.blockingCount > 0 && `${app.blockingCount} to fix`,
                      app.advisoryCount > 0 && `${app.advisoryCount} to consider`,
                    ]
                      .filter(Boolean)
                      .join(", ") || "No issues"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
