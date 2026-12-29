// The panel next to the map: a list of rooms, doors and windows, and details of the selected one.

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { MapOpening, MapRoom } from "@/lib/blueprint-map";
import { ROOM_TYPE_NAMES, describeLink, fullRoomName, nameOpening, type RoomName } from "./describe";
import type { OpeningLink } from "./geometry";

export type ListTab = "rooms" | "doors" | "windows";

export const FOCUS_RING =
  "outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 focus-visible:ring-offset-card";
const INNER_RING = "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent";

interface Linked {
  names: Map<string, RoomName>;
  links: Map<string, OpeningLink>;
  onSelect: (id: string) => void;
  onHover: (id: string | null) => void;
}

/** The same marks as on the map, so the lists double as its key. */
function OpeningSwatch({ type }: { type: MapOpening["type"] }) {
  return (
    <svg aria-hidden viewBox="0 0 14 14" className="h-3.5 w-3.5 shrink-0">
      {type === "door" ? (
        <rect y="4.5" width="14" height="5" className="fill-[#a8640c] dark:fill-[#d8923a]" />
      ) : (
        <path d="M0 5h14M0 9h14" strokeWidth="2" className="stroke-[#33708f] dark:stroke-[#6fb1d0]" />
      )}
    </svg>
  );
}

// --- Lists ---

const TABS: { id: ListTab; label: string; empty: string }[] = [
  { id: "rooms", label: "Rooms", empty: "No rooms were found on this drawing." },
  { id: "doors", label: "Doors", empty: "No doors were found on this drawing." },
  { id: "windows", label: "Windows", empty: "No windows were found on this drawing." },
];

