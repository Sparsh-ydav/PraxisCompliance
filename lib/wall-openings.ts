// Puts doors and windows where the drawing shows them.
//
// The AI is good at rooms but unreliable at doors and windows, while the drawing is exact. So the drawing decides:
//
//   1. scanWall        every wall of every room is followed from end to end, looking for gaps in it
//   2. drawnIn         each gap is a window (thin lines along it), a door (a swing is drawn) or unclear
//   3. matchGaps       the AI's openings are paired with the gaps, which gives the gaps their ids and labels
//   4. placeOpenings   clear gaps the AI missed are added, and openings on solid wall are dropped
//
// An unclear gap never adds, drops or changes an opening: there the AI's reading stands, moved onto the wall.

import type { MapOpening, MapPoint } from "./blueprint-map";
import {
  average,
  clamp,
  findWalls,
  looksLikeWall,
  median,
  reachOf,
  straightAxis,
  type Axis,
  type Drawing,
} from "./wall-drawing";

// --- Tuned numbers. "Share" means a share of the image's longer side, unless it says otherwise. ---

/** Breaks in a wall shorter than this are specks or crossing walls, not doors or windows. */
const MIN_GAP = 0.01;
/** Interruptions inside a gap up to this long are ignored (a door leaf, a window post). */
const MAX_POST = 0.003;
/** A wall counts as broken where its cross-section differs from its usual one by more than this (0 to 1 and up). */
const MAX_DIFFERENCE = 0.35;
/** Walls thinner than this are single lines, so the lines of a window are drawn beside them. */
const THIN_WALL = 0.0045;

/** A window's lines must show along at least this much of the gap. */
const MIN_GLAZED = 0.85;
/** At least this much of a door's quarter circle must be inked, or a bit less if its straight leaf is drawn too. */
const MIN_ARC = 0.85;
const MIN_ARC_WITH_LEAF = 0.7;
/** At least this much of the floor just inside and outside the arc must be clear, so hatching doesn't pass for a swing. */
const MIN_ARC_CLEAR = 0.6;

/** How far a gap may be from the AI's opening, along the wall and across it. */
const GAP_REACH_ALONG = 0.055;
const GAP_REACH_ACROSS = 0.045;
/** An opening left floating in open floor may move this far, if one free gap is clearly the best match. */
const FLOATING_REACH = 0.07;
/** How far the hinge may be from the end of a gap, for a door drawn along its open leaf. */
const HINGE_REACH = 0.025;
/** Gaps costing more than this are too unlike the AI's opening to use. */
const MAX_GAP_COST = 1.1;
/** Openings are only dropped from solid wall if the drawing has at least this many clear doors and windows. */
const MIN_CLEAR_GAPS = 3;

type OpeningType = MapOpening["type"];

/** A stretch of wall that openings can sit on. */
export interface WallLine {
  axis: Axis;
  center: number;
  thickness: number;
  hollow: boolean;
  from: number;
  to: number;
  corners: number[]; // where rooms begin and end along it
}

/** A side of a room that no wall was found for. */
export interface OpenSide {
  axis: Axis;
  line: number;
  from: number;
  to: number;
}

/** An opening in its final place. */
export interface PlacedOpening extends MapOpening {
  source: number | null; // which of the AI's openings it came from; null if the drawing added it
  isMoved: boolean;
}

interface Segment {
  from: MapPoint;
  to: MapPoint;
}

interface Gap {
  wall: WallLine;
  course: Course;
  from: number;
  to: number;
  drawn: OpeningType | null; // what the drawing clearly shows; null if unclear
  looksLike: OpeningType; // a rough guess for unclear gaps: empty like a door, or partly filled like a window
}

/** A wall that was followed from end to end. */
interface WallScan {
  wall: WallLine;
  gaps: Gap[];
  isReadable: boolean; // false if too little of the wall is drawn to tell what is a gap
}

