// Words and colours for rooms, doors and windows.

import type { MapOpening, MapRoom, RoomType } from "@/lib/blueprint-map";
import type { OpeningLink } from "./geometry";

// Brass doors, steel windows and daylight for whatever is selected, like the window on the landing page.
export const INK_COLOR = "#1c1610";
export const DOOR_COLOR = "#a8640c";
export const WINDOW_COLOR = "#33708f";
export const LIGHT_COLOR = "#f4c56d";

export const ROOM_TYPE_NAMES: Record<RoomType, string | null> = {
  bedroom: "Bedroom",
  bathroom: "Bathroom",
  kitchen: "Kitchen",
  living: "Living room",
  dining: "Dining room",
  hallway: "Hallway",
  other: null,
};

export interface RoomName {
  name: string;
  copy: string | null; // "1 of 2" when several rooms share a name
}

export function nameRooms(rooms: MapRoom[]): Map<string, RoomName> {
  const nameOf = (room: MapRoom) => room.name.trim() || "Unnamed room";
  const keyOf = (room: MapRoom) => nameOf(room).toLowerCase();
  const totals = new Map<string, number>();
  for (const room of rooms) totals.set(keyOf(room), (totals.get(keyOf(room)) ?? 0) + 1);

  const seen = new Map<string, number>();
  return new Map(
    rooms.map((room) => {
      const total = totals.get(keyOf(room)) ?? 1;
      const position = (seen.get(keyOf(room)) ?? 0) + 1;
      seen.set(keyOf(room), position);
      return [room.id, { name: nameOf(room), copy: total > 1 ? `${position} of ${total}` : null }];
    })
  );
}

export const fullRoomName = ({ name, copy }: RoomName) => (copy ? `${name} (${copy})` : name);

/** "Door D2" with a printed label, otherwise "Door 2". */
export function nameOpening({ id, type, label }: MapOpening): string {
  const kind = type === "door" ? "Door" : "Window";
  const text = label?.trim() || id.split("-").pop() || "";
  return text.toLowerCase().startsWith(type) ? text : `${kind} ${text}`;
}

/** "KITCHEN to HALL", "LIVING ROOM to outside", "KITCHEN", or null when we aren't sure. */
export function describeLink(opening: MapOpening, link: OpeningLink, names: Map<string, RoomName>): string | null {
  const places = link.roomIds.map((id) => fullRoomName(names.get(id) ?? { name: "Room", copy: null }));
  if (link.outside) places.push("outside");
  return places.length ? places.join(opening.type === "door" ? " to " : " and ") : null;
}

export const countOf = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
