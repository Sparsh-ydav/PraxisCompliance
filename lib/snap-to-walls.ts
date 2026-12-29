// Lines the AI's approximate rooms, doors and windows up with the walls actually drawn in the image.
//
//   readDrawing        pixels → ink and long straight lines (lib/wall-drawing.ts)
//   1. collectSides    room corners → horizontal, vertical and slanted sides
//   2. chooseWalls     each side picks the drawn wall near it that fits best
//      squareCorners   corners the AI cut off by mistake are put back
//   3. shareWalls      sides that belong to one wall get exactly the same line
//   4. rebuildRoom     sides → corners again; a room that came out broken keeps its AI shape
//   placeOpenings      doors and windows go where the drawing shows them (lib/wall-openings.ts)
//
// Pure: no DOM, no dependencies, and the input is never changed.

import type { BlueprintMapData, MapOpening, MapPoint, MapRoom } from "./blueprint-map";
import {
  average,
  findWalls,
  looksLikeWall,
  median,
  MIN_COVERAGE,
  reachOf,
  readDrawing,
  straightAxis,
  wallCoverage,
  type Axis,
  type Drawing,
  type Wall,
  type WallStyle,
} from "./wall-drawing";
import { placeOpenings, type WallLine } from "./wall-openings";

// --- Tuned numbers. "Share" means a share of the image's width, height or longer side. ---

/** A wall scoring less than this (0 to 1) is not convincing, so the AI's position stays. */
const MIN_SCORE = 0.2;
/** Extra score when two neighbouring rooms pick the same wall. */
const SHARED_BONUS = 0.5;
/** Smaller bonus for carrying on along the wall of the next room, when that wall is drawn here too. */
const IN_LINE_BONUS = 0.15;
/** Further bonus for closing a false step: the same wall carries on, and nothing is drawn along the step. */
const STEP_BONUS = 0.3;
/** Score of a wall that only the next room found, before the bonus above and the distance are counted. */
const BORROWED_SCORE = 0.25;
/** A side may tilt this much and still count as straight, if the shape around it is right-angled. */
const MAX_TILT = 0.045;
/** A room may not get narrower than this share of its AI width. */
const MIN_WIDTH_KEPT = 0.45;

/** The furthest a corner may slide along a slanted wall when the straight wall next to it moves. */
const MAX_SLIDE = 0.02;
/** The biggest false notch to remove from a room's corner. */
const MAX_NOTCH = 0.15;

/** One side of a room. Slanted sides have no axis and are never moved. */
interface Side {
  start: MapPoint;
  end: MapPoint;
  axis: Axis | null;
  room: number;
  position: number; // the AI's line
  from: number; // where the side runs along that line
  to: number;
  inward: 1 | -1; // which way the room lies
  options: { wall: Wall; score: number; looks: number }[]; // looks: 1 for a typical wall, 0 for a thin line
  wall: Wall | null; // the chosen wall
  isBorrowed: boolean; // the wall was found by a neighbouring side, not by this one
  line: number | null; // where the side ends up; null means "leave it"
}

export function snapToWalls(
  map: BlueprintMapData,
  pixels: { data: Uint8ClampedArray; width: number; height: number }
): BlueprintMapData {
  const drawing = readDrawing(pixels);
  if (!drawing || map.width <= 0 || map.height <= 0) return map;

  // Work in image pixels, then convert back at the end.
  const scaleX = map.width / drawing.width;
  const scaleY = map.height / drawing.height;
  const toPixels = (p: MapPoint): MapPoint => ({ x: p.x / scaleX, y: p.y / scaleY });
  const toMap = (p: MapPoint): MapPoint => ({ x: p.x * scaleX, y: p.y * scaleY });

  const straightSides = (rooms: Side[][]) => rooms.flat().filter((side) => side.axis !== null);
  let shapes = map.rooms.map((room, i) => collectSides(room.corners.map(toPixels), i, drawing));
  chooseWalls(straightSides(shapes), drawing);

  const squared = shapes.map((shape) => squareCorners(shape, shapes, drawing));
  if (squared.some((shape, i) => shape !== shapes[i])) {
    shapes = squared;
    chooseWalls(straightSides(shapes), drawing);
  }
  const sides = straightSides(shapes);
  shareWalls(sides, drawing);

  const rooms = map.rooms.map((room, i): MapRoom => {
    const corners = rebuildRoom(shapes[i], drawing);
    return corners ? { ...room, corners: corners.map(toMap) } : room;
  });

  const placed = placeOpenings(
    map.openings.map((o) => ({ ...o, from: toPixels(o.from), to: toPixels(o.to) })),
    collectWallLines(sides),
    sides.filter((side) => !side.wall).map((side) => ({ axis: side.axis!, line: lineOf(side), from: side.from, to: side.to })),
    drawing
  );
  const openings = placed.map(({ id, type, label, from, to, source, isMoved }): MapOpening => {
    if (!isMoved) return map.openings[source!];
    return { id, type, label, from: toMap(from), to: toMap(to) };
  });

  return { ...map, rooms, openings };
}

