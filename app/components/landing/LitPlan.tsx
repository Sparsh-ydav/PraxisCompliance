"use client";

import { useState } from "react";
import { DOOR_COLOR, INK_COLOR, LIGHT_COLOR, WINDOW_COLOR } from "@/app/components/blueprint-map/describe";

// A made-up plan to touch: it behaves like the map of an uploaded drawing.
const ROOMS = [
  { id: "living", name: "Living room", size: "18′ × 14′", x: 20, y: 20, w: 250, h: 190 },
  { id: "kitchen", name: "Kitchen", size: "14′ × 9′", x: 270, y: 20, w: 190, h: 120 },
  { id: "hall", name: "Hall", size: "14′ × 5′", x: 270, y: 140, w: 190, h: 70 },
  { id: "bedroom", name: "Bedroom", size: "16′ × 11′", x: 20, y: 210, w: 220, h: 150 },
  { id: "study", name: "Study", size: "16′ × 11′", x: 240, y: 210, w: 220, h: 150 },
];
const DOORS = [
  { id: "d1", joins: ["living", "hall"], x: 270, y: 155, w: 0, h: 40 },
  { id: "d2", joins: ["kitchen", "hall"], x: 340, y: 140, w: 44, h: 0 },
  { id: "d3", joins: ["living", "bedroom"], x: 90, y: 210, w: 44, h: 0 },
  { id: "d4", joins: ["hall", "study"], x: 370, y: 210, w: 44, h: 0 },
];
const WINDOWS = ["M80 20h90", "M330 20h70", "M20 250v70", "M300 360h90"];

const nameOf = (id: string) => ROOMS.find((room) => room.id === id)!.name;

export default function LitPlan() {
  const [chosen, setChosen] = useState("kitchen");
  const door = DOORS.find((item) => item.id === chosen);
  const room = ROOMS.find((item) => item.id === chosen);
  const lit = door ? door.joins : [chosen];

  // Pointing, tapping and tabbing all light a room.
  const lights = (id: string, label: string) => ({
    role: "button",
    tabIndex: 0,
    "aria-label": label,
    "aria-pressed": chosen === id,
    onPointerEnter: () => setChosen(id),
    onClick: () => setChosen(id),
    onFocus: () => setChosen(id),
    className: "cursor-pointer outline-none",
  });

  return (
    <div>
      <svg viewBox="0 0 480 380" className="block w-full bg-[#f3efe7]" fontFamily="var(--font-sans)" fill={INK_COLOR}>
        {ROOMS.map(({ id, name, x, y, w, h }) => (
          <g key={id} {...lights(id, name)}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={lit.includes(id) ? LIGHT_COLOR : "#ffffff"}
              className="motion-safe:transition-[fill] motion-safe:duration-300"
              stroke={INK_COLOR}
              strokeWidth="6"
            />
            <text x={x + w / 2} y={y + h / 2 + 5} textAnchor="middle" fontSize="16" fontWeight="600">
              {name}
            </text>
          </g>
        ))}
        {WINDOWS.map((path) => (
          <g key={path} fill="none">
            <path d={path} stroke="#ffffff" strokeWidth="7" />
            <path d={path} stroke={WINDOW_COLOR} strokeWidth="5" />
            <path d={path} stroke="#ffffff" strokeWidth="1.5" />
          </g>
        ))}
        {DOORS.map(({ id, joins, x, y, w, h }) => (
          <g key={id} {...lights(id, `Door from ${nameOf(joins[0])} to ${nameOf(joins[1])}`)}>
            <rect x={x - 14} y={y - 14} width={w + 28} height={h + 28} fill="transparent" />
            <path d={`M${x} ${y}h${w}v${h}`} stroke="#ffffff" strokeWidth={chosen === id ? 18 : 9} />
            <path d={`M${x} ${y}h${w}v${h}`} stroke={chosen === id ? INK_COLOR : DOOR_COLOR} strokeWidth={chosen === id ? 11 : 6} />
          </g>
        ))}
      </svg>
      <p role="status" className="mt-4 text-xl font-medium tracking-tight">
        {door ? `This door joins the ${door.joins.map(nameOf).join(" and the ").toLowerCase()}.` : `${room!.name}, ${room!.size}`}
      </p>
    </div>
  );
}
