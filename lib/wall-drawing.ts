// Reads an image of a drawing as ink, and finds the walls in it.
// Shared by lib/snap-to-walls.ts (rooms) and lib/wall-openings.ts (doors and windows).
//
//   readDrawing   pixels → "how much ink is here", plus every long straight run of ink
//   findWalls     every wall-like band near a line: a solid one, or two thin parallel lines
//
// Pure: no DOM, no dependencies.

import type { MapPoint } from "./blueprint-map";

// --- Tuned numbers. "Share" means a share of the image's width, height or longer side. ---

/** Bigger images are shrunk by a whole number first, to stay fast on the main thread. */
const MAX_WORKING_SIZE = 2000;
/** How far a wall may be from the AI's side. The AI is usually 1-2% off, and up to about 3%. */
const REACH = 0.036;
/** Shorter runs of ink are ignored. This is what removes text, symbols and door swings. */
const MIN_RUN = 0.016;
/** Breaks in a run up to this long are bridged (specks and noise in a scan). */
const MAX_BREAK = 0.002;
/** The thickest thing that still counts as a wall. */
const MAX_WALL = 0.03;
/** Ink must stand out from the paper by this share of the drawing's own ink strength. */
const INK_CUTOFF = 0.28;
/** Paper brightness (0-255) rarely changes more than this from one part of a photo to the next. */
const MAX_SHADOW_STEP = 45;
/** A wall must cover at least this much of a side; the rest may be doors, windows and gaps. */
export const MIN_COVERAGE = 0.35;

export type Axis = "h" | "v"; // horizontal: the line is a y value. vertical: the line is an x value.

/** The image as ink. "Lines" are rows for "h" and columns for "v". */
export interface Drawing {
  width: number;
  height: number;
  size: number; // longer side
  ink: Uint8Array; // 0 (paper) to inkLevel (full ink), row by row
  inkLevel: number;
  cutoff: number; // the least ink that counts as a mark
  /** Per axis: how many long-run pixels each line has before a position, so any stretch is one subtraction. */
  runs: Record<Axis, Uint16Array>;
}

/** A wall found in the drawing: a solid band, or two thin parallel lines. */
export interface Wall {
  center: number;
  thickness: number;
  coverage: number; // share of the searched stretch it covers
  hollow: boolean;
}

/** What walls usually look like in this drawing. */
export interface WallStyle {
  thickness: number;
  hollow: boolean;
}

// ---------------------------------------------------------------------------
// Pixels → ink
// ---------------------------------------------------------------------------

/** Returns null when there is nothing drawn. */
export function readDrawing(pixels: { data: Uint8ClampedArray; width: number; height: number }): Drawing | null {
  const { gray, width, height } = toGray(pixels);
  if (width < 20 || height < 20) return null;
  const size = Math.max(width, height);

  const paper = measurePaper(gray, width, height);
  const { ink, inkLevel, cutoff } = extractInk(gray, paper, width, height);
  if (inkLevel === 0) return null;

  // Rows, and a flipped copy so columns can be scanned the same way.
  const rows = new Uint8Array(width * height);
  const columns = new Uint8Array(width * height);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      if (ink[i] < cutoff) continue;
      rows[i] = 1;
      columns[x * height + y] = 1;
    }
  }
  const runs = { h: totalLongRuns(rows, width, height, size), v: totalLongRuns(columns, height, width, size) };
  return { width, height, size, ink, inkLevel, cutoff, runs };
}

function toGray({ data, width, height }: { data: Uint8ClampedArray; width: number; height: number }) {
  const step = Math.max(1, Math.ceil(Math.max(width, height) / MAX_WORKING_SIZE));
  const w = Math.floor(width / step);
  const h = Math.floor(height / step);
  const gray = new Uint8Array(w * h);
  const brightness = (i: number) => {
    const value = (data[i] * 77 + data[i + 1] * 150 + data[i + 2] * 29) >> 8;
    const alpha = data[i + 3];
    return alpha === 255 ? value : 255 - (((255 - value) * alpha) >> 8); // see-through pixels count as white
  };

  if (step === 1) {
    for (let i = 0; i < gray.length; i++) gray[i] = brightness(i * 4);
    return { gray, width: w, height: h };
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = 0; dy < step; dy++) {
        for (let dx = 0; dx < step; dx++) sum += brightness(((y * step + dy) * width + x * step + dx) * 4);
      }
      gray[y * w + x] = sum / (step * step);
    }
  }
  return { gray, width: w, height: h };
}