/** Works out where every door and window goes. The AI's openings come first, in their own order. */
export function placeOpenings(
  openings: MapOpening[],
  walls: WallLine[],
  openSides: OpenSide[],
  drawing: Drawing
): PlacedOpening[] {
  const tilt = measureTilt(walls, drawing);
  const scans = walls.map((wall) => scanWall(wall, tilt, drawing));
  const gaps = dropRepeats(scans.flatMap((scan) => scan.gaps));
  const matches = matchGaps(openings, gaps, drawing);
  const freeGaps = new Set(gaps.filter((gap) => !matches.includes(gap)));

  const clearGaps = gaps.filter((gap) => gap.drawn !== null);
  const isTrusted = (type: OpeningType) =>
    clearGaps.length >= MIN_CLEAR_GAPS && clearGaps.some((gap) => gap.drawn === type);

  const scanOf = (wall: WallLine) => scans.find((scan) => scan.wall === wall)!;
  const useGap = (opening: MapOpening, source: number, gap: Gap): PlacedOpening => {
    freeGaps.delete(gap);
    return { ...opening, ...placeOpening(opening, gap.wall, gap.from, gap.to), type: gap.drawn ?? opening.type, source, isMoved: true };
  };
  const moveTo = (opening: MapOpening, source: number, place: Segment | null): PlacedOpening => ({
    ...opening,
    ...place,
    source,
    isMoved: place !== null,
  });

  const placed = openings.map((opening, i): PlacedOpening | null => {
    const match = matches[i];
    if (match) return useGap(opening, i, match);

    // No gap of its own. If a parallel wall is near, see what is really there.
    const usedGaps = gaps.filter((gap) => !freeGaps.has(gap));
    const freeClearGaps = [...freeGaps].filter((gap) => gap.drawn !== null);
    const crossing = opening.type === "door" ? findOpenLeaf(opening, walls, drawing) : null;
    if (crossing) {
      // An open door leaf can only belong to the wall it touches. If that is solid all around the hinge, there is no door.
      const { hinge, length } = crossing;
      const slack = drawing.size * 0.01;
      const doorHere = freeClearGaps.find(
        (gap) => isOnWall(gap, crossing.wall) && hinge >= gap.from - slack && hinge <= gap.to + slack
      );
      if (doorHere) return useGap(opening, i, doorHere);
      const farGap = findFarGap(opening, freeClearGaps, drawing);
      if (farGap) return useGap(opening, i, farGap);
      const verdict = checkPlace({ from: hinge - length, to: hinge + length }, scanOf(crossing.wall), usedGaps);
      return verdict === "unknown" || !isTrusted("door") ? moveTo(opening, i, null) : null;
    }

    const wall = nearestWall(opening, walls, drawing);
    if (wall) {
      const place = slideOnto(opening, wall);
      const partOf = freeClearGaps.find((gap) => isOnWall(gap, wall) && overlaps(gap, spanOn(place, wall)));
      if (partOf) return useGap(opening, i, partOf);
      const verdict = checkPlace(spanOn(place, wall), scanOf(wall), usedGaps);
      if (verdict === "unknown" || (verdict === "solid" && !isTrusted(opening.type))) return moveTo(opening, i, place);
      const farGap = findFarGap(opening, freeClearGaps, drawing);
      return farGap ? useGap(opening, i, farGap) : null;
    }
    if (isOnSide(opening, openSides, drawing)) return moveTo(opening, i, null);

    // Not on any room's wall. The AI may have missed a room, so look at the drawing itself.
    const lone = findLoneWall(opening, drawing);
    const loneGap = lone && matchGaps([opening], scanWall(lone, tilt, drawing).gaps, drawing)[0];
    if (loneGap) return useGap(opening, i, { ...loneGap, drawn: null });
    const farGap = findFarGap(opening, [...freeGaps], drawing);
    if (farGap) return useGap(opening, i, farGap);
    return moveTo(opening, i, lone && slideOnto(opening, lone));
  });

  const missed = [...freeGaps]
    .filter((gap) => gap.drawn !== null)
    .map((gap): PlacedOpening => {
      const place = placeOpening(null, gap.wall, gap.from, gap.to);
      return { id: "", type: gap.drawn!, label: null, ...place, source: null, isMoved: true };
    })
    .sort((a, b) => a.from.y - b.from.y || a.from.x - b.from.x);

  return giveIds([...placed.filter((opening) => opening !== null), ...missed], openings);
}

/** Keeps the AI's ids. Added openings, and ones whose type changed, get the next free number for their type. */
function giveIds(placed: PlacedOpening[], originals: MapOpening[]): PlacedOpening[] {
  const last: Record<OpeningType, number> = { door: 0, window: 0 };
  for (const { id } of originals) {
    const [, type, number] = /^(door|window)-(\d+)$/.exec(id) ?? [];
    if (type) last[type as OpeningType] = Math.max(last[type as OpeningType], Number(number));
  }
  return placed.map((opening) => {
    const keepsId = opening.source !== null && originals[opening.source].type === opening.type;
    return keepsId ? opening : { ...opening, id: `${opening.type}-${++last[opening.type]}` };
  });
}

// ---------------------------------------------------------------------------
// 1. Finding the gaps in a wall
// ---------------------------------------------------------------------------

/** The ink around a wall, cut into cross-sections: one per pixel along it, each running from one face to the other. */
interface Strip {
  ink: Float32Array; // cross-section after cross-section
  count: number; // cross-sections
  rows: number; // pixels in a cross-section, including the margins
  margin: number; // extra rows beyond each face
}

function scanWall(wall: WallLine, tilt: number, drawing: Drawing): WallScan {
  const start = Math.round(wall.from);
  const course = findCourse(wall, tilt, drawing);
  const raw = readStrip(wall, course, drawing);
  const strip = isThin(wall, drawing) ? keepMirrored(raw) : raw;
  const smooth = blurAlong(strip, Math.max(1, Math.round(drawing.size * 0.001))); // evens out noise
  const usual = usualSection(smooth, wall, drawing);
  if (!usual) return { wall, gaps: [], isReadable: false };

  const isBroken = Array.from({ length: strip.count }, (_, i) => differenceAt(smooth, i, usual) > MAX_DIFFERENCE);
  const gaps = findStretches(isBroken, drawing.size * MIN_GAP, drawing.size * MAX_POST).map(([first, last]): Gap => {
    // The smoothing made the gap a little wider, so find its exact ends without it.
    let [a, b] = [first, last];
    while (a < first + 4 && differenceAt(strip, a, usual) <= MAX_DIFFERENCE) a++;
    while (b > last - 4 && differenceAt(strip, b - 1, usual) <= MAX_DIFFERENCE) b--;

    const fill = Array.from({ length: b - a }, (_, i) => sectionTotal(smooth, a + i));
    const looksLike = median(fill) < sum(usual) * 0.2 ? "door" : "window";
    const gap: Gap = { wall, course, from: start + a, to: start + b, drawn: null, looksLike };
    return { ...gap, drawn: drawnIn(gap, smooth, usual, drawing) };
  });
  return { wall, gaps, isReadable: true };
}

