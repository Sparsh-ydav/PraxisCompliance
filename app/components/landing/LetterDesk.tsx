"use client";

import { useState } from "react";

// Short versions of the saved sample findings for Blueprint B.
const ITEMS = [
  { id: "width", label: "Window too narrow", line: "Widen window W2 from 16 to at least 20 inches." },
  { id: "height", label: "Window too short", line: "Raise its clear height from 22 to at least 24 inches." },
  { id: "sill", label: "Sill too high", line: "Lower the sill from 50 to 44 inches or less." },
  { id: "smoke", label: "No smoke alarm plan", line: "Add a plan showing connected smoke alarms." },
];

/** Tick what you'd ask for, and the letter writes itself. */
export default function LetterDesk() {
  const [chosen, setChosen] = useState(() => new Set(["width", "sill"]));
  const lines = ITEMS.filter((item) => chosen.has(item.id));

  const toggle = (id: string) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };

  return (
    <div>
      <fieldset className="flex flex-wrap gap-2">
        <legend className="sr-only">Problems to put in the letter</legend>
        {ITEMS.map((item) => (
          <label key={item.id} className="cursor-pointer">
            <input type="checkbox" checked={chosen.has(item.id)} onChange={() => toggle(item.id)} className="peer sr-only" />
            <span className="flex min-h-11 items-center bg-beige-100 px-4 text-base font-semibold transition-colors hover:text-accent peer-checked:bg-daylight peer-checked:text-daylight-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
              {item.label}
            </span>
          </label>
        ))}
      </fieldset>

      <div aria-live="polite" className="mt-6 min-h-104 bg-[#f3efe7] p-6 text-base leading-relaxed text-[#1c1610] sm:p-10 sm:text-lg">
        <p className="text-sm">Sample letter. Not an official document.</p>
        <p className="mt-6">Dear Jennifer,</p>
        {lines.length > 0 ? (
          <>
            <p className="mt-4">
              Your basement bedroom plan needs {lines.length === 1 ? "one change" : `${lines.length} changes`}:
            </p>
            <ol className="mt-4 space-y-2">
              {lines.map((item, i) => (
                <li key={item.id} className="letter-line flex gap-4">
                  <span className="font-mono">{i + 1}</span>
                  <span className="font-medium">{item.line}</span>
                </li>
              ))}
            </ol>
            <p className="mt-4">Please send the drawings again when they are ready.</p>
          </>
        ) : (
          <p className="mt-4">You chose nothing to correct. This is not a permit or an approval.</p>
        )}
        <p className="mt-6">Sample Reviewer</p>
      </div>
    </div>
  );
}