// ---------------------------------------------------------------------------
// 1. Room corners → sides
// ---------------------------------------------------------------------------

/** Splits a room into sides. Returns [] for shapes too odd to handle, which are then left alone. */
function collectSides(corners: MapPoint[], room: number, drawing: Drawing): Side[] {
  const points = corners.filter((p, i) => {
    const previous = corners[(i + corners.length - 1) % corners.length];
    return Math.hypot(p.x - previous.x, p.y - previous.y) > 0.5;
  });
  if (points.length < 3 || crossesItself(points)) return [];

  const kinds = sideAxes(points, drawing);
  // Start at a real corner, so that a wall given in several pieces is never split across the ends of the list.
  const first = kinds.findIndex((kind, i) => kind === null || kind !== kinds[(i + kinds.length - 1) % kinds.length]);
  if (first < 0) return [];

  const clockwise = signedArea(points) > 0;
  const sides: Side[] = [];
  for (let n = 0; n < points.length; n++) {
    const i = (first + n) % points.length;
    const start = points[i];
    const end = points[(i + 1) % points.length];
    const axis = kinds[i];
    const previous = sides[sides.length - 1];
    if (axis && previous?.axis === axis) {
      const turnsBack = direction(previous.start, previous.end, axis) !== direction(start, end, axis);
      if (turnsBack) return [];
      sides[sides.length - 1] = makeSide(previous.start, end, axis, room, clockwise);
    } else {
      sides.push(makeSide(start, end, axis, room, clockwise));
    }
  }
  return sides.length >= 3 ? sides : [];
}

/** Labels every side. A clearly tilted side still counts as straight if it links two parallel sides, as in a box. */
function sideAxes(points: MapPoint[], drawing: Drawing): (Axis | null)[] {
  const ends = points.map((p, i) => [p, points[(i + 1) % points.length]] as const);
  const roughly = ends.map(([a, b]): Axis => (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y) ? "h" : "v"));
  return ends.map(([a, b], i) => {
    const axis = straightAxis(a, b, drawing);
    const tilt = Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    const before = roughly[(i + points.length - 1) % points.length];
    const after = roughly[(i + 1) % points.length];
    const linksParallels = before !== roughly[i] && after !== roughly[i];
    return axis ?? (linksParallels && tilt <= drawing.size * MAX_TILT ? roughly[i] : null);
  });
}

function makeSide(start: MapPoint, end: MapPoint, axis: Axis | null, room: number, clockwise: boolean): Side {
  const along = axis === "v" ? "y" : "x";
  const across = axis === "v" ? "x" : "y";
  // On screen (y points down), walking clockwise keeps the room on the right-hand side.
  const forward = end[along] > start[along];
  const inward = (forward === clockwise) === (axis === "h") ? 1 : -1;
  return {
    start,
    end,
    axis,
    room,
    position: (start[across] + end[across]) / 2,
    from: Math.min(start[along], end[along]),
    to: Math.max(start[along], end[along]),
    inward,
    options: [],
    wall: null,
    isBorrowed: false,
    line: null,
  };
}

// ---------------------------------------------------------------------------
// 2. Choosing a wall for each side
// ---------------------------------------------------------------------------