/**
 * The exact line a wall follows in the image. It can differ a little from the room's line, which is always level: a
 * scan or photo may be turned by a small angle (`tilt`, in pixels per pixel).
 */
interface Course {
  center: number; // halfway along the wall
  tilt: number;
}

/** Where the middle of a wall is at a point along it. Turning a drawing moves horizontal and vertical walls opposite ways. */
const centerAt = ({ axis, from, to }: WallLine, { center, tilt }: Course, along: number) =>
  center + (axis === "h" ? tilt : -tilt) * (along - (from + to) / 2);

/** For a thin wall every pixel counts, so finds the darkest line near the room's line. */
function findCourse(wall: WallLine, tilt: number, drawing: Drawing): Course {
  const level = { center: wall.center, tilt };
  if (!isThin(wall, drawing)) return level;
  const { ink, count, rows } = readStrip(wall, level, drawing);
  const totals = Array.from({ length: rows }, (_, row) => {
    let total = 0;
    for (let i = 0; i < count; i++) total += ink[i * rows + row];
    return total;
  });
  const reach = Math.ceil(drawing.size * 0.002) + 1;
  const near = (row: number) => Math.abs(row + 0.5 - rows / 2) <= reach;
  const darkest = Math.max(...totals.filter((_, row) => near(row)));
  const line = totals.map((total, row) => ({ total, row })).filter(({ total, row }) => near(row) && total > darkest * 0.6);
  const middle = sum(line.map(({ total, row }) => total * (row + 0.5))) / sum(line.map(({ total }) => total));
  return { center: Math.round(wall.center) + middle - rows / 2, tilt };
}

/**
 * How far the drawing is turned, or 0 if it is straight. Adds up the ink along the longest walls at many small angles:
 * at the right one it piles up in the fewest, darkest rows.
 */
function measureTilt(walls: WallLine[], drawing: Drawing): number {
  const longest = [...walls].sort((a, b) => lengthOf(b) - lengthOf(a)).slice(0, 12);
  const sharpness = (tilt: number) => sum(longest.map((wall) => sharpnessOf(wall, tilt, drawing)));
  const best = (tilts: number[]) => {
    const values = tilts.map(sharpness);
    return tilts[values.indexOf(Math.max(...values))];
  };
  const step = 0.0015; // just under a tenth of a degree
  const rough = best([-4, -3, -2, -1, 0, 1, 2, 3, 4].map((n) => n * step * 3));
  const exact = best([-1, 0, 1].map((n) => rough + n * step));
  return exact !== 0 && sharpness(exact) > sharpness(0) * 1.05 ? exact : 0;
}

/** Higher when the ink of a wall lines up well at this angle. Long walls are measured in pieces. */
function sharpnessOf(wall: WallLine, tilt: number, { ink, width, height }: Drawing): number {
  const [lines, length] = wall.axis === "h" ? [height, width] : [width, height];
  const [stepAlong, stepAcross] = wall.axis === "h" ? [1, width] : [width, 1];
  const slope = wall.axis === "h" ? tilt : -tilt;
  const pieces = Math.max(1, Math.round(lengthOf(wall) / 400));
  const pieceLength = lengthOf(wall) / pieces;
  const half = Math.ceil(wall.thickness / 2 + lengthOf(wall) * 0.01 + 2);

  let sharpness = 0;
  for (let piece = 0; piece < pieces; piece++) {
    const from = Math.max(0, Math.round(wall.from + piece * pieceLength));
    const to = Math.min(length, Math.round(from + pieceLength));
    const totals = new Float64Array(half * 2 + 1);
    for (let along = from; along < to; along += 5) {
      const first = Math.round(wall.center + slope * (along - (from + to) / 2)) - half;
      for (let row = Math.max(0, -first); row < totals.length && first + row < lines; row++) {
        totals[row] += ink[along * stepAlong + (first + row) * stepAcross];
      }
    }
    for (const total of totals) sharpness += total * total;
  }
  return sharpness;
}

