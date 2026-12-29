// Measures how well a finished map follows the drawing. The AI sometimes gets a room's shape wrong, and then
// part of that room's outline runs across open floor, where no wall is drawn.
//
// Pure: no DOM, no dependencies.

import type { BlueprintMapData, MapPoint } from "./blueprint-map";
import { coverageAt, readDrawing, straightAxis, type Axis, type Drawing } from "./wall-drawing";

/** Lengths in image pixels, added up over the outlines of all rooms. */
export interface WallFit {
  onWall: number;
  offWall: number;
}

/** Outlines are checked in pieces of about this share of the image. */
const PIECE = 0.03;
/** How far from the outline a wall may be drawn. Wide enough for both faces of a hollow wall. */
const REACH = 0.006;
/** A piece is on a wall if at least this much of it is inked. */
const MIN_INKED = 0.5;
/** A map with more of its outlines off the walls than this deserves a second look. */
const MAX_OFF_WALL = 0.03;

export function measureFit(
  map: BlueprintMapData,
  pixels: { data: Uint8ClampedArray; width: number; height: number }
): WallFit {
  const fit: WallFit = { onWall: 0, offWall: 0 };
  const drawing = readDrawing(pixels);
  if (!drawing) return fit;

  const toPixels = (p: MapPoint): MapPoint => ({
    x: (p.x * drawing.width) / map.width,
    y: (p.y * drawing.height) / map.height,
  });
  const openings = map.openings.map(({ from, to }) => ({ from: toPixels(from), to: toPixels(to) }));

  for (const room of map.rooms) {
    const corners = room.corners.map(toPixels);
    corners.forEach((start, i) => {
      const end = corners[(i + 1) % corners.length];
      const axis = straightAxis(start, end, drawing);
      if (!axis) return; // slanted walls can't be measured this way

      const [from, to, line] = spanOf(start, end, axis);
      const count = Math.max(1, Math.round((to - from) / (drawing.size * PIECE)));
      const length = (to - from) / count;
      for (let n = 0; n < count; n++) {
        const a = from + n * length;
        const isOnOpening = openings.some((opening) => covers(opening, axis, a + length / 2, line, drawing));
        fit[isOnOpening || isInked(drawing, axis, a, a + length, line) ? "onWall" : "offWall"] += length;
      }
    });
  }
  return fit;
}

export const isPoorFit = ({ onWall, offWall }: WallFit) => offWall > (onWall + offWall) * MAX_OFF_WALL;

/** Rooms on real walls count for a map, and outlines across open floor count against it. */
export const isBetterFit = (a: WallFit, b: WallFit) => a.onWall - a.offWall > b.onWall - b.offWall;

function isInked(drawing: Drawing, axis: Axis, from: number, to: number, line: number): boolean {
  const reach = Math.max(2, Math.round(drawing.size * REACH));
  for (let offset = -reach; offset <= reach; offset++) {
    if (coverageAt(drawing, axis, from, to, line + offset) >= MIN_INKED) return true;
  }
  return false;
}

/** True if a door or window lies along this point of the outline. */
function covers(opening: { from: MapPoint; to: MapPoint }, axis: Axis, along: number, line: number, drawing: Drawing) {
  if (straightAxis(opening.from, opening.to, drawing) !== axis) return false;
  const [from, to, position] = spanOf(opening.from, opening.to, axis);
  const slack = drawing.size * REACH;
  return Math.abs(position - line) <= slack && along >= from - slack && along <= to + slack;
}

function spanOf(a: MapPoint, b: MapPoint, axis: Axis): [from: number, to: number, line: number] {
  return axis === "h"
    ? [Math.min(a.x, b.x), Math.max(a.x, b.x), (a.y + b.y) / 2]
    : [Math.min(a.y, b.y), Math.max(a.y, b.y), (a.x + b.x) / 2];
}