function chooseWalls(sides: Side[], drawing: Drawing) {
  // First pass: the ends of each side are rough, so stay well inside them.
  const rough = sides.map((side) => {
    const trim = Math.min(reachOf(side.axis!, drawing), (side.to - side.from) * 0.2);
    return findWalls(drawing, side.axis!, side.from + trim, side.to - trim, side.position);
  });
  const styles = measureStyles(sides, rough, drawing);
  sides.forEach((side, i) => (side.options = scoreWalls(side, rough[i], styles[i], drawing)));
  settle(sides, drawing);

  // Second pass: the other walls are now known, so measure again between the real corners.
  const options = sides.map((side, i) => {
    const [from, to] = settledSpan(side, sides);
    const trim = Math.min(styles[i].thickness, (to - from) * 0.2);
    const walls = findWalls(drawing, side.axis!, from + trim, to - trim, side.position);
    return scoreWalls(side, walls, styles[i], drawing, (wall) => meetsCorners(side, wall, sides, drawing));
  });
  sides.forEach((side, i) => (side.options = options[i]));
  settle(sides, drawing);
}

/**
 * 1 for a wall that joins up at both corners of the room, less for a line that doesn't.
 * Furniture and door leaves stop short of the corners, and dimension lines float outside the walls.
 */
function meetsCorners(side: Side, wall: Wall, sides: Side[], drawing: Drawing): number {
  const nearby = drawing.size * 0.013;
  const axis = side.axis!;
  const [from, to] = settledSpan(side, sides);
  const ownEnds = [
    wallCoverage(drawing, axis, from, from + nearby, wall),
    wallCoverage(drawing, axis, to - nearby, to, wall),
  ];

  const crossing = sides
    .filter((s) => s.room === side.room && s.axis !== axis && s.wall && touchesSide(s, side))
    .map((s) => {
      const isBelow = (s.from + s.to) / 2 > side.position; // or to the right
      const beyond = wall.center + (isBelow ? 1 : -1) * (wall.thickness / 2 + nearby);
      return wallCoverage(drawing, s.axis!, Math.min(wall.center, beyond), Math.max(wall.center, beyond), s.wall!);
    });
  const crossingScore = crossing.length > 0 ? average(crossing) : 1;
  return (0.6 + 0.4 * average(ownEnds)) * (0.4 + 0.6 * crossingScore);
}

/** The usual wall style for each side. Outer walls are often thicker, so they are measured on their own. */
function measureStyles(sides: Side[], walls: Wall[][], drawing: Drawing): WallStyle[] {
  const isInner = sides.map((side) => findPartners(side, sides, drawing).length > 0);
  const styleOf = (group: number[]) => measureStyle(group.map((i) => sides[i]), group.map((i) => walls[i]), drawing);
  const everything = sides.map((_, i) => i);
  const [inner, outer] = [true, false].map((wanted) => {
    const group = everything.filter((i) => isInner[i] === wanted);
    return styleOf(group.length >= 4 ? group : everything);
  });
  return isInner.map((value) => (value ? inner : outer));
}

/** Works out from many sides together whether walls are solid or double lines, and how thick. */
function measureStyle(sides: Side[], walls: Wall[][], drawing: Drawing): WallStyle {
  const solids: number[] = [];
  const votes = new Map<number, number>();
  let sidesWithWalls = 0;

  walls.forEach((options, i) => {
    if (options.length === 0) return;
    sidesWithWalls++;
    const weight = (wall: Wall) => wall.thickness * wall.coverage * closeness(wall, sides[i], drawing);
    const solid = options.filter((wall) => !wall.hollow).sort((a, b) => weight(b) - weight(a))[0];
    if (solid) solids.push(solid.thickness);

    const thicknesses = new Set<number>();
    for (const wall of options) {
      if (wall.hollow) for (const near of [-1, 0, 1]) thicknesses.add(Math.round(wall.thickness) + near);
    }
    for (const t of thicknesses) votes.set(t, (votes.get(t) ?? 0) + 1);
  });
  if (solids.length === 0) return { thickness: Math.max(3, drawing.size * 0.006), hollow: false };

  const solid = median(solids);
  const [hollow, count] = [...votes].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  const isHollow = count >= Math.max(2, sidesWithWalls * 0.45) && hollow >= solid * 2.2;
  return isHollow ? { thickness: hollow, hollow: true } : { thickness: solid, hollow: false };
}