function readStrip(wall: WallLine, course: Course, drawing: Drawing): Strip {
  const { ink, width, height, size } = drawing;
  const [lines, length] = wall.axis === "h" ? [height, width] : [width, height];
  const [stepAlong, stepAcross] = wall.axis === "h" ? [1, width] : [width, 1];

  const band = Math.max(3, Math.round(isThin(wall, drawing) ? size * THIN_WALL * 2 : wall.thickness));
  const margin = Math.max(2, Math.round(band * 0.4));
  const rows = band + margin * 2;
  const start = Math.round(wall.from);
  const count = Math.max(0, Math.round(wall.to) - start);
  const strip: Strip = { ink: new Float32Array(count * rows), count, rows, margin };
  for (let i = 0; i < count; i++) {
    const along = start + i;
    if (along < 0 || along >= length) continue;
    const firstLine = Math.round(centerAt(wall, course, along) - band / 2) - margin;
    for (let row = Math.max(0, -firstLine); row < rows && firstLine + row < lines; row++) {
      strip.ink[i * rows + row] = ink[along * stepAlong + (firstLine + row) * stepAcross];
    }
  }
  return strip;
}

/** Keeps only ink that is on both sides of the middle. Beside a thin wall that is a window; furniture is on one side. */
function keepMirrored(strip: Strip): Strip {
  const { ink, count, rows } = strip;
  const mirrored = new Float32Array(ink.length);
  for (let i = 0; i < count; i++) {
    const first = i * rows;
    for (let row = 0; row < rows; row++) {
      const opposite = rows - 1 - row;
      let other = ink[first + opposite];
      if (opposite > 0) other = Math.max(other, ink[first + opposite - 1]);
      if (opposite < rows - 1) other = Math.max(other, ink[first + opposite + 1]);
      mirrored[first + row] = Math.min(ink[first + row], other);
    }
  }
  return { ...strip, ink: mirrored };
}

/** Averages each cross-section with its neighbours on both sides. */
function blurAlong(strip: Strip, reach: number): Strip {
  const { ink, count, rows } = strip;
  const blurred = new Float32Array(ink.length);
  for (let i = 0; i < count; i++) {
    const from = Math.max(0, i - reach);
    const to = Math.min(count - 1, i + reach);
    for (let row = 0; row < rows; row++) {
      let total = 0;
      for (let near = from; near <= to; near++) total += ink[near * rows + row];
      blurred[i * rows + row] = total / (reach * 2 + 1);
    }
  }
  return { ...strip, ink: blurred };
}

const isThin = (wall: WallLine, drawing: Drawing) => wall.thickness < drawing.size * THIN_WALL;

/** All the ink between the faces of one cross-section. */
function sectionTotal({ ink, rows, margin }: Strip, i: number): number {
  let total = 0;
  for (let row = margin; row < rows - margin; row++) total += ink[i * rows + row];
  return total;
}

/**
 * What this wall looks like where nothing interrupts it: the middle value of each row. Measured next to the corners
 * of rooms, where there is nearly always plain wall, because a wall can be more window than wall.
 */
function usualSection(strip: Strip, wall: WallLine, drawing: Drawing): number[] | null {
  const { ink, count, rows, margin } = strip;
  const band = rows - margin * 2;
  const isInked = (i: number) => sectionTotal(strip, i) > band * drawing.inkLevel * 0.08;
  const everywhere = Array.from({ length: count }, (_, i) => i).filter(isInked);
  if (count < drawing.size * MIN_GAP || everywhere.length < count * 0.2) return null;

  const start = Math.round(wall.from);
  const near = wall.thickness * 0.75 + 2; // past the wall that crosses here
  const far = near + drawing.size * 0.012;
  const atCorners = everywhere.filter((i) =>
    wall.corners.some((corner) => Math.abs(start + i - corner) >= near && Math.abs(start + i - corner) <= far)
  );
  const samples = atCorners.length >= 10 ? atCorners : everywhere;
  return Array.from({ length: band }, (_, row) => median(samples.map((i) => ink[i * rows + margin + row])));
}

/** How far a cross-section is from the usual one: 0 is the same, 1 is an empty gap. A small sideways shift is fine. */
function differenceAt({ ink, rows, margin }: Strip, i: number, usual: number[]): number {
  let best = Infinity;
  for (let shift = -margin; shift <= margin; shift++) {
    let difference = 0;
    for (let row = 0; row < usual.length; row++) difference += Math.abs(ink[i * rows + margin + shift + row] - usual[row]);
    best = Math.min(best, difference);
  }
  return best / sum(usual);
}

/** Stretches of `true` at least `minLength` long, ignoring interruptions up to `maxBreak`. */
function findStretches(flags: boolean[], minLength: number, maxBreak: number): [number, number][] {
  const stretches: [number, number][] = [];
  flags.forEach((flag, i) => {
    if (!flag) return;
    const current = stretches[stretches.length - 1];
    if (current && i - current[1] <= maxBreak) current[1] = i + 1;
    else stretches.push([i, i + 1]);
  });
  return stretches.filter(([a, b]) => b - a >= minLength);
}

/** Two rooms can leave two lines for one wall, a pixel or so apart. Keeps the clearest copy of each gap. */
function dropRepeats(gaps: Gap[]): Gap[] {
  const clearestFirst = [...gaps].sort((a, b) => Number(b.drawn !== null) - Number(a.drawn !== null) || lengthOf(b) - lengthOf(a));
  const kept: Gap[] = [];
  for (const gap of clearestFirst) {
    if (!kept.some((other) => isOnWall(other, gap.wall) && overlaps(other, gap))) kept.push(gap);
  }
  return gaps.filter((gap) => kept.includes(gap));
}

