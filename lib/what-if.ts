// One change to try on each sample blueprint. The rules that judge it are in lib/ripple-effect.ts.

import type { BlueprintChange } from "@/lib/schemas";

export interface WhatIf {
  question: string;
  action: string;
  undo: string;
  /** How the activity log and the results describe it. */
  summary: string;
  change: BlueprintChange;
  /** What moves on the drawing, which is not to scale. */
  drawing: { elementId: string; shift?: number; narrower?: number; lineLabel?: string };
}

export const WHAT_IFS: Record<string, WhatIf> = {
  "bp-clean": {
    question: "What if window W1 moved 900 mm east? The plan passes now, but this brings the window closer to the side property line.",
    action: "Move the window",
    undo: "Put the window back",
    summary: "Moved window W1 900 mm east.",
    change: { elementId: "W1", property: "position", delta: 900, unit: "mm" },
    drawing: { elementId: "W1", shift: 37 },
  },
  "bp-blocking": {
    question: "What if window W2 moved 300 mm east? Its size stays the same, so its findings stay open, and it ends up too close to the property line.",
    action: "Move the window",
    undo: "Put the window back",
    summary: "Moved window W2 300 mm east, same size.",
    change: { elementId: "W2", property: "position", delta: 300, unit: "mm" },
    drawing: { elementId: "W2", shift: 55 },
  },
  "bp-advisory": {
    question: "What if the kitchen extension were 5 inches narrower? That leaves more room at the side property line.",
    action: "Make it narrower",
    undo: "Put it back",
    summary: "Made the kitchen extension 5 inches narrower.",
    change: { elementId: "setback-side", property: "position", delta: 5, unit: "in" },
    drawing: { elementId: "rm-004", narrower: 12, lineLabel: "Side Property Line (6.09 ft)" },
  },
};
