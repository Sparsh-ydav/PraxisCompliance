// Exact checks for the four measurements the AI tends to miss: window height, exit door width,
// hallway width and rear setback. Each compares a number in the sample blueprint with the limit
// in a sample clause from fixtures/regulations.ts. No AI is involved, so the result never varies.

import type { Blueprint } from "@/fixtures/blueprints";
import type { ComplianceFinding } from "@/lib/schemas";

const MIN_WINDOW_HEIGHT_IN = 24; // FE-102, same limit as lib/ripple-effect.ts
const MIN_EXIT_WIDTH_MM = 1000; // FE-104 (exit door) and FE-105 (hallway)
const MIN_REAR_SETBACK_FT = 25; // SB-204
const REAR_NEAR_MISS_FT = 1; // sample pattern lp-005: a note when the rear setback passes by no more than this

const inToMm = (inches: number) => Math.round(inches * 25.4);
const ftToM = (feet: number) => (feet * 0.3048).toFixed(2);

export function checkMeasurements(blueprint: Blueprint): ComplianceFinding[] {
  const findings: ComplianceFinding[] = [];
  const add = (finding: Omit<ComplianceFinding, "severity" | "source" | "confidence" | "checkedInCode">) =>
    findings.push({ ...finding, severity: "blocking", source: "written_code", confidence: 1, checkedInCode: true });

  const sleepingRooms = blueprint.rooms.filter((room) => room.isSleepingRoom);

  for (const room of sleepingRooms) {
    for (const opening of room.egressOpenings) {
      const height = opening.clearHeightInches;
      if (height >= MIN_WINDOW_HEIGHT_IN) continue;
      const name = opening.id ?? room.id;
      add({
        id: `check-window-height-${name}`,
        issue: `Escape window height is ${height} in (${inToMm(height)} mm), below the 24 in (600 mm) minimum`,
        detail: `The escape window in the ${room.name} has a clear height of ${height} inches. Sample clause FE-102 requires at least 24 inches (600 mm).`,
        clauseId: "FE-102",
        clauseCitation: "NBC 2016 Part 4, Clause 4.10 — Minimum clear opening height: 600 mm (24 inches)",
        evidence: `Window ${name}, ${room.name} — clear height: ${height} in`,
        elementId: opening.id,
      });
    }
  }

  const door = blueprint.primaryExitDoorWidthInches;
  if (inToMm(door) < MIN_EXIT_WIDTH_MM) {
    add({
      id: "check-exit-door",
      issue: `Exit door is ${door} in (${inToMm(door)} mm) wide, below the 39.4 in (1000 mm) minimum`,
      detail: `The primary exit door has a clear width of ${door} inches. Sample clause FE-104 requires at least 39.4 inches (1000 mm).`,
      clauseId: "FE-104",
      clauseCitation: "NBC 2016 Part 4, Clause 4.4.2 — Minimum exit door clear width: 1000 mm (39.4 inches)",
      evidence: `Primary exit door — clear width: ${door} in`,
    });
  }

  // FE-105 only covers hallways that lead out from a sleeping room.
  const hallway = blueprint.hallwayWidthInches;
  if (sleepingRooms.length > 0 && inToMm(hallway) < MIN_EXIT_WIDTH_MM) {
    add({
      id: "check-hallway",
      issue: `Hallway is ${hallway} in (${inToMm(hallway)} mm) wide, below the 39.4 in (1000 mm) minimum`,
      detail: `The hallway has a clear width of ${hallway} inches. Sample clause FE-105 requires at least 39.4 inches (1000 mm) for a hallway leading out from a bedroom.`,
      clauseId: "FE-105",
      clauseCitation: "NBC 2016 Part 4, Clause 4.5.1 — Minimum exit hallway clear width: 1000 mm (39.4 inches)",
      evidence: `Hallway — clear width: ${hallway} in`,
    });
  }

  const rear = smallestRearSetback(blueprint);
  if (rear < MIN_REAR_SETBACK_FT) {
    add({
      id: "check-rear-setback",
      issue: `Rear setback is ${rear} ft (${ftToM(rear)} m), below the 25 ft (7.5 m) minimum`,
      detail: `The smallest rear setback is ${rear} feet. Sample clause SB-204 requires at least 25 feet (7.5 m), or 3.0 m on constrained plots.`,
      clauseId: "SB-204",
      clauseCitation: "NBC 2016 Part 3, Clause 8.2.2 — Minimum rear open space: 7.5 m (25 feet)",
      evidence: `Rear setback — left: ${blueprint.setbacks.rearLeft} ft, right: ${blueprint.setbacks.rearRight} ft`,
    });
  }

  return findings;
}

const smallestRearSetback = ({ setbacks }: Blueprint) => Math.min(setbacks.rearLeft, setbacks.rearRight);

/**
 * Drops other findings about the four measurements above. The exact checks decide those, so a problem is never
 * listed twice and the AI can't report one that the numbers rule out.
 */
export function withoutMeasured(findings: ComplianceFinding[], blueprint: Blueprint): ComplianceFinding[] {
  const rearMargin = smallestRearSetback(blueprint) - MIN_REAR_SETBACK_FT;
  const isRearNearMiss = rearMargin >= 0 && rearMargin <= REAR_NEAR_MISS_FT;

  return findings.filter(({ clauseId, issue, source }) => {
    if (clauseId === "FE-104" || clauseId === "FE-105") return false;
    if (clauseId === "SB-204") return source === "learned_pattern" && isRearNearMiss;
    if (clauseId === "FE-102" || clauseId === "FE-103") {
      // These also cover window width, area and sill height, which are left to the AI.
      return !/height/i.test(issue) || /width|area|sill/i.test(issue);
    }
    return true;
  });
}