/** Paper brightness on a coarse grid, so shadows and uneven light in a photo don't look like ink. */
interface Paper {
  values: Float32Array;
  columns: number;
  rows: number;
  block: number;
}

function measurePaper(gray: Uint8Array, width: number, height: number): Paper {
  const block = Math.max(16, Math.round(Math.max(width, height) / 16)); // much wider than any wall
  const columns = Math.ceil(width / block);
  const rows = Math.ceil(height / block);
  const medians = new Float32Array(columns * rows);
  const histogram = new Uint32Array(256);

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      histogram.fill(0);
      let count = 0;
      const bottom = Math.min(height, (row + 1) * block);
      const right = Math.min(width, (column + 1) * block);
      for (let y = row * block; y < bottom; y += 2) {
        for (let x = column * block; x < right; x += 2) {
          histogram[gray[y * width + x]]++;
          count++;
        }
      }
      medians[row * columns + column] = histogramShare(histogram, count, 0.5);
    }
  }

  // A block mostly filled with ink stands far out from its neighbours, so use theirs. Shadows change more gently.
  const values = medians.map((own, i) => {
    const row = Math.floor(i / columns);
    const column = i % columns;
    const nearby: number[] = [];
    for (let r = Math.max(0, row - 1); r <= Math.min(rows - 1, row + 1); r++) {
      for (let c = Math.max(0, column - 1); c <= Math.min(columns - 1, column + 1); c++) nearby.push(medians[r * columns + c]);
    }
    const usual = median(nearby);
    return Math.abs(own - usual) > MAX_SHADOW_STEP ? usual : own;
  });
  return { values, columns, rows, block };
}

/** Works out whether ink is darker or lighter than the paper, how strong it is, and what counts as ink. */
function extractInk(gray: Uint8Array, paper: Paper, width: number, height: number) {
  const ink = new Uint8Array(width * height);
  const paperRow = new Float32Array(width);
  const darker = new Uint32Array(256);
  const lighter = new Uint32Array(256);

  // Look at a sample of pixels: how far are they from the paper, on each side?
  for (let y = 1; y < height; y += 3) {
    fillPaperRow(paper, y, paperRow);
    for (let x = 1; x < width; x += 3) {
      const difference = Math.round(paperRow[x] - gray[y * width + x]);
      if (difference >= 0) darker[difference]++;
      else lighter[-difference]++;
    }
  }
  const strength = (histogram: Uint32Array) => histogram.reduce((sum, count, d) => (d > 20 ? sum + count * d : sum), 0);
  const inkIsDark = strength(darker) >= strength(lighter);
  const side = inkIsDark ? darker : lighter;

  const sampled = darker.reduce((a, b) => a + b, 0) + lighter.reduce((a, b) => a + b, 0);
  const either = darker.map((count, d) => count + (d === 0 ? 0 : lighter[d]));
  const noise = histogramShare(either, sampled, 0.5) * 1.5;

  const marks = side.map((count, d) => (d > Math.max(18, noise * 3) ? count : 0));
  const markCount = marks.reduce((a, b) => a + b, 0);
  if (markCount < sampled * 0.0003) return { ink, inkLevel: 0, cutoff: 0 };
  const inkLevel = histogramShare(marks, markCount, 0.8);
  const cutoff = Math.max(18, noise * 3, inkLevel * INK_CUTOFF);

  for (let y = 0; y < height; y++) {
    fillPaperRow(paper, y, paperRow);
    fillInkRow(gray, paperRow, y * width, inkIsDark, inkLevel, ink);
  }
  return { ink, inkLevel, cutoff };
}

