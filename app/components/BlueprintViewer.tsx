"use client";

import type { Blueprint, SpatialElement } from "@/fixtures/blueprints";
import type { WhatIf } from "@/lib/what-if";
import { DOOR_COLOR, INK_COLOR, LIGHT_COLOR, WINDOW_COLOR } from "@/app/components/blueprint-map/describe";

interface BlueprintViewerProps {
  blueprint: Blueprint;
  highlightedElementId?: string | null;
  onElementClick?: (elementId: string) => void;
  /** The simulated change, once it is applied. */
  change?: WhatIf["drawing"];
  isRechecking?: boolean;
}

const ALERT_COLOR = "#97290f";

/** A sample blueprint on drafting paper. The highlighted part is lit, as on the map of an uploaded plan. */
export default function BlueprintViewer({
  blueprint,
  highlightedElementId,
  onElementClick,
  change,
  isRechecking = false,
}: BlueprintViewerProps) {
  const { viewBox, elements } = blueprint.spatialMetadata ?? { viewBox: { width: 320, height: 240 }, elements: [] };
  const isBasement = blueprint.id === "bp-blocking";
  const ofType = (...types: SpatialElement["type"][]) => elements.filter((element) => types.includes(element.type));
  const press = (element: SpatialElement) => ({
    onClick: () => onElementClick?.(element.elementId),
    className: onElementClick ? "cursor-pointer" : undefined,
  });

  return (
    <figure>
      <div className="bg-[#f3efe7]">
        <svg
          viewBox={`0 0 ${viewBox.width} ${viewBox.height}`}
          role="img"
          aria-label={`Drawing of ${blueprint.label}: ${elements.map((element) => element.label).join(", ")}`}
          className="block h-auto w-full"
          fontFamily="var(--font-sans)"
          fontSize="11"
          style={{ fontStretch: "88%" }}
        >
          {ofType("room").map((room) => {
            const { x, y, height } = room.bounds;
            const width = room.bounds.width - (change?.elementId === room.elementId ? (change.narrower ?? 0) : 0);
            const isLit = room.elementId === highlightedElementId;
            const [name, size] = room.label.split(" (");
            return (
              <g key={room.elementId} {...press(room)}>
                <rect
                  x={x}
                  y={y}
                  width={width}
                  height={height}
                  fill={isLit ? LIGHT_COLOR : "#ffffff"}
                  fillOpacity={isLit ? 0.55 : 0.6}
                  stroke={INK_COLOR}
                  strokeWidth="3.5"
                />
                <text x={x + width / 2} y={y + height / 2} textAnchor="middle" fill={INK_COLOR} fontWeight="600">
                  {name}
                </text>
                {size && (
                  <text x={x + width / 2} y={y + height / 2 + 15} textAnchor="middle" fill={INK_COLOR}>
                    {size.replace(")", "")}
                  </text>
                )}
              </g>
            );
          })}

          {ofType("setback").map((line) => {
            const { x, y, height } = line.bounds;
            const isTooClose = isBasement && Boolean(change);
            const isLit = line.elementId === highlightedElementId;
            return (
              <g key={line.elementId} {...press(line)}>
                {isLit && <rect x={x - 7} y={y} width="14" height={height} fill={LIGHT_COLOR} />}
                <line
                  x1={x}
                  y1={y}
                  x2={x}
                  y2={y + height}
                  stroke={isTooClose ? ALERT_COLOR : INK_COLOR}
                  strokeWidth={isTooClose ? 2.5 : 1.25}
                  strokeDasharray="7 4"
                />
                <text x={x} y={y - 9} textAnchor="middle" fill={isTooClose ? ALERT_COLOR : INK_COLOR}>
                  {change?.lineLabel ?? line.label}
                </text>
              </g>
            );
          })}

          {ofType("window", "door").map((opening) => {
            const { x, y, width, height } = opening.bounds;
            const isLit = opening.elementId === highlightedElementId;
            const isAbove = y < 50;
            const isUpright = height > width;
            return (
              <g
                key={opening.elementId}
                {...press(opening)}
                style={{
                  transform: `translateX(${change?.elementId === opening.elementId ? (change.shift ?? 0) : 0}px)`,
                }}
              >
                <g className="motion-safe:transition-transform motion-safe:duration-1000">
                  {isLit && <rect x={x - 6} y={y - 6} width={width + 12} height={height + 12} fill={LIGHT_COLOR} />}
                  <rect x={x - 1} y={y - 1} width={width + 2} height={height + 2} fill="#ffffff" />
                  <rect
                    x={x}
                    y={y}
                    width={width}
                    height={height}
                    fill={opening.type === "window" ? "#ffffff" : DOOR_COLOR}
                    stroke={opening.type === "window" ? WINDOW_COLOR : DOOR_COLOR}
                    strokeWidth="2"
                  />
                  <text
                    x={isUpright ? x + width + 8 : x + width / 2}
                    y={isUpright ? y + height / 2 + 4 : isAbove ? y - 9 : y + height + 16}
                    textAnchor={isUpright ? "start" : "middle"}
                    fill={INK_COLOR}
                    fontWeight="600"
                  >
                    {opening.elementId}
                  </text>
                </g>
              </g>
            );
          })}

          {isBasement && <DistanceToLine shift={change?.shift ?? 0} />}
        </svg>
      </div>
      <figcaption role="status" className="mt-2 text-sm text-muted">
        {isRechecking ? "Making the change and checking again…" : "Not to scale."}
      </figcaption>
    </figure>
  );
}

/** How far window W2 is from the east property line, before and after the simulated move. */
function DistanceToLine({ shift }: { shift: number }) {
  const isMoved = shift > 0;
  const from = 150 + shift;
  const color = isMoved ? ALERT_COLOR : INK_COLOR;
  return (
    <g>
      <path d={`M${from} 191v10M${from} 196H230M230 191v10`} stroke={color} strokeWidth="1.25" fill="none" />
      <text x="238" y="200" fill={color} fontWeight="600">
        {isMoved ? "5.0 ft" : "6.0 ft"}
      </text>
    </g>
  );
}
