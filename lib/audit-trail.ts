// In-memory session activity log.
// Phase 6 (item 24 Audit Trail): a plain array of actions from this session, newest first.
// Nothing is saved, and entries can be changed or cleared.

export type AuditActor = "Applicant" | "Reviewer" | "System Pipeline";

export type AuditActionType =
  | "compliance_check_run"
  | "findings_generated"
  | "ripple_simulation_run"
  | "recheck_completed"
  | "remediation_viewed"
  | "reviewer_approved"
  | "reviewer_edited"
  | "reviewer_rejected"
  | "conflict_detected"
  | "plan_reset";

export interface AuditEntry {
  id: string;
  timestamp: string; // ISO string
  actionType: AuditActionType;
  actor: AuditActor;
  targetId: string; // e.g. blueprintId or caseNumber
  summary: string;
  metadata?: Record<string, unknown>;
}

// In-memory store (starts empty, cleared when the page is refreshed)
const AUDIT_LOG_STORE: AuditEntry[] = [];

export function logAuditEvent(
  actionType: AuditActionType,
  actor: AuditActor,
  targetId: string,
  summary: string,
  metadata?: Record<string, unknown>
): AuditEntry {
  const entry: AuditEntry = {
    id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    timestamp: new Date().toISOString(),
    actionType,
    actor,
    targetId,
    summary,
    metadata,
  };

  AUDIT_LOG_STORE.unshift(entry); // Newest first
  return entry;
}

export function getAuditEvents(): AuditEntry[] {
  return [...AUDIT_LOG_STORE];
}

export function clearAuditEvents(): void {
  AUDIT_LOG_STORE.length = 0;
}