/** The ink in one row of pixels. On its own because it sees every pixel, and small functions run fastest. */
function fillInkRow(gray: Uint8Array, paperRow: Float32Array, start: number, inkIsDark: boolean, inkLevel: number, ink: Uint8Array) {
  for (let x = 0; x < paperRow.length; x++) {
    const value = inkIsDark ? paperRow[x] - gray[start + x] : gray[start + x] - paperRow[x];
    if (value >= 1) ink[start + x] = value < inkLevel ? value : inkLevel;
  }
}

/** Smoothly blends the paper grid across one row of pixels. */
function fillPaperRow({ values, columns, rows, block }: Paper, y: number, out: Float32Array) {
  const gridY = clamp(y / block - 0.5, 0, rows - 1);
  const top = Math.floor(gridY) * columns;
  const bottom = Math.min(rows - 1, Math.floor(gridY) + 1) * columns;
  const mixY = gridY - Math.floor(gridY);
  const at = (column: number) => values[top + column] * (1 - mixY) + values[bottom + column] * mixY;

  const half = block / 2;
  for (let column = -1; column < columns; column++) {
    const left = at(Math.max(0, column));
    const right = at(Math.min(columns - 1, column + 1));
    const start = column * block + half;
    const from = Math.max(0, Math.ceil(start));
    const to = Math.min(out.length, Math.ceil(start + block));
    for (let x = from; x < to; x++) out[x] = left + ((right - left) * (x - start)) / block;
  }
}

/** Running totals of the pixels that belong to long, straight, nearly unbroken runs. */
function totalLongRuns(marks: Uint8Array, length: number, lines: number, size: number): Uint16Array {
  const minRun = Math.max(8, size * MIN_RUN);
  const maxBreak = Math.max(1, Math.round(size * MAX_BREAK));
  const totals = new Uint16Array((length + 1) * lines);
  const inRun = new Uint8Array(length);

  for (let line = 0; line < lines; line++) {
    const offset = line * length;
    let start = -1;
    let last = -1;
    let count = 0;
    let any = false;
    const finish = () => {
      const span = last - start + 1;
      if (start < 0 || span < minRun || count < span * 0.8) return;
      inRun.fill(1, start, last + 1);
      any = true;
    };
    for (let i = 0; i < length; i++) {
      if (marks[offset + i] === 0) continue;
      if (start < 0 || i - last > maxBreak + 1) {
        finish();
        start = i;
        count = 0;
      }
      last = i;
      count++;
    }
    finish();
    if (!any) continue; // totals are already zero

    const base = line * (length + 1);
    for (let i = 0, total = 0; i < length; i++) {
      total += inRun[i];
      totals[base + i + 1] = total;
    }
    inRun.fill(0);
  }
  return totals;
}

// ---------------------------------------------------------------------------
// Ink → walls
// ---------------------------------------------------------------------------

/** How much of the stretch from `from` to `to` is long, straight ink on one line. */
export function coverageAt(drawing: Drawing, axis: Axis, from: number, to: number, line: number): number {
  const lines = axis === "h" ? drawing.height : drawing.width;
  const length = axis === "h" ? drawing.width : drawing.height;
  const start = clamp(Math.round(from), 0, length);
  const end = clamp(Math.round(to), 0, length);
  const base = clamp(Math.floor(line), 0, lines - 1) * (length + 1);
  return end > start ? (drawing.runs[axis][base + end] - drawing.runs[axis][base + start]) / (end - start) : 0;
}

/** The same for a known wall. Checks its faces too, because a double-line wall is empty in the middle. */
export function wallCoverage(drawing: Drawing, axis: Axis, from: number, to: number, wall: Wall): number {
  const across = [-0.4, 0, 0.4].map((share) => wall.center + share * wall.thickness);
  return Math.max(...across.map((line) => coverageAt(drawing, axis, from, to, line)));
}

