// Pure helpers for the map: which rooms an opening joins, what is under the pointer,
// and where a room's name fits. Everything is in the drawing's own pixels.

import type { BlueprintMapData, MapOpening, MapPoint, MapRoom } from "@/lib/blueprint-map";

export interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface OpeningLink {
  roomIds: string[]; // none, one or two rooms
  outside: boolean; // true only for a door on the plan's outer edge
}

export function boxOf(points: MapPoint[]): Box {
  const box = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const { x, y } of points) {
    box.minX = Math.min(box.minX, x);
    box.minY = Math.min(box.minY, y);
    box.maxX = Math.max(box.maxX, x);
    box.maxY = Math.max(box.maxY, y);
  }
  return box;
}

/** Twice the area, positive when the corners run clockwise on screen. */
function signedArea(corners: MapPoint[]): number {
  return corners.reduce((sum, a, i) => {
    const b = corners[(i + 1) % corners.length];
    return sum + a.x * b.y - b.x * a.y;
  }, 0);
}

export function isInside(point: MapPoint, corners: MapPoint[]): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const a = corners[i];
    const b = corners[j];
    const crosses = a.y > point.y !== b.y > point.y;
    if (crosses && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function distanceToSegment(p: MapPoint, a: MapPoint, b: MapPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared;
  const along = Math.min(1, Math.max(0, t));
  return Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy);
}

// --- Which rooms does each door or window join? ---

const MAX_TILT = Math.sin((12 * Math.PI) / 180); // an opening runs along its wall
const MIN_OVERLAP = 0.6; // share of the opening that must lie on the room's edge

/**
 * Finds the room on each side of an opening. A room counts when one of its edges runs along
 * the opening, close to it. The nearest edge on each side wins, so walls drawn with some
 * thickness still work. When nothing fits, that side stays empty instead of being guessed.
 */
function linkOpening(opening: MapOpening, rooms: MapRoom[], reach: number, planSize: number): OpeningLink {
  const { from, to } = opening;
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  if (length === 0) return { roomIds: [], outside: false };

  const along = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
  const across = { x: -along.y, y: along.x };
  const middle = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };

  // Closest matching room edge on either side: [negative side, positive side].
  const nearest: ({ roomId: string; distance: number } | null)[] = [null, null];

  for (const room of rooms) {
    const clockwise = signedArea(room.corners) > 0;
    room.corners.forEach((a, i) => {
      const b = room.corners[(i + 1) % room.corners.length];
      const edge = Math.hypot(b.x - a.x, b.y - a.y);
      if (edge === 0) return;
      const direction = { x: (b.x - a.x) / edge, y: (b.y - a.y) / edge };
      if (Math.abs(direction.x * across.x + direction.y * across.y) > MAX_TILT) return;

      const start = (a.x - from.x) * along.x + (a.y - from.y) * along.y;
      const end = (b.x - from.x) * along.x + (b.y - from.y) * along.y;
      const overlap = Math.min(length, Math.max(start, end)) - Math.max(0, Math.min(start, end));
      if (overlap < length * MIN_OVERLAP) return;

      const distance = Math.abs((middle.x - a.x) * -direction.y + (middle.y - a.y) * direction.x);
      if (distance > reach) return;

      // The room lies to the right of its edge when the corners run clockwise.
      const inward = clockwise
        ? { x: -direction.y, y: direction.x }
        : { x: direction.y, y: -direction.x };
      const side = inward.x * across.x + inward.y * across.y > 0 ? 1 : 0;
      const best = nearest[side];
      if (!best || distance < best.distance) nearest[side] = { roomId: room.id, distance };
    });
  }

  // A very narrow room can match with both of its long edges: keep the closer one.
  if (nearest[0] && nearest[1] && nearest[0].roomId === nearest[1].roomId) {
    nearest[nearest[0].distance <= nearest[1].distance ? 1 : 0] = null;
  }

  const roomIds = nearest.flatMap((match) => (match ? [match.roomId] : []));
  if (opening.type !== "door" || roomIds.length !== 1) return { roomIds, outside: false };

  // "Outside" needs a clear view away from the plan. A room straight ahead, or rooms on both
  // sides (a hallway that was missed, a recessed porch), means we can't be sure.
  const sign = nearest[1] ? -1 : 1;
  const ahead = { x: across.x * sign, y: across.y * sign };
  const back = { x: -along.x, y: -along.y };
  const walk = (share: number, distance: number): MapPoint => ({
    x: from.x + along.x * length * share + ahead.x * distance,
    y: from.y + along.y * length * share + ahead.y * distance,
  });
  const isBlocked = [0.2, 0.5, 0.8].some((share) =>
    rooms.some((room) => hitsRoom(walk(share, 0), ahead, room.corners, room.id === roomIds[0] ? reach : 0))
  );
  const STEPS = 16;
  const isEnclosed = Array.from({ length: STEPS }, (_, i) => reach + (planSize * i) / STEPS).some((distance) => {
    const spot = walk(0.5, distance);
    return [along, back].every((side) => rooms.some((room) => hitsRoom(spot, side, room.corners, 0)));
  });
  return { roomIds, outside: !isBlocked && !isEnclosed };
}