/** The convincing walls for one side, best first. Every part of the score runs from 0 to 1. */
function scoreWalls(
  side: Side,
  walls: Wall[],
  style: WallStyle,
  drawing: Drawing,
  cornerScore: (wall: Wall) => number = () => 1
): Side["options"] {
  return walls
    .map((wall) => {
      const covered = Math.min(1, wall.coverage / 0.75);
      const looks = looksLikeWall(wall, style);
      return { wall, looks, score: covered * looks * closeness(wall, side, drawing) * cornerScore(wall) };
    })
    .filter((option) => option.score >= MIN_SCORE)
    .filter((option, _, all) => option.wall.hollow || !all.some(({ wall }) => wall.hollow && isFaceOf(option.wall, wall)))
    .sort((a, b) => b.score - a.score);
}

/** True for one of the two lines that make up a double-line wall. */
function isFaceOf(line: Wall, wall: Wall): boolean {
  const offset = Math.abs(line.center - wall.center) + line.thickness / 2;
  return Math.abs(offset - wall.thickness / 2) <= 1;
}

/** 1 at the AI's own position, falling to about a quarter at the edge of the search. */
function closeness(wall: Wall, side: Side, drawing: Drawing): number {
  const distance = (wall.center - side.position) / reachOf(side.axis!, drawing);
  return Math.exp(-1.4 * distance * distance);
}

/** Lets every side pick its best wall, then re-pick a few times knowing what the sides around it picked. */
function settle(sides: Side[], drawing: Drawing) {
  const place = (side: Side, wall: Wall | null, isBorrowed: boolean) => {
    side.wall = wall;
    side.isBorrowed = isBorrowed;
    side.line = wall ? wall.center : null;
  };
  const around = sides.map((side) => ({
    partners: findPartners(side, sides, drawing),
    inLine: sides.filter((other) => continuesSide(side, other, drawing)),
    pastStep: sides.filter((other) => isPastFalseStep(side, other, sides, drawing)),
    sameRoom: sides.filter((s) => s !== side && s.room === side.room && s.axis === side.axis),
  }));

  // Start with the wall that this side and its neighbour like best together.
  sides.forEach((side, i) => {
    const together = side.options.map(({ wall, score }) => {
      const theirs = around[i].partners.flatMap((p) => p.options.filter((option) => isSameWall(option.wall, wall)));
      return { wall, total: score + Math.max(0, ...theirs.map((option) => option.score)) };
    });
    place(side, together.sort((a, b) => b.total - a.total)[0]?.wall ?? null, false);
  });

  for (let round = 0; round < 5; round++) {
    let changed = false;
    sides.forEach((side, i) => {
      const { partners, inLine, pastStep, sameRoom } = around[i];
      const isEmpty = side.options.length === 0;
      const hasOwnWall = side.options.some((option) => option.looks >= 0.7);
      const carriesOn = pastStep.filter((p) => p.wall && !hasOwnWall && coverageBy(side, p.wall, drawing) >= MIN_COVERAGE);
      const lenders = [...partners.filter((p) => !p.isBorrowed), ...(isEmpty ? [...inLine, ...pastStep] : carriesOn)];
      const borrowed = lenders
        .filter((p) => p.wall && canBorrow(side, p, drawing))
        .map((p) => ({ wall: p.wall!, score: BORROWED_SCORE * closeness(p.wall!, side, drawing), isBorrowed: true }));
      const choices = [...side.options.map((option) => ({ ...option, isBorrowed: false })), ...borrowed];

      // Staying put is worth 0. Squeezing the room is never worth it.
      let best = { wall: null as Wall | null, isBorrowed: false, value: keepsRoomOpen(side, side.position, sameRoom, drawing) ? 0 : -10 };
      for (const { wall, score, isBorrowed } of choices) {
        const agrees = (others: Side[]) => others.some((p) => p.wall && isSameWall(p.wall, wall));
        const shared = agrees(carriesOn) ? SHARED_BONUS + STEP_BONUS : agrees(partners) ? SHARED_BONUS : 0;
        const bonus = shared + (agrees(inLine.filter((p) => !p.isBorrowed)) ? IN_LINE_BONUS : 0);
        const value = score + bonus - (keepsRoomOpen(side, wall.center, sameRoom, drawing) ? 0 : 10);
        if (value > best.value) best = { wall, isBorrowed, value };
      }
      if (best.wall !== side.wall) {
        place(side, best.wall, best.isBorrowed);
        changed = true;
      }
    });
    if (!changed) break;
  }
}