// ---------------------------------------------------------------------------
// 2. What is drawn in a gap?
// ---------------------------------------------------------------------------

/** A window has lines and no swing, a door has a swing and no lines. Both or neither is unclear. */
function drawnIn(gap: Gap, strip: Strip, usual: number[], drawing: Drawing): OpeningType | null {
  const isWindow = hasWindowLines(gap, strip, usual, drawing);
  const isDoor = hasSwing(gap, drawing);
  if (isWindow === isDoor) return null;
  return isWindow ? "window" : "door";
}

/** Two or more thin parallel lines along the whole gap (three or more in a double-line wall, which has two itself). */
function hasWindowLines(gap: Gap, strip: Strip, usual: number[], drawing: Drawing): boolean {
  const { ink, rows, margin } = strip;
  const faint = drawing.cutoff * 0.7;
  const wallLines = findLines([0, ...usual, 0], faint).length;
  const needed = Math.max(2, gap.wall.hollow ? wallLines + 1 : 2);
  const middle = rows / 2;

  // Check short pieces one by one, so the lines may drift a little on a tilted scan.
  const start = gap.from - Math.round(gap.wall.from);
  const length = lengthOf(gap);
  const pieces = Math.max(3, Math.round(length / (drawing.size * 0.01)));
  let glazed = 0;
  for (let piece = 0; piece < pieces; piece++) {
    const a = start + Math.round((length * piece) / pieces);
    const b = start + Math.round((length * (piece + 1)) / pieces);
    const profile = Array.from({ length: rows }, (_, row) => {
      let total = 0;
      for (let i = a; i < b; i++) total += ink[i * rows + row];
      return total / (b - a);
    });
    const lines = findLines(profile, faint).filter((row) => row >= margin - 2 && row < rows - margin + 2);
    // Beside a thin wall, a single extra line can be furniture. A window has lines on both sides.
    const isCentred = Math.abs((lines[0] + lines[lines.length - 1] + 1) / 2 - middle) <= 2;
    if (lines.length >= needed && (isCentred || !isThin(gap.wall, drawing))) glazed++;
  }
  return glazed >= pieces * MIN_GLAZED;
}

/** Rows where a cross-section peaks, each with a clearly lighter row before the next. */
function findLines(profile: number[], faint: number): number[] {
  const lines: number[] = [];
  let peak = -1;
  let low = profile[0];
  profile.forEach((value, row) => {
    if (peak >= 0) {
      if (value > profile[peak]) peak = row;
      else if (value < profile[peak] * 0.65) {
        lines.push(peak);
        peak = -1;
        low = value;
      }
    } else if (value >= faint && low < value * 0.65) peak = row;
    else low = Math.min(low, value);
  });
  return peak >= 0 ? [...lines, peak] : lines;
}

/** A quarter circle from one end of the gap to the other, two half-size ones, or a leaf drawn half open. */
function hasSwing(gap: Gap, drawing: Drawing): boolean {
  const length = lengthOf(gap);
  if (length < 12) return false;
  return ([1, -1] as const).some((side) => {
    const [start, end] = [1, -1].map((direction) => ({ at: direction > 0 ? gap.from : gap.to, direction, side }));
    if (isSwing(start, length, gap, drawing) || isSwing(end, length, gap, drawing)) return true;
    return length >= 24 && isSwing(start, length / 2, gap, drawing) && isSwing(end, length / 2, gap, drawing);
  });
}

/** One end of a gap, the direction from there to the other end, and the side of the wall that the door opens to. */
interface Hinge {
  at: number;
  direction: number;
  side: number;
}

/** Looks for one door leaf's swing. Tries hinges in the middle of the wall and on its faces, and slightly smaller doors. */
function isSwing(hinge: Hinge, length: number, gap: Gap, drawing: Drawing): boolean {
  const { axis, thickness } = gap.wall;
  const center = centerAt(gap.wall, gap.course, hinge.at);
  const inkAt = (along: number, across: number) => {
    const x = Math.round((axis === "h" ? along : across) - 0.5);
    const y = Math.round((axis === "h" ? across : along) - 0.5);
    return x >= 0 && y >= 0 && x < drawing.width && y < drawing.height && drawing.ink[y * drawing.width + x] >= drawing.cutoff;
  };
  const slack = Math.max(1, drawing.size * 0.0008);
  const radii = Array.from({ length: Math.ceil((length * 0.24) / 2) + 1 }, (_, i) => length * 1.08 - i * 2);

  for (const offset of [0, 0.5, -0.5, 0.25, -0.25]) {
    for (const inset of [0, length * 0.04]) {
      const along = hinge.at + hinge.direction * inset;
      const across = center + offset * thickness;
      /** Ink near the point `distance` from the hinge, at an angle from the wall. */
      const isInked = (angle: number, distance: number) => {
        const [forward, out] = [Math.cos(angle) * hinge.direction, Math.sin(angle) * hinge.side];
        return [0, slack, -slack].some((extra) => inkAt(along + forward * (distance + extra), across + out * (distance + extra)));
      };
      if (radii.some((radius) => isArc(isInked, radius))) return true;
      if (isHalfOpenLeaf(isInked, length)) return true;
    }
  }
  return false;
}