/** Does a straight line from a point cross the room's outline, further away than `after`? */
function hitsRoom(from: MapPoint, direction: MapPoint, corners: MapPoint[], after: number): boolean {
  return corners.some((a, i) => {
    const b = corners[(i + 1) % corners.length];
    const edge = { x: b.x - a.x, y: b.y - a.y };
    const cross = direction.x * edge.y - direction.y * edge.x;
    if (Math.abs(cross) < 1e-9) return false;
    const gap = { x: a.x - from.x, y: a.y - from.y };
    const distance = (gap.x * edge.y - gap.y * edge.x) / cross;
    const along = (gap.x * direction.y - gap.y * direction.x) / cross;
    return distance > after && along >= 0 && along < 1;
  });
}

export function linkOpenings({ rooms, openings }: BlueprintMapData): Map<string, OpeningLink> {
  const plan = boxOf(rooms.flatMap((room) => room.corners));
  const size = rooms.length ? Math.hypot(plan.maxX - plan.minX, plan.maxY - plan.minY) : 0;
  const reach = Math.max(6, size * 0.02);
  return new Map(openings.map((opening) => [opening.id, linkOpening(opening, rooms, reach, size)]));
}

// --- What is under the pointer? ---

/**
 * Returns the id of the opening or room at a point. Openings are thin, so they can be hit from
 * a little further away, but never at the cost of the middle of a small room.
 */
export function hitTest(
  point: MapPoint,
  layers: { rooms: MapRoom[]; openings: MapOpening[] },
  labelSpots: Map<string, LabelSpot>,
  near: number,
  far: number
): string | null {
  let room: MapRoom | null = null;
  let roomArea = Infinity;
  for (const candidate of layers.rooms) {
    if (!isInside(point, candidate.corners)) continue;
    const area = Math.abs(signedArea(candidate.corners));
    if (area < roomArea) {
      room = candidate;
      roomArea = area;
    }
  }

  let opening: MapOpening | null = null;
  let distance = far;
  for (const candidate of layers.openings) {
    const d = distanceToSegment(point, candidate.from, candidate.to);
    if (d <= distance) {
      opening = candidate;
      distance = d;
    }
  }

  if (opening && room && distance > near) {
    const middle = labelSpots.get(room.id);
    if (middle && Math.hypot(point.x - middle.x, point.y - middle.y) < distance) return room.id;
  }
  return opening?.id ?? room?.id ?? null;
}

// --- Where does a room's name go? ---

export interface LabelSpot extends MapPoint {
  halfWidth: number; // free space around the spot, inside the room
  halfHeight: number;
}

/** Picks a spot in the middle of the room's roomiest part, also in L-shaped rooms. */
export function findLabelSpot(corners: MapPoint[]): LabelSpot {
  const box = boxOf(corners);
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  const STEPS = 12;
  let best: LabelSpot = { x: box.minX + width / 2, y: box.minY + height / 2, halfWidth: 0, halfHeight: 0 };
  let bestScore = -Infinity;

  for (let row = 1; row < STEPS; row++) {
    for (let column = 1; column < STEPS; column++) {
      const start = { x: box.minX + (width * column) / STEPS, y: box.minY + (height * row) / STEPS };
      if (!isInside(start, corners)) continue;
      // Move to the middle between the walls on both sides.
      const [left, right] = freeSpace(start, corners, "x");
      const x = start.x + (right - left) / 2;
      const [up, down] = freeSpace({ x, y: start.y }, corners, "y");
      const p = { x, y: start.y + (down - up) / 2 };
      if (!isInside(p, corners)) continue;

      const halfWidth = Math.min(...freeSpace(p, corners, "x"));
      const halfHeight = Math.min(...freeSpace(p, corners, "y"));
      // Names are wide and short, so width is worth more up to about three times the height.
      const score = Math.min(halfWidth, halfHeight * 3) + Math.min(halfHeight, halfWidth) * 0.5;
      if (score > bestScore) {
        bestScore = score;
        best = { ...p, halfWidth, halfHeight };
      }
    }
  }
  return best;
}

/** Distances from a point to the walls: [left, right] for "x", [up, down] for "y". */
function freeSpace(p: MapPoint, corners: MapPoint[], axis: "x" | "y"): [number, number] {
  const other = axis === "x" ? "y" : "x";
  let before = Infinity;
  let after = Infinity;
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length];
    if (a[other] > p[other] === b[other] > p[other]) return;
    const crossing = a[axis] + ((p[other] - a[other]) / (b[other] - a[other])) * (b[axis] - a[axis]);
    if (crossing <= p[axis]) before = Math.min(before, p[axis] - crossing);
    else after = Math.min(after, crossing - p[axis]);
  });
  return [Number.isFinite(before) ? before : 0, Number.isFinite(after) ? after : 0];
}