/** Sides of other rooms that probably lie on the other face of the same wall, nearest first. */
function findPartners(side: Side, sides: Side[], drawing: Drawing): Side[] {
  const limit = reachOf(side.axis!, drawing) * 1.4;
  const distance = (other: Side) => Math.abs(other.position - side.position);
  const facing = sides
    .filter((other) => other.room !== side.room && other.axis === side.axis && other.inward !== side.inward)
    .filter((other) => distance(other) <= limit && overlap(side, other) >= Math.min(lengthOf(side), lengthOf(other)) * 0.4)
    .sort((a, b) => distance(a) - distance(b));
  // Skip a side if another room lies in between.
  return facing.filter((other, i) => !facing.slice(0, i).some((nearer) => overlap(nearer, other) >= lengthOf(other) * 0.6));
}

/** True if `other` carries on the same outer wall next to `side`, in the next room along. */
function continuesSide(side: Side, other: Side, drawing: Drawing): boolean {
  if (other.room === side.room || other.axis !== side.axis || other.inward !== side.inward) return false;
  const gap = -overlap(side, other);
  return Math.abs(gap) <= drawing.size * MAX_TILT;
}

/** True if `other` is the same side of the same room beyond a small step that has no wall drawn along it. */
function isPastFalseStep(side: Side, other: Side, sides: Side[], drawing: Drawing): boolean {
  if (other === side || other.room !== side.room || other.axis !== side.axis || other.inward !== side.inward) return false;
  const step = sides.find((s) => s !== side && s !== other && touchesSide(s, side) && touchesSide(s, other));
  return step !== undefined && step.options.length === 0 && lengthOf(step) <= drawing.size * MAX_TILT;
}

/** A side with too little wall of its own (say, one that is nearly all doorway) may use a neighbour's wall. */
function canBorrow(side: Side, lender: Side, drawing: Drawing): boolean {
  const distance = Math.abs(lender.wall!.center - side.position) / reachOf(side.axis!, drawing);
  if (lender.room === side.room) return distance <= 1.5; // past a false step, whose depth adds to the AI's error
  if (distance > 1) return false;
  const isFacing = lender.inward !== side.inward;
  if (isFacing && overlap(side, lender) < lengthOf(side) * 0.5) return false;
  if (isFacing && side.options.length === 0) return true;
  return coverageBy(side, lender.wall!, drawing) >= 0.1; // at least a stub of it is there
}

/** How much of a side a known wall covers. */
const coverageBy = (side: Side, wall: Wall, drawing: Drawing) =>
  wallCoverage(drawing, side.axis!, side.from, side.to, wall);

/** False if moving a side to `line` would flip the room or squeeze it flat. */
function keepsRoomOpen(side: Side, line: number, others: Side[], drawing: Drawing): boolean {
  return others.every((other) => {
    const before = side.position - other.position;
    if (Math.abs(before) < drawing.size * 0.008) return true; // two parts of one wall
    const after = line - lineOf(other);
    if (other.inward === side.inward && Math.abs(after) <= drawing.size * 0.004) return true; // a false step closing up
    return after * Math.sign(before) >= Math.abs(before) * MIN_WIDTH_KEPT;
  });
}

/** Where a side runs once the sides around it have moved. */
function settledSpan(side: Side, sides: Side[]): [number, number] {
  const ends = sides.filter((s) => s.room === side.room && s.axis !== side.axis && touchesSide(s, side));
  const settledEnd = (corner: MapPoint) => {
    const neighbour = ends.find((s) => s.start === corner || s.end === corner);
    return neighbour?.line ?? (side.axis === "h" ? corner.x : corner.y);
  };
  const a = settledEnd(side.start);
  const b = settledEnd(side.end);
  return [Math.min(a, b), Math.max(a, b)];
}

