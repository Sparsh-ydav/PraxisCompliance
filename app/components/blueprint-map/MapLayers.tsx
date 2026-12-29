// The shapes drawn over the drawing. Lines keep their thickness at every zoom level.

import { memo } from "react";
import type { MapOpening, MapPoint, MapRoom } from "@/lib/blueprint-map";
import { DOOR_COLOR, INK_COLOR, LIGHT_COLOR, WINDOW_COLOR, type RoomName } from "./describe";
import type { LabelSpot } from "./geometry";

const toPoints = (corners: MapPoint[]) => corners.map(({ x, y }) => `${x},${y}`).join(" ");

function OpeningLine({ opening, width, color }: { opening: MapOpening; width: number; color: string }) {
  return (
    <line
      x1={opening.from.x}
      y1={opening.from.y}
      x2={opening.to.x}
      y2={opening.to.y}
      stroke={color}
      strokeWidth={width}
      vectorEffect="non-scaling-stroke"
    />
  );
}

/** A door is a solid bar and a window a double line, like on a real plan. */
function OpeningMark({ opening, slim }: { opening: MapOpening; slim: boolean }) {
  const isWindow = opening.type === "window";
  return (
    <>
      <OpeningLine opening={opening} width={slim ? 5 : 8} color="#ffffff" />
      <OpeningLine opening={opening} width={slim ? 3.5 : 5} color={isWindow ? WINDOW_COLOR : DOOR_COLOR} />
      {isWindow && <OpeningLine opening={opening} width={slim ? 1 : 1.5} color="#ffffff" />}
    </>
  );
}

/** All rooms and openings in their resting state. Memoised: hovering doesn't redraw it. */
export const BaseShapes = memo(function BaseShapes({
  rooms,
  openings,
  strong,
  slim,
}: {
  rooms: MapRoom[];
  openings: MapOpening[];
  strong: boolean; // the drawing is dimmed or hidden, so the shapes carry the plan
  slim: boolean; // thinner marks for a small map
}) {
  return (
    <>
      {rooms.map((room) => (
        <polygon
          key={room.id}
          points={toPoints(room.corners)}
          fill={INK_COLOR}
          fillOpacity={strong ? 0.08 : 0.045}
          stroke={INK_COLOR}
          strokeOpacity={strong ? 0.9 : 0.35}
          strokeWidth={strong ? 2 : 1}
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
        />
      ))}
      {openings.map((opening) => (
        <OpeningMark key={opening.id} opening={opening} slim={slim} />
      ))}
    </>
  );
});

/** Daylight in a room. It multiplies with the drawing, so printed names and lines stay black. */
function LitRoom({ room, strength }: { room: MapRoom; strength: number }) {
  return (
    <polygon
      points={toPoints(room.corners)}
      fill={LIGHT_COLOR}
      fillOpacity={strength}
      style={{ mixBlendMode: "multiply" }}
    />
  );
}