type InkTest = (angle: number, distance: number) => boolean;

function isArc(isInked: InkTest, radius: number): boolean {
  if (shareOf([0.35, 0.6, 0.85, 1.1, 1.35], (angle) => isInked(angle, radius)) < 0.6) return false; // a quick look first
  const angles = spread(radius * 0.4, 0.2, 1.45); // radians, leaving out both ends, where the wall and the leaf are
  const inked = shareOf(angles, (angle) => isInked(angle, radius));
  if (inked < MIN_ARC_WITH_LEAF) return false;
  const beside = Math.max(5, radius * 0.08);
  const clear = 1 - average([radius - beside, radius + beside].map((r) => shareOf(angles, (angle) => isInked(angle, r))));
  if (clear < MIN_ARC_CLEAR) return false;
  if (inked >= MIN_ARC) return true;
  const leaf = shareOf(spread(radius * 0.3, 0.2, 0.92), (share) => isInked(Math.PI / 2, radius * share));
  return leaf >= 0.85;
}

/** A straight line at 45 degrees from the hinge, as long as the gap is wide, that stops there and stands alone. */
function isHalfOpenLeaf(isInked: InkTest, length: number): boolean {
  const angle = Math.PI / 4;
  if (![0.3, 0.6, 0.9].every((share) => isInked(angle, length * share))) return false; // a quick look first
  const along = spread(length * 0.3, 0.12, 0.93);
  if (shareOf(along, (share) => isInked(angle, length * share)) < 0.95) return false;
  if (shareOf(spread(length * 0.1, 1.08, 1.4), (share) => isInked(angle, length * share)) > 0.15) return false;
  const outer = along.filter((share) => share > 0.4);
  return [angle - 0.17, angle + 0.17].every((beside) => shareOf(outer, (share) => isInked(beside, length * share)) <= 0.15);
}

/** Evenly spread values from `from` to `to`: about `count`, but always enough to judge by. */
function spread(count: number, from: number, to: number): number[] {
  const n = clamp(Math.round(count), 10, 40);
  return Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1));
}

// ---------------------------------------------------------------------------
// 3. Pairing the AI's openings with the gaps
// ---------------------------------------------------------------------------

interface Pair {
  index: number; // which opening
  gap: Gap;
  cost: number;
}

/** Pairs openings with gaps in the walls, best fits first. Each gap is used once. */
function matchGaps(openings: MapOpening[], gaps: Gap[], drawing: Drawing): (Gap | null)[] {
  const pairs = openings
    .flatMap((opening, index): Pair[] => gaps.map((gap) => ({ index, gap, cost: gapCost(opening, gap, drawing) })))
    .filter((pair) => pair.cost <= MAX_GAP_COST)
    .sort((a, b) => a.cost - b.cost);

  const chosen = new Map<number, Pair>();
  const userOf = (gap: Gap) => [...chosen.values()].find((pair) => pair.gap === gap);
  for (const pair of pairs) {
    if (!chosen.has(pair.index) && !userOf(pair.gap)) chosen.set(pair.index, pair);
  }

  // An opening left without a gap may take one in use, if the openings that must move over also fit well elsewhere.
  const makeRoom = (index: number, taken: Gap[], depth: number): { cost: number; moves: Pair[] } | null => {
    let best: { cost: number; moves: Pair[] } | null = null;
    for (const pair of pairs) {
      if (pair.index !== index || taken.includes(pair.gap)) continue;
      const user = userOf(pair.gap);
      const moved = user && depth > 0 ? makeRoom(user.index, [...taken, pair.gap], depth - 1) : null;
      if (user && !moved) continue;
      const cost = pair.cost + (user && moved ? moved.cost - user.cost : 0);
      if (!best || cost < best.cost) best = { cost, moves: [pair, ...(moved?.moves ?? [])] };
    }
    return best;
  };
  openings.forEach((_, index) => {
    const plan = chosen.has(index) ? null : makeRoom(index, [], 3);
    if (plan && plan.cost <= MAX_GAP_COST) for (const move of plan.moves) chosen.set(move.index, move);
  });

  return openings.map((_, index) => chosen.get(index)?.gap ?? null);
}

const kindOf = (gap: Gap): OpeningType => gap.drawn ?? gap.looksLike;

/** How badly an opening fits a gap: 0 is perfect. */
function gapCost(opening: MapOpening, gap: Gap, drawing: Drawing): number {
  return Math.min(directCost(opening, gap, drawing), leafCost(opening, gap, drawing));
}

/**
 * For a door that the AI drew along its open leaf instead of along the wall: one end, the hinge,
 * is at an end of the gap and the rest sticks out from the wall.
 */