/** `before` and `after` are the walls on either side of the cut, and `cutA` and `cutB` are the cut itself. */
function isFalseNotch(before: Side, cutA: Side, cutB: Side, after: Side, shapes: Side[][], drawing: Drawing): boolean {
  if (!before.axis || !after.axis || before.axis === after.axis) return false;
  if (cutA.axis !== after.axis || cutB.axis !== before.axis) return false;
  if (cutA.inward !== after.inward || cutB.inward !== before.inward) return false; // sticks out instead of in
  if (Math.max(lengthOf(cutA), lengthOf(cutB)) > drawing.size * MAX_NOTCH) return false;
  if (!before.wall || !after.wall || before.isBorrowed || after.isBorrowed) return false;
  if (cutA.options.length > 0 || cutB.options.length > 0) return false;

  // Do both walls carry on to the corner?
  const corner = { [before.axis]: before.wall.center, [after.axis]: after.wall.center } as Record<Axis, number>;
  const reachesCorner = (wall: Wall, axis: Axis, cutAt: number) => {
    const cornerAt = corner[axis === "h" ? "v" : "h"];
    const nearby = cornerAt + Math.sign(cutAt - cornerAt) * drawing.size * 0.015;
    const covered = (to: number) => wallCoverage(drawing, axis, Math.min(cornerAt, to), Math.max(cornerAt, to), wall);
    return covered(cutAt) >= 0.3 && covered(nearby) >= 0.6; // there may be a door on the way, but not in the corner
  };
  if (!reachesCorner(before.wall, before.axis, cutA.position)) return false;
  if (!reachesCorner(after.wall, after.axis, cutB.position)) return false;

  // Is another room there? Check a grid of points inside the cut.
  const [farX, farY] = before.axis === "h" ? [cutA.position, cutB.position] : [cutB.position, cutA.position];
  const otherRooms = shapes
    .filter((shape) => shape.length > 0 && shape[0].room !== before.room)
    .map((shape) => shape.map((side) => side.start));
  const steps = [0.1, 0.3, 0.5, 0.7, 0.9];
  const points = steps.flatMap((a) =>
    steps.map((b) => ({ x: corner.v + (farX - corner.v) * a, y: corner.h + (farY - corner.h) * b }))
  );
  const taken = points.filter((point) => otherRooms.some((corners) => isInside(point, corners)));
  return taken.length <= 5; // of 25: a little overlap is only the AI's usual error
}

/**
 * Puts back a corner that the AI cut off, often by following an open door leaf. Only when nothing is drawn along
 * the cut, both walls beside it carry on to the point where they meet, and no other room is there.
 */
function squareCorners(shape: Side[], shapes: Side[][], drawing: Drawing): Side[] {
  const n = shape.length;
  for (let i = 0; i < n && n >= 6; i++) {
    const [before, cutA, cutB, after] = [0, 1, 2, 3].map((k) => shape[(i + k) % n]);
    if (!isFalseNotch(before, cutA, cutB, after, shapes, drawing)) continue;

    const corner = before.axis === "h" ? { x: after.start.x, y: before.end.y } : { x: before.end.x, y: after.start.y };
    const remake = (side: Side, start: MapPoint, end: MapPoint): Side => ({
      ...makeSide(start, end, side.axis, side.room, true),
      inward: side.inward,
    });
    const rest = Array.from({ length: n - 4 }, (_, k) => shape[(i + 4 + k) % n]);
    return [remake(before, before.start, corner), remake(after, corner, after.end), ...rest];
  }
  return shape;
}

// ---------------------------------------------------------------------------
// 3. One line per wall
// ---------------------------------------------------------------------------

function shareWalls(sides: Side[], drawing: Drawing) {
  for (const axis of ["h", "v"] as const) {
    const onAxis = sides.filter((side) => side.axis === axis);
    mergeSameWall(onAxis, sides, drawing);
    closeSlivers(onAxis, sides, drawing);
  }
}

/**
 * Sides that found the same wall move to its average line. Two rooms on either side of a wall may have measured it a
 * few pixels apart. Rooms next to each other may not: there, a few pixels can be a real jog in the wall. (Unless one
 * of them measured a much thinner wall. Then it found only a window's line, or one face of the wall.)
 */
