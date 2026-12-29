"use client";

import { useEffect, useState } from "react";
import type { AuditActionType, AuditEntry } from "@/lib/audit-trail";
import { getAuditEvents } from "@/lib/audit-trail";
import Choices from "@/app/components/Choices";

const ACTORS = [
  { id: "all", label: "Everyone" },
  { id: "Reviewer", label: "Reviewer" },
  { id: "Applicant", label: "Applicant" },
  { id: "System Pipeline", label: "System" },
];

const ACTIONS: Partial<Record<AuditActionType, string>> = {
  reviewer_approved: "Marked as approved",
  reviewer_rejected: "Marked as rejected",
  reviewer_edited: "Opened a letter to edit",
  ripple_simulation_run: "Moved a window",
  compliance_check_run: "Checked a plan",
  remediation_viewed: "Looked at fixes",
  plan_reset: "Reset the plan",
};

const formatTime = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function AuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>(getAuditEvents);
  const [actor, setActor] = useState("all");

  useEffect(() => {
    const interval = setInterval(() => setEntries(getAuditEvents()), 3000);
    return () => clearInterval(interval);
  }, []);

  const shown = entries.filter((entry) => actor === "all" || entry.actor === actor);

  return (
    <div>
      <p className="max-w-2xl text-lg">
        Actions from this session. They are kept in memory only, so refreshing the page clears them.
      </p>
      <Choices label="Show actions by" options={ACTORS} value={actor} onChange={setActor} />

      {shown.length === 0 ? (
        <p className="mt-8 text-lg text-muted">
          {entries.length === 0 ? "Nothing has happened yet in this session." : "Nothing by them yet."}
        </p>
      ) : (
        <ol className="mt-8 max-w-3xl space-y-6">
          {shown.map((entry) => (
            <li key={entry.id} className="flex gap-6">
              <time dateTime={entry.timestamp} className="w-20 shrink-0 font-mono text-base leading-7 text-muted">
                {formatTime(entry.timestamp)}
              </time>
              <div>
                <p className="text-lg font-medium leading-7">
                  {ACTIONS[entry.actionType] ?? entry.actionType.replace(/_/g, " ")}
                  {entry.targetId && <span className="font-normal text-muted"> {entry.targetId}</span>}
                </p>
                <p className="text-base text-muted">
                  {entry.actor}. {entry.summary}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