function RoomOutline({ room, selected, slim }: { room: MapRoom; selected: boolean; slim: boolean }) {
  const points = toPoints(room.corners);
  const width = (selected ? 3.5 : 2) * (slim ? 0.75 : 1);
  return (
    <g strokeLinejoin="round">
      <LitRoom room={room} strength={selected ? 0.8 : 0.4} />
      <polygon
        points={points}
        fill="none"
        stroke="#ffffff"
        strokeWidth={width + (slim ? 2 : 3.5)}
        vectorEffect="non-scaling-stroke"
      />
      <polygon
        points={points}
        fill="none"
        stroke={INK_COLOR}
        strokeWidth={width}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

function OpeningOutline({ opening, selected, slim }: { opening: MapOpening; selected: boolean; slim: boolean }) {
  const size = slim ? 0.7 : 1;
  return (
    <g strokeLinecap="round">
      <OpeningLine opening={opening} width={(selected ? 18 : 14) * size} color={INK_COLOR} />
      <OpeningLine opening={opening} width={(selected ? 11 : 10) * size} color="#ffffff" />
      <OpeningLine opening={opening} width={(selected ? 6 : 5) * size} color={INK_COLOR} />
      {opening.type === "window" && <OpeningLine opening={opening} width={1.5 * size} color="#ffffff" />}
    </g>
  );
}

/** The hovered and the selected item are lit and outlined, on top of everything else. */
export function Highlights({
  hovered,
  selected,
  joinedRooms,
  openings,
  slim,
}: {
  hovered: MapRoom | MapOpening | null;
  selected: MapRoom | MapOpening | null;
  joinedRooms: MapRoom[]; // rooms on both sides of a selected door
  openings: MapOpening[]; // doors and windows of the outlined rooms
  slim: boolean;
}) {
  const outline = (item: MapRoom | MapOpening, isSelected: boolean) =>
    "corners" in item ? (
      <RoomOutline room={item} selected={isSelected} slim={slim} />
    ) : (
      <OpeningOutline opening={item} selected={isSelected} slim={slim} />
    );

  return (
    <>
      {joinedRooms.map((room) => (
        <LitRoom key={room.id} room={room} strength={0.55} />
      ))}
      {selected && "corners" in selected && outline(selected, true)}
      {hovered && hovered.id !== selected?.id && outline(hovered, false)}
      {openings.map((opening) => (
        <OpeningMark key={opening.id} opening={opening} slim={slim} />
      ))}
      {selected && !("corners" in selected) && outline(selected, true)}
    </>
  );
}

// --- Room names, shown when the drawing is hidden (it has its own printed names) ---

export const RoomLabels = memo(function RoomLabels({
  rooms,
  names,
  spots,
}: {
  rooms: MapRoom[];
  names: Map<string, RoomName>;
  spots: Map<string, LabelSpot>;
}) {
  return rooms.map((room) => {
    const spot = spots.get(room.id);
    if (!spot) return null;
    return (
      <g
        key={`${room.id} ${room.name} ${room.dimensions}`} // new text is measured again
        data-room={room.id}
        data-half-width={spot.halfWidth}
        data-half-height={spot.halfHeight}
        // "--unscale" cancels the zoom, so the text keeps its size.
        style={{ transform: `translate(${spot.x}px, ${spot.y}px) scale(var(--unscale, 1))` }}
        visibility="hidden"
        textAnchor="middle"
      >
        <rect fill="#ffffff" fillOpacity="0.88" />
        <text className="font-sans" fontSize="13" fontWeight="600" fill={INK_COLOR}>
          {names.get(room.id)?.name}
        </text>
        {room.dimensions && (
          <text className="font-mono" fontSize="12" fontWeight="500" fill="#4d463c">
            {room.dimensions}
          </text>
        )}
      </g>
    );
  });
});

/** True when a room's label already shows everything a tooltip would say. */
export function isLabelled(layer: SVGGElement | null, room: MapRoom): boolean {
  const label = layer?.querySelector<SVGGElement>(`[data-room="${room.id}"]`);
  return label?.dataset.fit === "full" || (label?.dataset.fit === "name" && !room.dimensions);
}

/** Shows each name only where it fits inside its room at this zoom level. */
export function fitLabels(layer: SVGGElement, scale: number) {
  for (const label of layer.children as HTMLCollectionOf<SVGGElement>) {
    const [plate, name, size] = label.children as unknown as [SVGRectElement, SVGTextElement, SVGTextElement?];
    // Measure once. The text doesn't change size when the map zooms.
    label.dataset.nameWidth ??= String(name.getBBox().width);
    label.dataset.sizeWidth ??= String(size?.getBBox().width ?? 0);
    const nameWidth = Number(label.dataset.nameWidth) + 10;
    const fullWidth = Math.max(nameWidth, Number(label.dataset.sizeWidth) + 10);
    const roomWidth = Number(label.dataset.halfWidth) * 2 * scale - 4;
    const roomHeight = Number(label.dataset.halfHeight) * 2 * scale - 8;

    let fit = "none";
    if (nameWidth <= roomWidth && roomHeight >= 20) fit = "name";
    if (size && fullWidth <= roomWidth && roomHeight >= 36) fit = "full";
    if (label.dataset.fit === fit) continue;
    label.dataset.fit = fit;

    const isFull = fit === "full";
    const width = isFull ? fullWidth : nameWidth;
    const height = isFull ? 36 : 20;
    plate.setAttribute("x", String(-width / 2));
    plate.setAttribute("y", String(-height / 2));
    plate.setAttribute("width", String(width));
    plate.setAttribute("height", String(height));
    name.setAttribute("y", isFull ? "-3" : "4");
    size?.setAttribute("y", "12");
    size?.setAttribute("display", isFull ? "inline" : "none");
    label.setAttribute("visibility", fit === "none" ? "hidden" : "visible");
  }
}