function mergeSameWall(onAxis: Side[], sides: Side[], drawing: Drawing) {
  const found = onAxis.filter((side) => side.wall).sort((a, b) => a.wall!.center - b.wall!.center);
  const spans = new Map(found.map((side) => [side, settledSpan(side, sides)]));
  const touching = drawing.size * 0.03;
  const sameLine = Math.max(2, drawing.size * 0.002);
  const isDone = new Set<Side>();

  for (const seed of found) {
    if (isDone.has(seed)) continue;
    isDone.add(seed);
    const group = [seed];
    // Grow along the wall from one side to the next, but never drift far from the first.
    for (let i = 0; i < group.length; i++) {
      const [from, to] = spans.get(group[i])!;
      for (const other of found) {
        if (isDone.has(other)) continue;
        const [otherFrom, otherTo] = spans.get(other)!;
        const meets = otherFrom <= to + touching && otherTo >= from - touching;
        const isFacing = other.inward !== group[i].inward && Math.min(to, otherTo) > Math.max(from, otherFrom);
        const [thin, thick] = [seed.wall!.thickness, other.wall!.thickness].sort((a, b) => a - b);
        const sameWall = Math.max(sameLine, (thin < thick * 0.6 ? thick : thin) * 0.6);
        const mayDiffer = isFacing || thin < thick * 0.6;
        const offBy = (side: Side) => Math.abs(other.wall!.center - side.wall!.center);
        if (!meets || offBy(seed) > sameWall || offBy(group[i]) > (mayDiffer ? sameWall : sameLine)) continue;
        isDone.add(other);
        group.push(other);
      }
    }
    const weights = group.map((side) => {
      const [from, to] = spans.get(side)!;
      return Math.max(1, to - from) * side.wall!.coverage;
    });
    const center = weightedAverage(group.map((side) => side.wall!.center), weights);
    const thickness = weightedAverage(group.map((side) => side.wall!.thickness), weights);
    for (const side of group) {
      side.wall = { ...side.wall!, center, thickness };
      side.line = center;
    }
  }
}

/** Two rooms that meet with no wall between them (open plan) get one line halfway between theirs. */
function closeSlivers(onAxis: Side[], sides: Side[], drawing: Drawing) {
  const isOnDrawing = (side: Side) => sides.some((s) => s.room === side.room && s.wall);
  for (const side of onAxis) {
    if (side.line !== null || !isOnDrawing(side)) continue;
    const other = findPartners(side, onAxis, drawing).find(
      (p) => p.line === null && isOnDrawing(p) && Math.abs(p.position - side.position) <= drawing.size * 0.015
    );
    if (other) side.line = other.line = (side.position + other.position) / 2;
  }
}

// ---------------------------------------------------------------------------
// 4. Sides → corners
// ---------------------------------------------------------------------------

/** The room's new corners, or null to keep the AI's shape. */
function rebuildRoom(sides: Side[], drawing: Drawing): MapPoint[] | null {
  if (!sides.some((side) => side.line !== null)) return null;

  const corners = sides.map((side, i) => {
    const previous = sides[(i + sides.length - 1) % sides.length];
    const corner = { ...side.start };
    for (const s of [previous, side]) {
      if (s.line !== null) corner[s.axis === "h" ? "y" : "x"] = s.line;
    }
    if (previous.axis === null) slideAlongSlant(corner, previous, side, drawing);
    if (side.axis === null) slideAlongSlant(corner, side, previous, drawing);
    return corner;
  });

  // Steps that closed up leave repeated corners and corners in the middle of a wall. Drop those.
  const isKept = corners.map((_, i) => isRealCorner(corners, i));
  const before = sides.map((side) => side.start).filter((_, i) => isKept[i]);
  const after = corners.filter((_, i) => isKept[i]);
  return after.length >= 3 && isSafeChange(before, after) ? after : null;
}

/** False for a repeat of the corner before it, and for a point on a straight horizontal or vertical wall. */
function isRealCorner(corners: MapPoint[], i: number): boolean {
  const same = (a: MapPoint, b: MapPoint) => a.x === b.x && a.y === b.y;
  const n = corners.length;
  const corner = corners[i];
  const previous = corners[(i + n - 1) % n];
  if (same(previous, corner)) return false;
  let k = 1;
  while (k < n && same(corners[(i + k) % n], corner)) k++;
  const next = corners[(i + k) % n];
  const isOnWall = (previous.x === corner.x && corner.x === next.x) || (previous.y === corner.y && corner.y === next.y);
  return !isOnWall;
}

