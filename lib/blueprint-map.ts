// Shared data format for the interactive map of an uploaded drawing.
// Flow: file → lib/blueprint-file.ts (image) → /api/blueprint-map (AI reading) → toMapData()
//       → lib/snap-to-walls.ts (line up with the drawn walls) → app/components/BlueprintMap.tsx

import { z } from "zod";

export const ROOM_TYPES = ["bedroom", "bathroom", "kitchen", "living", "dining", "hallway", "other"] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

// --- What Gemini returns: whole numbers from 0 to 1000 across the full image ---
const GridNumber = z.number().int().min(0).max(1000);
const GridPoint = z.array(GridNumber).length(2); // [y, x], the order Gemini uses

export const BlueprintReadingSchema = z.object({
  isFloorPlan: z.boolean(),
  title: z.string().nullable(),
  scale: z.string().nullable(),
  rooms: z.array(
    z.object({
      name: z.string(),
      type: z.enum(ROOM_TYPES),
      corners: z.array(GridPoint), // in order around the walls
      dimensions: z.string().nullable(), // exactly as printed on the drawing
    })
  ),
  openings: z.array(
    z.object({
      type: z.enum(["door", "window"]),
      label: z.string().nullable(), // exactly as printed on the drawing
      ends: z.array(GridPoint).length(2), // both ends of the gap in the wall
    })
  ),
});

export type BlueprintReading = z.infer<typeof BlueprintReadingSchema>;

// --- What /api/blueprint-map returns ---
export type BlueprintMapError = "no_key" | "busy" | "bad_image" | "failed";

export type BlueprintMapResponse =
  | { status: "ok"; reading: BlueprintReading }
  | { status: "not_a_plan" }
  | { status: "error"; reason: BlueprintMapError };

// --- What the map draws: pixels of the prepared image ---
export interface MapPoint {
  x: number;
  y: number;
}

export interface MapRoom {
  id: string; // "room-1"
  name: string;
  type: RoomType;
  corners: MapPoint[]; // at least 3
  dimensions: string | null;
}

export interface MapOpening {
  id: string; // "door-1", "window-1"
  type: "door" | "window";
  label: string | null;
  from: MapPoint; // from and to run along the wall
  to: MapPoint;
}

export interface BlueprintMapData {
  width: number;
  height: number;
  title: string | null;
  scale: string | null;
  rooms: MapRoom[];
  openings: MapOpening[];
}

/** Converts an AI reading to pixels of an image with the given size. */
export function toMapData(reading: BlueprintReading, width: number, height: number): BlueprintMapData {
  const toPoint = ([y, x]: number[]): MapPoint => ({ x: (x / 1000) * width, y: (y / 1000) * height });
  const counts = { door: 0, window: 0 };

  return {
    width,
    height,
    title: reading.title,
    scale: reading.scale,
    rooms: reading.rooms.map((room, i) => ({
      id: `room-${i + 1}`,
      name: room.name,
      type: room.type,
      corners: room.corners.map(toPoint),
      dimensions: room.dimensions,
    })),
    openings: reading.openings.map((opening) => ({
      id: `${opening.type}-${++counts[opening.type]}`,
      type: opening.type,
      label: opening.label,
      from: toPoint(opening.ends[0]),
      to: toPoint(opening.ends[1]),
    })),
  };
}