function leafCost(opening: MapOpening, gap: Gap, drawing: Drawing): number {
  const { axis, center } = gap.wall;
  const along = axis === "h" ? "x" : "y";
  const across = axis === "h" ? "y" : "x";
  const length = Math.abs(opening.to[across] - opening.from[across]);
  const isAcross = length > Math.abs(opening.to[along] - opening.from[along]) * 3;
  const sizeRatio = lengthOf(gap) / Math.max(1, length);
  if (opening.type !== "door" || kindOf(gap) !== "door" || !isAcross || sizeRatio > 1.6 || sizeRatio < 0.6) return Infinity;

  const [a, b] = [opening.from, opening.to];
  const hinge = Math.abs(a[across] - center) < Math.abs(b[across] - center) ? a : b;
  const toGapEnd = Math.min(Math.abs(hinge[along] - gap.from), Math.abs(hinge[along] - gap.to));
  const distance = Math.hypot(toGapEnd, hinge[across] - center) / (drawing.size * HINGE_REACH);
  return distance > 1 ? Infinity : 0.3 + distance ** 2 / 2 + Math.log(sizeRatio) ** 2;
}

/** Adds up distance, size difference, wrong kind and wrong direction. */
function directCost(opening: MapOpening, gap: Gap, drawing: Drawing): number {
  const { axis, center } = gap.wall;
  const dx = Math.abs(opening.to.x - opening.from.x);
  const dy = Math.abs(opening.to.y - opening.from.y);
  const middle = middleOf(opening);
  const [along, across] = axis === "h" ? [middle.x, middle.y] : [middle.y, middle.x];

  const distanceAlong = (along - (gap.from + gap.to) / 2) / (drawing.size * GAP_REACH_ALONG);
  const distanceAcross = (across - center) / (drawing.size * GAP_REACH_ACROSS);
  const sizeRatio = lengthOf(gap) / Math.max(1, dx, dy);
  if (Math.abs(distanceAlong) > 1 || Math.abs(distanceAcross) > 1 || sizeRatio > 2.2 || sizeRatio < 0.4) return Infinity;

  const isTurned = axis === "h" ? dx < dy : dy < dx;
  const turnCost = isTurned ? (opening.type === "door" ? 0.35 : 0.6) * (1 - Math.min(dx, dy) / Math.max(dx, dy)) : 0;
  const kindCost = kindOf(gap) === opening.type ? 0 : 0.2; // only breaks ties: the AI often has the type wrong
  return distanceAlong ** 2 + distanceAcross ** 2 + Math.log(sizeRatio) ** 2 + turnCost + kindCost;
}

/** For an opening with no gap of its own: the one free gap further away that clearly fits best, if there is one. */
function findFarGap(opening: MapOpening, gaps: Gap[], drawing: Drawing): Gap | null {
  const middle = middleOf(opening);
  const dx = Math.abs(opening.to.x - opening.from.x);
  const dy = Math.abs(opening.to.y - opening.from.y);

  const cost = (gap: Gap) => {
    const isHorizontal = gap.wall.axis === "h";
    const gapMiddle = (gap.from + gap.to) / 2;
    const [x, y] = isHorizontal ? [gapMiddle, gap.wall.center] : [gap.wall.center, gapMiddle];
    const distance = Math.hypot(x - middle.x, y - middle.y) / (drawing.size * FLOATING_REACH);
    const sizeRatio = lengthOf(gap) / Math.max(1, dx, dy);
    if (distance > 1 || sizeRatio < 0.6 || sizeRatio > 1.7 || kindOf(gap) !== opening.type) return Infinity;
    const isTurned = isHorizontal ? dx < dy : dy < dx;
    return distance + Math.abs(Math.log(sizeRatio)) / 2 + (isTurned ? 0.3 : 0);
  };
  const ranked = gaps
    .map((gap) => ({ gap, cost: cost(gap) }))
    .filter((option) => option.cost < Infinity)
    .sort((a, b) => a.cost - b.cost);
  const isClear = ranked.length === 1 || (ranked.length > 1 && ranked[1].cost - ranked[0].cost > 0.3);
  return isClear ? ranked[0].gap : null;
}

// ---------------------------------------------------------------------------
// 4. Openings without a gap
// ---------------------------------------------------------------------------

/** What is really at a place on a wall: an opening that was already placed, solid wall, or something unknown. */
function checkPlace(place: Span, { wall, gaps, isReadable }: WallScan, usedGaps: Gap[]): "used" | "solid" | "unknown" {
  if (usedGaps.some((gap) => isOnWall(gap, wall) && overlaps(gap, place))) return "used";

  // Nothing is known about what lies past the ends of the wall, or in an unclear gap that nobody used.
  // A clear gap always gets its own opening, so an opening that only touches one is not part of it.
  const onWall = shared(place, wall);
  if (!isReadable || onWall < lengthOf(place) * 0.5) return "unknown";
  const unused = gaps.filter((gap) => gap.drawn === null && !usedGaps.some((used) => isOnWall(used, wall) && overlaps(used, gap)));
  const unexplained = sum(unused.map((gap) => Math.max(0, shared(gap, place))));
  return unexplained <= onWall * 0.1 ? "solid" : "unknown";
}

/** True if a gap is in this wall. Two lines can be left for one wall, a pixel or so apart. */
const isOnWall = (gap: Gap, wall: WallLine) =>
  gap.wall.axis === wall.axis &&
  Math.abs(gap.wall.center - wall.center) <= Math.max(gap.wall.thickness, wall.thickness) &&
  shared(gap, wall) > 0;