/** Every wall-like band parallel to a stretch, within reach of `position`. */
export function findWalls(drawing: Drawing, axis: Axis, from: number, to: number, position: number): Wall[] {
  const lines = axis === "h" ? drawing.height : drawing.width;
  if (to - from < 6) return [];

  // How much of the stretch is inked, line by line.
  const reach = reachOf(axis, drawing);
  const maxWall = drawing.size * MAX_WALL;
  const first = clamp(Math.floor(position - reach - maxWall), 0, lines);
  const last = clamp(Math.ceil(position + reach + maxWall), 0, lines);
  const coverage: number[] = [];
  for (let line = first; line < last; line++) coverage.push(coverageAt(drawing, axis, from, to, line));

  // Neighbouring inked lines form a band.
  const bands: { start: number; end: number; coverage: number }[] = [];
  for (let i = 0; i < coverage.length; i++) {
    if (coverage[i] < MIN_COVERAGE * 0.8) continue;
    let stop = i;
    let peak = 0;
    while (stop < coverage.length && coverage[stop] >= MIN_COVERAGE * 0.8) peak = Math.max(peak, coverage[stop++]);
    let a = i;
    let b = stop;
    while (coverage[a] < peak * 0.4) a++;
    while (coverage[b - 1] < peak * 0.4) b--;
    const mean = average(coverage.slice(a, b));
    if (mean >= MIN_COVERAGE) bands.push({ start: first + a, end: first + b, coverage: mean });
    i = stop;
  }

  // A band can be a solid wall, and two bands close together can be the faces of a hollow one.
  const walls: Wall[] = bands.map((band) => ({
    center: (band.start + band.end) / 2,
    thickness: band.end - band.start,
    coverage: band.coverage,
    hollow: false,
  }));
  bands.forEach((near, i) => {
    for (const far of bands.slice(i + 1)) {
      const thickness = far.end - near.start;
      if (thickness > maxWall) break;
      const lineThickness = Math.max(near.end - near.start, far.end - far.start);
      if (thickness < lineThickness * 2.2) continue;
      // Two faces of one wall cover the same length. A wall and a piece of furniture don't.
      const coverage = Math.min(near.coverage, far.coverage) ** 2 / Math.max(near.coverage, far.coverage);
      if (coverage < MIN_COVERAGE * 0.8) continue;
      walls.push({ center: (near.start + far.end) / 2, thickness, coverage, hollow: true });
    }
  });
  return walls.filter((wall) => Math.abs(wall.center - position) <= reach);
}

/** 1 for a typical wall of this drawing, less for thin lines (dimensions, furniture) and odd pairs. */
export function looksLikeWall(wall: Wall, style: WallStyle): number {
  const ratio = wall.thickness / style.thickness;
  if (style.hollow) {
    if (!wall.hollow) return ratio > 0.5 ? 0.9 : 0.3;
    return ratio > 0.75 && ratio < 1.35 ? 1 : ratio > 0.4 && ratio < 2.6 ? 0.6 : 0.2;
  }
  if (wall.hollow) return style.thickness < 4 ? 0.2 : ratio > 0.75 && ratio < 1.35 ? 0.6 : ratio > 0.5 && ratio < 1.6 ? 0.35 : 0.2;
  if (ratio < 0.35) return 0.15; // a thin line among thick walls
  return Math.min(1, ratio ** 0.75);
}

/** Nearly horizontal, nearly vertical, or slanted (null). */
export function straightAxis(a: MapPoint, b: MapPoint, drawing: Drawing): Axis | null {
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.y - a.y);
  const long = Math.max(dx, dy);
  const short = Math.min(dx, dy);
  const isStraight = short <= long * 0.2 || (short <= long * 0.35 && short <= drawing.size * 0.012);
  if (!isStraight) return null;
  return dx >= dy ? "h" : "v";
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export const reachOf = (axis: Axis, drawing: Drawing) => (axis === "h" ? drawing.height : drawing.width) * REACH;
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
export const quantile = (values: number[], share: number) => [...values].sort((a, b) => a - b)[Math.floor(values.length * share)];
export const median = (values: number[]) => quantile(values, 0.5);

/** The value that `share` of the counted pixels are at or below. */
function histogramShare(histogram: Uint32Array, count: number, share: number): number {
  let seen = 0;
  for (let value = 0; value < histogram.length; value++) {
    seen += histogram[value];
    if (seen >= count * share) return value;
  }
  return histogram.length - 1;
}