/** Keeps a slanted side on its own line when the straight side next to it moves. */
function slideAlongSlant(corner: MapPoint, slant: Side, straight: Side, drawing: Drawing) {
  if (straight.line === null) return;
  const { start, end } = slant;
  const [across, along] = straight.axis === "h" ? (["y", "x"] as const) : (["x", "y"] as const);
  const slope = (end[along] - start[along]) / (end[across] - start[across]);
  const moved = start[along] + (corner[across] - start[across]) * slope;
  if (Math.abs(moved - corner[along]) <= drawing.size * MAX_SLIDE) corner[along] = moved;
}

function isSafeChange(before: MapPoint[], after: MapPoint[]): boolean {
  const ratio = signedArea(after) / signedArea(before); // negative if the shape flipped
  if (!(ratio > 0.4 && ratio < 2.5)) return false;
  const everySideKept = after.every((p, i) => {
    const next = (i + 1) % after.length;
    const length = Math.hypot(after[next].x - p.x, after[next].y - p.y);
    const original = Math.hypot(before[next].x - before[i].x, before[next].y - before[i].y);
    return length >= original * 0.25;
  });
  return everySideKept && !crossesItself(after);
}

/** The walls that rooms were matched to, with rooms along the same wall joined up. */
function collectWallLines(sides: Side[]): WallLine[] {
  const lines: WallLine[] = [];
  for (const side of sides) {
    if (!side.wall || side.line === null) continue;
    const [from, to] = settledSpan(side, sides);
    const { thickness, hollow } = side.wall;
    lines.push({ axis: side.axis!, center: side.line, thickness, hollow, from, to, corners: [from, to] });
  }
  lines.sort((a, b) => a.from - b.from);

  const joined: WallLine[] = [];
  for (const line of lines) {
    const same = joined.find((l) => l.axis === line.axis && l.center === line.center && line.from <= l.to + line.thickness);
    if (!same) {
      joined.push({ ...line });
      continue;
    }
    same.to = Math.max(same.to, line.to);
    same.corners = [...same.corners, ...line.corners];
  }
  return joined;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const weightedAverage = (values: number[], weights: number[]) =>
  values.reduce((sum, value, i) => sum + value * weights[i], 0) / weights.reduce((a, b) => a + b, 0);
const lineOf = (side: Side) => side.line ?? side.position;
const lengthOf = (side: Side) => side.to - side.from;
const isSameWall = (a: Wall, b: Wall) => Math.abs(a.center - b.center) <= Math.min(a.thickness, b.thickness) / 2 + 1;
const touchesSide = (a: Side, b: Side) => a.end === b.start || a.start === b.end;
const overlap = (a: Side, b: Side) => Math.min(a.to, b.to) - Math.max(a.from, b.from);
const direction = (a: MapPoint, b: MapPoint, axis: Axis) => Math.sign(axis === "h" ? b.x - a.x : b.y - a.y);

/** Positive when the corners run clockwise on screen. */
function signedArea(points: MapPoint[]): number {
  return points.reduce((sum, p, i) => {
    const next = points[(i + 1) % points.length];
    return sum + (p.x * next.y - next.x * p.y) / 2;
  }, 0);
}

function isInside(point: MapPoint, corners: MapPoint[]): boolean {
  return corners.reduce((inside, a, i) => {
    const b = corners[(i + 1) % corners.length];
    const crosses = a.y > point.y !== b.y > point.y && point.x < a.x + ((point.y - a.y) * (b.x - a.x)) / (b.y - a.y);
    return crosses ? !inside : inside;
  }, false);
}

function crossesItself(points: MapPoint[]): boolean {
  const turn = (a: MapPoint, b: MapPoint, c: MapPoint) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  const n = points.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // sides that share a corner
      const [a, b, c, d] = [points[i], points[i + 1], points[j], points[(j + 1) % n]];
      if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) return true;
    }
  }
  return false;
}
