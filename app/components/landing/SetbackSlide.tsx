"use client";

import { useRef, useState, type PointerEvent } from "react";
import { INK_COLOR, WINDOW_COLOR } from "@/app/components/blueprint-map/describe";
import { BLUEPRINT_BLOCKING } from "@/fixtures/blueprints";

// Window W2 of Blueprint B, sliding towards the property line. Limits: sample clauses SB-203 and SB-208.
const START_FT = BLUEPRINT_BLOCKING.setbacks.side;
const NEEDED_FT = 6;
const WAIVER_FT = 0.5;
const FURTHEST_IN = 18;

const PIXELS_PER_INCH = 9;
const WINDOW_X = 70;
const LINE_X = 420;
const ALERT_COLOR = "#97290f";

export default function SetbackSlide() {
  const [moved, setMoved] = useState(0); // inches towards the line
  const drag = useRef<{ x: number; moved: number; inchesPerPixel: number } | null>(null);

  const distance = START_FT - moved / 12;
  const short = NEEDED_FT - distance;
  const isShort = short > 0.001;
  const verdict = !isShort
    ? "Passes. Slide the window towards the line."
    : short <= WAIVER_FT + 0.001
      ? "Too close, but a reviewer could waive this much."
      : "Too close. Fixing one problem can cause another.";

  const set = (inches: number) => setMoved(Math.min(FURTHEST_IN, Math.max(0, inches)));
  const end = () => {
    drag.current = null;
  };
  const onPointerDown = (event: PointerEvent<SVGGElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const svg = event.currentTarget.ownerSVGElement!;
    drag.current = { x: event.clientX, moved, inchesPerPixel: 480 / svg.clientWidth / PIXELS_PER_INCH };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current) return;
    if (event.buttons === 0) return end();
    set(drag.current.moved + (event.clientX - drag.current.x) * drag.current.inchesPerPixel);
  };

  const x = WINDOW_X + moved * PIXELS_PER_INCH;
  const color = isShort ? ALERT_COLOR : INK_COLOR;

  return (
    <div>
      <p className="flex items-end gap-4">
        <span
          className={`-ml-[0.04em] text-[min(9rem,30vw)] font-light leading-[0.78] tracking-[-0.06em] ${isShort ? "text-alert" : ""}`}
          style={{ fontStretch: `${125 - (moved / FURTHEST_IN) * 63}%` }}
        >
          {distance.toFixed(1)}
        </span>
        <span className="text-xl leading-none text-muted">ft to the property line</span>
      </p>

      <svg viewBox="0 0 480 190" aria-hidden className="mt-8 block w-full bg-[#f3efe7]" fontFamily="var(--font-sans)">
        <path d="M0 70H380" stroke={INK_COLOR} strokeWidth="14" />
        <path d="M380 0V77" stroke={INK_COLOR} strokeWidth="14" />
        <path d={`M${LINE_X} 0V190`} stroke={color} strokeWidth="2" strokeDasharray="9 6" />
        <g
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={end}
          onPointerCancel={end}
          className="cursor-ew-resize touch-pan-y"
        >
          <rect x={x - 14} y="36" width="128" height="68" fill="transparent" />
          <rect x={x} y="62" width="100" height="16" fill="#ffffff" stroke={WINDOW_COLOR} strokeWidth="4" />
          <path d={`M${x} 70h100`} stroke={WINDOW_COLOR} strokeWidth="2" />
          <rect x={x + 38} y="84" width="24" height="7" fill="#a8640c" />
        </g>
        <path d={`M${x + 100} 122v20M${x + 100} 132H${LINE_X}M${LINE_X} 122v20`} stroke={color} strokeWidth="2" />
        <text x={(x + 100 + LINE_X) / 2} y="164" textAnchor="middle" fontSize="17" fontWeight="600" fill={color}>
          {distance.toFixed(1)} ft
        </text>
      </svg>

      <input
        type="range"
        min={0}
        max={FURTHEST_IN}
        step={1}
        value={Math.round(moved)}
        onChange={(event) => set(Number(event.target.value))}
        aria-label="How far the window moves"
        aria-valuetext={`${distance.toFixed(1)} feet to the property line`}
        className="brass-slider mt-5 w-full"
      />
      <p role="status" className="mt-3 text-xl font-medium tracking-tight">
        {verdict}
      </p>
    </div>
  );
}