export function ItemLists({
  baseId,
  tab,
  onTab,
  items,
  selectedId,
  hoveredId,
  ...linked
}: Linked & {
  baseId: string;
  tab: ListTab;
  onTab: (tab: ListTab) => void;
  items: Record<ListTab, (MapRoom | MapOpening)[]>;
  selectedId: string | null;
  hoveredId: string | null;
}) {
  const { label, empty } = TABS.find(({ id }) => id === tab)!;
  const list = items[tab];

  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = TABS[(TABS.findIndex(({ id }) => id === tab) + step + TABS.length) % TABS.length];
    onTab(next.id);
    document.getElementById(`${baseId}-tab-${next.id}`)?.focus();
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div role="tablist" aria-label="Lists" className="flex shrink-0 border-b border-card-border px-2">
        {TABS.map(({ id, label }) => {
          const isOpen = id === tab;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${baseId}-tab-${id}`}
              aria-selected={isOpen}
              aria-controls={`${baseId}-list`}
              tabIndex={isOpen ? 0 : -1}
              onClick={() => onTab(id)}
              onKeyDown={onTabKey}
              className={`relative flex h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-semibold transition-colors ${INNER_RING} ${
                isOpen ? "text-foreground" : "text-muted hover:text-foreground"
              }`}
            >
              {label}
              <span className="font-mono text-xs font-medium tabular-nums text-muted">{items[id].length}</span>
              {isOpen && <span aria-hidden className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-accent" />}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-list`}
        aria-labelledby={`${baseId}-tab-${tab}`}
        className="flex min-h-0 flex-1 flex-col"
      >
        {list.length ? (
          <ItemList key={tab} label={label} items={list} selectedId={selectedId} hoveredId={hoveredId} {...linked} />
        ) : (
          <p className="px-4 py-5 text-sm text-muted">{empty}</p>
        )}
      </div>
    </div>
  );
}

function ItemList({
  label,
  items,
  selectedId,
  hoveredId,
  names,
  links,
  onSelect,
  onHover,
}: Linked & { label: string; items: (MapRoom | MapOpening)[]; selectedId: string | null; hoveredId: string | null }) {
  const listRef = useRef<HTMLDivElement>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // Tab reaches the list once; the arrow keys move inside it.
  const hasItem = (id: string | null) => items.some((item) => item.id === id);
  const tabStop = hasItem(focusedId) ? focusedId : hasItem(selectedId) ? selectedId : items[0].id;

  // Scroll only the list, never the page, to show a room that was picked on the map.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !row) return;
    const above = row.offsetTop - list.scrollTop;
    const below = above + row.offsetHeight - list.clientHeight;
    if (above < 0) list.scrollTop += above - 8;
    else if (below > 0) list.scrollTop += below + 8;
  }, [selectedId]);

  const onKey = (event: KeyboardEvent<HTMLElement>, id: string) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onSelect(id);
      return;
    }
    const row = event.currentTarget;
    const target = {
      ArrowDown: row.nextElementSibling,
      ArrowUp: row.previousElementSibling,
      Home: row.parentElement?.firstElementChild,
      End: row.parentElement?.lastElementChild,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    (target as HTMLElement | null)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label={label}
      className="relative max-h-104 min-h-0 flex-1 overflow-y-auto p-2 @3xl:max-h-none"
    >
      {items.map((item) => {
        const isSelected = item.id === selectedId;
        const isRoom = "corners" in item;
        const roomName = names.get(item.id);
        const link = links.get(item.id);
        const second = isRoom ? item.dimensions : link && describeLink(item, link, names);
        return (
          <div
            key={item.id}
            role="option"
            aria-selected={isSelected}
            tabIndex={item.id === tabStop ? 0 : -1}
            onClick={() => onSelect(item.id)}
            onKeyDown={(event) => onKey(event, item.id)}
            onFocus={() => {
              setFocusedId(item.id);
              onHover(item.id);
            }}
            onBlur={() => onHover(null)}
            onPointerEnter={(event) => event.pointerType === "mouse" && onHover(item.id)}
            onPointerLeave={(event) => event.pointerType === "mouse" && onHover(null)}
            className={`relative flex min-h-11 cursor-pointer gap-3 rounded-lg px-3 py-2 ${INNER_RING} ${
              isSelected ? "bg-daylight text-daylight-ink" : item.id === hoveredId ? "bg-beige-100" : ""
            }`}
          >
            {!isRoom && (
              <span className="flex h-6 items-center">
                <OpeningSwatch type={item.type} />
              </span>
            )}
            <span className={`min-w-0 flex-1 ${second || isRoom ? "" : "self-center"}`}>
              <span className="block text-base font-medium leading-6 wrap-anywhere">
                {isRoom ? roomName?.name : nameOpening(item)}
                {roomName?.copy && <span className="ml-1.5 text-sm font-normal opacity-80">{roomName.copy}</span>}
              </span>
              {(second || isRoom) && (
                <span
                  className={`block text-sm wrap-anywhere ${isSelected ? "" : "text-muted"} ${isRoom && second ? "font-mono" : ""}`}
                >
                  {second || "No dimensions printed"}
                </span>
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// --- Details of the selected item ---

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 text-sm">
      <dt className="w-20 shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 flex-1 text-foreground wrap-anywhere">{children}</dd>
    </div>
  );
}

function LinkButton({ id, children, onSelect, onHover }: { id: string; children: ReactNode } & Pick<Linked, "onSelect" | "onHover">) {
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      onFocus={() => onHover(id)}
      onBlur={() => onHover(null)}
      onPointerEnter={(event) => event.pointerType === "mouse" && onHover(id)}
      onPointerLeave={(event) => event.pointerType === "mouse" && onHover(null)}
      className={`inline-flex min-h-8 max-w-full cursor-pointer items-center gap-2 bg-beige-100 px-2.5 py-1 text-left text-sm font-medium text-foreground transition-colors hover:bg-daylight hover:text-daylight-ink pointer-coarse:min-h-11 pointer-coarse:px-3 ${FOCUS_RING}`}
    >
      {children}
    </button>
  );
}

export function Details({
  ref,
  headingId,
  item,
  roomOpenings,
  rooms,
  names,
  links,
  onSelect,
  onHover,
  onClear,
}: Linked & {
  ref: Ref<HTMLDivElement>;
  headingId: string;
  item: MapRoom | MapOpening | null;
  roomOpenings: MapOpening[];
  rooms: MapRoom[];
  onClear: () => void;
}) {
  if (!item) {
    return (
      <p className="shrink-0 border-card-border px-4 py-3 text-xs leading-5 text-muted not-last:border-b last:border-t">
        Select a room, door or window to see its details.
      </p>
    );
  }

  const isRoom = "corners" in item;
  const roomName = names.get(item.id);
  const linkButtons = { onSelect, onHover };
  const openingRow = (type: MapOpening["type"], label: string) => {
    const matches = roomOpenings.filter((opening) => opening.type === type);
    if (!matches.length) return null;
    return (
      <Fact label={label}>
        <span className="flex flex-wrap gap-1.5">
          {matches.map((opening) => (
            <LinkButton key={opening.id} id={opening.id} {...linkButtons}>
              <OpeningSwatch type={type} />
              <span className="min-w-0 wrap-anywhere">{describeFromRoom(opening, item.id, links, names)}</span>
            </LinkButton>
          ))}
        </span>
      </Fact>
    );
  };

  const typeName = isRoom ? ROOM_TYPE_NAMES[item.type] : null;
  const link = links.get(item.id);
  const joined = rooms.filter((room) => link?.roomIds.includes(room.id));

  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-labelledby={headingId}
      className="shrink-0 border-card-border px-4 pb-4 pt-3 outline-none not-last:border-b last:border-t @3xl:max-h-[62%] @3xl:overflow-y-auto"
    >
      <div className="flex items-start gap-2.5">
        <h4 id={headingId} className="min-w-0 flex-1 py-0.5 text-xl font-medium leading-7 tracking-tight text-foreground wrap-anywhere">
          {isRoom ? roomName?.name : nameOpening(item)}
          {roomName?.copy && <span className="ml-1.5 text-sm font-normal opacity-80">{roomName.copy}</span>}
        </h4>
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear selection"
          title="Clear selection (Esc)"
          className={`-mr-1.5 flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted transition-colors hover:bg-beige-100 hover:text-foreground pointer-coarse:-my-2 pointer-coarse:h-11 pointer-coarse:w-11 ${FOCUS_RING}`}
        >
          <svg aria-hidden viewBox="0 0 16 16" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>

      <dl className="mt-2 space-y-2">
        {isRoom ? (
          <>
            {typeName && <Fact label="Type">{typeName}</Fact>}
            <Fact label="Dimensions">
              {item.dimensions ? (
                <span className="font-mono text-sm">{item.dimensions}</span>
              ) : (
                <span className="text-muted">None printed</span>
              )}
            </Fact>
            {openingRow("door", "Doors")}
            {openingRow("window", "Windows")}
          </>
        ) : (
          <>
            <Fact label="Type">{item.type === "door" ? "Door" : "Window"}</Fact>
            <Fact label="Label">
              {item.label?.trim() ? (
                <span className="font-mono text-sm">{item.label}</span>
              ) : (
                <span className="text-muted">None printed</span>
              )}
            </Fact>
            {joined.length > 0 && (
              <Fact label={joined.length + Number(link?.outside) > 1 ? "Between" : "Room"}>
                <span className="flex flex-wrap items-center gap-1.5">
                  {joined.map((room) => (
                    <LinkButton key={room.id} id={room.id} {...linkButtons}>
                      <span className="min-w-0 wrap-anywhere">{fullRoomName(names.get(room.id)!)}</span>
                    </LinkButton>
                  ))}
                  {link?.outside && <span className="text-sm">and outside</span>}
                </span>
              </Fact>
            )}
          </>
        )}
      </dl>
    </div>
  );
}

/** From inside a room, a door reads "D2 to HALL", or "Door 2 to HALL" without a printed label. */
function describeFromRoom(
  opening: MapOpening,
  roomId: string,
  links: Map<string, OpeningLink>,
  names: Map<string, RoomName>
): string {
  const link = links.get(opening.id);
  const name = opening.label?.trim() || nameOpening(opening);
  const otherId = link?.roomIds.find((id) => id !== roomId);
  const other = otherId ? fullRoomName(names.get(otherId)!) : link?.outside ? "outside" : null;
  return other ? `${name} to ${other}` : name;
}