const overlaps = (a: Span, b: Span) => shared(a, b) >= Math.min(lengthOf(a), lengthOf(b)) * 0.5;

/** The nearest wall that runs the same way as an opening and carries on past it. */
function nearestWall(opening: Segment, walls: WallLine[], drawing: Drawing): WallLine | null {
  const axis = straightAxis(opening.from, opening.to, drawing);
  if (!axis) return null;
  const [from, to, position] = spanOf(opening, axis);
  const nearby = walls
    .filter((w) => w.axis === axis && Math.abs(w.center - position) <= reachOf(axis, drawing))
    .filter((w) => shared(w, { from, to }) >= (to - from) * 0.5)
    .sort((a, b) => Math.abs(a.center - position) - Math.abs(b.center - position));
  return nearby[0] ?? null;
}

/** Moves an opening straight across onto a wall, keeping its place along it. */
function slideOnto(opening: Segment, wall: WallLine): Segment {
  const [from, to] = spanOf(opening, wall.axis);
  return placeOpening(opening, wall, from, to);
}

/** True if an opening already lies along one of these sides. */
function isOnSide(opening: Segment, sides: OpenSide[], drawing: Drawing): boolean {
  const axis = straightAxis(opening.from, opening.to, drawing);
  if (!axis) return false;
  const [from, to, position] = spanOf(opening, axis);
  return sides.some(
    (side) =>
      side.axis === axis &&
      Math.abs(side.line - position) <= drawing.size * 0.01 &&
      shared(side, { from, to }) >= (to - from) * 0.5
  );
}

/**
 * For a door that seems to be drawn along its open leaf: the wall that one end touches, and where. Null if it isn't,
 * or if a parallel wall is closer.
 */
function findOpenLeaf(door: Segment, walls: WallLine[], drawing: Drawing): { wall: WallLine; hinge: number; length: number } | null {
  const axis = straightAxis(door.from, door.to, drawing);
  if (!axis) return null;
  const [from, to, position] = spanOf(door, axis);
  const distanceTo = (wall: WallLine) => {
    if (wall.axis === axis) return to > wall.from && from < wall.to ? Math.abs(wall.center - position) : Infinity;
    if (position < wall.from || position > wall.to) return Infinity;
    return Math.min(Math.abs(wall.center - from), Math.abs(wall.center - to));
  };
  const nearest = [...walls].sort((a, b) => distanceTo(a) - distanceTo(b))[0];
  if (!nearest || nearest.axis === axis || distanceTo(nearest) >= drawing.size * 0.012) return null;
  return { wall: nearest, hinge: position, length: to - from };
}

/** Looks for a wall that carries on at both sides of an opening. */
function findLoneWall(opening: Segment, drawing: Drawing): WallLine | null {
  const axis = straightAxis(opening.from, opening.to, drawing);
  if (!axis) return null;
  const [from, to, position] = spanOf(opening, axis);
  const extra = Math.max(to - from, drawing.size * 0.05);
  const usual = { thickness: Math.max(3, drawing.size * 0.005), hollow: false };
  const best = findWalls(drawing, axis, from - extra, to + extra, position)
    .map((wall) => {
      const distance = (wall.center - position) / reachOf(axis, drawing);
      return { wall, score: wall.coverage * looksLikeWall(wall, usual) * (1 - 0.6 * Math.abs(distance)) };
    })
    .sort((a, b) => b.score - a.score)[0];
  if (!best || best.score < 0.35) return null;
  const { center, thickness, hollow } = best.wall;
  return { axis, center, thickness, hollow, from: from - extra, to: to + extra, corners: [] };
}

/** The ends of an opening on a wall, in the same order as the opening had them. */
function placeOpening(opening: Segment | null, wall: WallLine, from: number, to: number): Segment {
  const along = wall.axis === "h" ? "x" : "y";
  const point = (at: number): MapPoint => (wall.axis === "h" ? { x: at, y: wall.center } : { x: wall.center, y: at });
  const isReversed = opening !== null && opening.from[along] > opening.to[along];
  return isReversed ? { from: point(to), to: point(from) } : { from: point(from), to: point(to) };
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

interface Span {
  from: number;
  to: number;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
const lengthOf = (span: Span) => span.to - span.from;
const shared = (a: Span, b: Span) => Math.min(a.to, b.to) - Math.max(a.from, b.from);
const shareOf = <T>(items: T[], test: (item: T) => boolean) => items.filter(test).length / Math.max(1, items.length);
const middleOf = ({ from, to }: Segment): MapPoint => ({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 });

const spanOn = (place: Segment, wall: WallLine): Span => {
  const [from, to] = spanOf(place, wall.axis);
  return { from, to };
};

/** Start, end and position of an opening measured along and across an axis. */
function spanOf({ from, to }: Segment, axis: Axis): [number, number, number] {
  const [a, b, position] = axis === "h" ? [from.x, to.x, (from.y + to.y) / 2] : [from.y, to.y, (from.x + to.x) / 2];
  return [Math.min(a, b), Math.max(a, b), position];
}
