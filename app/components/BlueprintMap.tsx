"use client";

import { useEffect, useEffectEvent, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type { BlueprintMapData } from "@/lib/blueprint-map";
import { countOf, describeLink, fullRoomName, nameOpening, nameRooms } from "./blueprint-map/describe";
import { createMapEngine, type MapEngine, type Spot, type View } from "./blueprint-map/engine";
import { boxOf, findLabelSpot, hitTest, linkOpenings } from "./blueprint-map/geometry";
import { BaseShapes, Highlights, RoomLabels, fitLabels, isLabelled } from "./blueprint-map/MapLayers";
import { Details, FOCUS_RING, ItemLists, type ListTab } from "./blueprint-map/MapPanel";

interface BlueprintMapProps {
  imageUrl: string;
  data: BlueprintMapData;
  fileName: string;
}

type DrawingMode = "show" | "dim" | "hide";

const DRAWING_MODES: { id: DrawingMode; label: string }[] = [
  { id: "show", label: "Show" },
  { id: "dim", label: "Dim" },
  { id: "hide", label: "Hide" },
];

const PAN_STEP = 80;
const ZOOM_STEP = 1.5;
const WIDE = 768; // same as Tailwind's @3xl: the panel sits beside the map
const NARROW = 576; // same as Tailwind's @xl: below this the buttons sit under the map

/** An interactive map of an uploaded floor plan: the drawing with its rooms, doors and windows on top. */
export default function BlueprintMap(props: BlueprintMapProps) {
  // A new drawing starts with a fresh map.
  return <MapWithPanel key={props.imageUrl} {...props} />;
}

function MapWithPanel({ imageUrl, data, fileName }: BlueprintMapProps) {
  const id = useId();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hover, setHover] = useState<{ id: string; from: "map" | "panel" } | null>(null);
  const [tab, setTab] = useState<ListTab>("rooms");
  const [showRooms, setShowRooms] = useState(true);
  const [showOpenings, setShowOpenings] = useState(true);
  const [drawing, setDrawing] = useState<DrawingMode>("show");
  const [limits, setLimits] = useState({ atMin: true, atMax: false });
  const [scrollHint, setScrollHint] = useState({ text: "", isVisible: false });
  const [isLarge, setIsLarge] = useState(false); // covers the page or, where possible, the screen
  const [isWide, setIsWide] = useState(false);
  const [isNarrow, setIsNarrow] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const rootRef = useRef<HTMLElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<SVGGElement>(null);
  const labelsRef = useRef<SVGGElement>(null);
  const calloutRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const detailsRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const buttonsRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<MapEngine | null>(null);
  const hintTimer = useRef<number | undefined>(undefined);

  const { width, height } = data;

  // --- What the drawing contains ---

  const names = useMemo(() => nameRooms(data.rooms), [data]);
  const links = useMemo(() => linkOpenings(data), [data]);
  const spots = useMemo(() => new Map(data.rooms.map((room) => [room.id, findLabelSpot(room.corners)])), [data]);
  const lists = useMemo(
    () => ({
      rooms: data.rooms,
      doors: data.openings.filter(({ type }) => type === "door"),
      windows: data.openings.filter(({ type }) => type === "window"),
    }),
    [data]
  );

  const find = (itemId: string | null | undefined) =>
    data.rooms.find((room) => room.id === itemId) ?? data.openings.find((opening) => opening.id === itemId) ?? null;
  const openingsOf = (itemId: string | undefined) =>
    data.openings.filter((opening) => itemId && links.get(opening.id)?.roomIds.includes(itemId));

  const selected = find(selectedId);
  const hovered = find(hover?.id);
  const joinedRooms =
    selected && !("corners" in selected)
      ? data.rooms.filter((room) => links.get(selected.id)?.roomIds.includes(room.id))
      : [];

  /** The name and one more line, for the labels on the map. */
  const summarize = (item: NonNullable<typeof selected>) => {
    if ("corners" in item) {
      return { title: fullRoomName(names.get(item.id)!), text: item.dimensions, isPrinted: true };
    }
    return { title: nameOpening(item), text: describeLink(item, links.get(item.id)!, names), isPrinted: false };
  };

  // One label is pinned to an item: the one hovered in the panel, otherwise the selected one.
  const pinned = hover?.from === "panel" && hovered ? hovered : selected;
  const pinnedText = pinned && summarize(pinned);
  const tooltip = hover?.from === "map" && hovered && hovered.id !== pinned?.id ? summarize(hovered) : null;

  // --- Actions ---

  const select = (itemId: string | null, from: "map" | "panel") => {
    const item = find(itemId);
    setSelectedId(item?.id ?? null);
    if (!item) return;
    setTab("corners" in item ? "rooms" : item.type === "door" ? "doors" : "windows");

    panelRef.current?.scrollTo({ top: 0 }); // in full screen on a phone the details sit at the top

    const isRoom = "corners" in item;
    const minSize = from === "map" ? 0 : isRoom ? 56 : 14;
    engineRef.current?.reveal(boxOf(isRoom ? item.corners : [item.from, item.to]), { minSize });
    if (from === "panel") {
      // On a phone the map may have scrolled out of sight.
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      frameRef.current?.scrollIntoView({ block: "nearest", behavior: still ? "auto" : "smooth" });
    }
  };

  const hoverFromPanel = (itemId: string | null) => {
    engineRef.current?.forgetPointer();
    setHover(itemId ? { id: itemId, from: "panel" } : null);
  };

  const clear = () => {
    setSelectedId(null);
    setHover(null);
  };

  const toggleFullScreen = () => {
    setIsLarge(!isLarge);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (!isLarge) {
      // Where the browser refuses (iPhones, embedded pages) the map still covers the whole page.
      rootRef.current?.requestFullscreen?.().catch(() => {});
    }
  };

  // --- The moving map ---

  /** What is at a point of the drawing. Fingers get a wider reach than a mouse. */
  const itemAt = (point: Spot, scale: number, touch: boolean) =>
    hitTest(
      point,
      { rooms: showRooms ? data.rooms : [], openings: showOpenings ? data.openings : [] },
      spots,
      (touch ? 12 : 7) / scale,
      (touch ? 22 : 12) / scale
    );

  const handleMove = useEffectEvent((view: View, frame: { width: number; height: number }, pointer: Spot | null) => {
    const callout = calloutRef.current;
    const calloutSize = callout && { width: callout.offsetWidth, height: callout.offsetHeight };
    const tip = tooltipRef.current;
    const tipSize = tip && { width: tip.offsetWidth, height: tip.offsetHeight };

    const layer = labelsRef.current;
    if (layer) {
      layer.style.setProperty("--unscale", String(1 / view.k));
      fitLabels(layer, view.k);
    }

    if (callout && calloutSize && pinned) {
      const box = boxOf("corners" in pinned ? pinned.corners : [pinned.from, pinned.to]);
      const left = view.x + box.minX * view.k;
      const right = view.x + box.maxX * view.k;
      const top = view.y + box.minY * view.k;
      const bottom = view.y + box.maxY * view.k;
      const gap = 10;
      const isOnScreen = right > 0 && left < frame.width && bottom > 0 && top < frame.height;
      const fitsAbove = top - gap - calloutSize.height >= 6;
      const fitsBelow = bottom + gap + calloutSize.height <= frame.height - 6;
      const y = fitsAbove ? top - gap - calloutSize.height : fitsBelow ? bottom + gap : Math.max(6, top + gap);
      const x = (Math.max(left, 0) + Math.min(right, frame.width)) / 2 - calloutSize.width / 2;
      const isRepeated = "corners" in pinned && isLabelled(layer, pinned);
      callout.style.visibility = isOnScreen && !isRepeated ? "visible" : "hidden";
      callout.style.transform = `translate(${Math.round(Math.max(6, Math.min(x, frame.width - calloutSize.width - 6)))}px, ${Math.round(y)}px)`;
    }

    if (pointer) {
      const point = { x: (pointer.x - view.x) / view.k, y: (pointer.y - view.y) / view.k };
      const overId = itemAt(point, view.k, false);
      if (overId ? hover?.id !== overId || hover.from !== "map" : hover) {
        setHover(overId ? { id: overId, from: "map" } : null);
      }
      if (tip && tipSize) {
        const x = pointer.x + 14 + tipSize.width > frame.width - 6 ? pointer.x - 10 - tipSize.width : pointer.x + 14;
        const y = pointer.y + 18 + tipSize.height > frame.height - 6 ? pointer.y - 10 - tipSize.height : pointer.y + 18;
        const isRepeated = hovered && "corners" in hovered && isLabelled(layer, hovered);
        tip.style.visibility = isRepeated ? "hidden" : "visible";
        tip.style.transform = `translate(${Math.round(Math.max(6, x))}px, ${Math.round(Math.max(6, y))}px)`;
      }
    } else if (hover?.from === "map") {
      setHover(null);
    }
  });

  const handleTap = useEffectEvent((spot: Spot, view: View, touch: boolean) => {
    const point = { x: (spot.x - view.x) / view.k, y: (spot.y - view.y) / view.k };
    select(itemAt(point, view.k, touch), "map");
  });

  const handlePlainScroll = useEffectEvent(() => {
    const text = `Hold ${/Mac/.test(navigator.userAgent) ? "⌘" : "Ctrl"} and scroll to zoom`;
    setScrollHint({ text, isVisible: true });
    window.clearTimeout(hintTimer.current);
    hintTimer.current = window.setTimeout(() => setScrollHint({ text, isVisible: false }), 1400);
  });

  const wheelAlwaysZooms = useEffectEvent(() => isLarge);

  useLayoutEffect(() => {
    const engine = createMapEngine({
      frame: frameRef.current!,
      world: worldRef.current!,
      width,
      height,
      gutter: () => {
        const buttons = buttonsRef.current!;
        return getComputedStyle(buttons).position === "absolute" ? buttons.offsetWidth + 4 : 0;
      },
      onMove: (view, frame, pointer) => handleMove(view, frame, pointer),
      onTap: (spot, view, touch) => handleTap(spot, view, touch),
      onLimits: (next) => setLimits(next),
      onPlainScroll: () => handlePlainScroll(),
      wheelAlwaysZooms: () => wheelAlwaysZooms(),
    });
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [width, height]);

  // Put new labels in place before they are painted.
  const pinnedId = pinned?.id;
  const tooltipId = tooltip && hover?.id;
  useLayoutEffect(() => {
    engineRef.current?.refresh();
  }, [pinnedId, tooltipId, drawing, showRooms, showOpenings, data, isLarge]);

  useEffect(() => {
    const root = rootRef.current!;
    const onFullScreenChange = () => setIsLarge(document.fullscreenElement === root);
    const observer = new ResizeObserver(([entry]) => {
      setIsWide(entry.contentRect.width >= WIDE);
      setIsNarrow(entry.contentRect.width < NARROW);
    });
    observer.observe(root);
    document.addEventListener("fullscreenchange", onFullScreenChange);
    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", onFullScreenChange);
      window.clearTimeout(hintTimer.current);
    };
  }, []);

  // The page behind a large map must not scroll.
  useEffect(() => {
    if (!isLarge) return;
    const before = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.documentElement.style.overflow = before;
    };
  }, [isLarge]);

  // --- Keyboard ---

  const onMapKey = (event: KeyboardEvent) => {
    const engine = engineRef.current;
    if (!engine || event.ctrlKey || event.metaKey || event.altKey) return;
    const pan = {
      ArrowLeft: [PAN_STEP, 0],
      ArrowRight: [-PAN_STEP, 0],
      ArrowUp: [0, PAN_STEP],
      ArrowDown: [0, -PAN_STEP],
    }[event.key];
    if (pan) {
      // At the edge of the drawing the key scrolls the page as usual.
      if (engine.panBy(pan[0], pan[1])) event.preventDefault();
    } else if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      engine.zoomBy(ZOOM_STEP);
    } else if (event.key === "-" || event.key === "_") {
      event.preventDefault();
      engine.zoomBy(1 / ZOOM_STEP);
    } else if (event.key === "0") {
      event.preventDefault();
      engine.fit();
    }
  };

  const onRootKey = (event: KeyboardEvent) => {
    if (event.key === "Tab" && isLarge) keepFocusInside(rootRef.current!, event);
    if (event.key !== "Escape") return;
    if (selected) {
      const hadFocus = detailsRef.current?.contains(document.activeElement);
      clear();
      if (hadFocus) frameRef.current?.focus({ preventScroll: true });
    } else if (isLarge) {
      toggleFullScreen();
    }
  };

  // --- Layout ---

  const title = data.title?.trim() || fileName;
  const scale = data.scale?.trim();
  const showLabels = drawing === "hide" && showRooms;

  const hasItems = data.rooms.length + data.openings.length > 0;
  const details = hasItems && (
    <Details
      key="details"
      ref={detailsRef}
      headingId={`${id}-selected`}
      item={selected}
      roomOpenings={openingsOf(selected?.id)}
      rooms={data.rooms}
      names={names}
      links={links}
      onHover={hoverFromPanel}
      onSelect={(itemId) => {
        select(itemId, "panel");
        setHover(null);
        detailsRef.current?.focus({ preventScroll: true });
      }}
      onClear={() => {
        clear();
        frameRef.current?.focus({ preventScroll: true });
      }}
    />
  );
  const list = (
    <ItemLists
      key="list"
      baseId={id}
      tab={tab}
      onTab={setTab}
      items={lists}
      selectedId={selected?.id ?? null}
      hoveredId={hovered?.id ?? null}
      names={names}
      links={links}
      onHover={hoverFromPanel}
      onSelect={(itemId) => select(itemId, "panel")}
    />
  );

  return (
    <section
      ref={rootRef}
      aria-label={`Map of ${title}`}
      role={isLarge ? "dialog" : undefined}
      aria-modal={isLarge || undefined}
      onKeyDown={onRootKey}
      className={`@container flex flex-col overflow-hidden bg-card text-foreground ${
        isLarge ? "fixed inset-0 z-50 h-dvh w-full" : ""
      }`}
    >
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-card-border px-4 py-3">
        <div className="min-w-0 max-w-full">
          {data.title?.trim() ? (
            <h3 className="text-xl font-medium tracking-tight text-foreground wrap-anywhere">{title}</h3>
          ) : (
            <h3 title={fileName} className="truncate text-xl font-medium tracking-tight text-foreground">
              {title}
            </h3>
          )}
          <p className="mt-0.5 flex flex-wrap gap-x-4 text-xs leading-5 text-muted">
            <span>{countOf(data.rooms.length, "room")}</span>
            <span>{countOf(lists.doors.length, "door")}</span>
            <span>{countOf(lists.windows.length, "window")}</span>
            {scale && <span className="wrap-anywhere">{/scale/i.test(scale) ? scale : `Scale ${scale}`}</span>}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <LayerSwitch isOn={showRooms} onToggle={() => setShowRooms(!showRooms)}>
            Rooms
          </LayerSwitch>
          <LayerSwitch isOn={showOpenings} onToggle={() => setShowOpenings(!showOpenings)}>
            Doors &amp; windows
          </LayerSwitch>
          <fieldset className="flex items-center">
            <legend className="sr-only">Drawing</legend>
            <span aria-hidden className="pl-2 pr-1 text-sm text-muted">
              Drawing
            </span>
            {DRAWING_MODES.map((mode) => (
              <label key={mode.id} className="cursor-pointer">
                <input
                  type="radio"
                  name={`${id}-drawing`}
                  checked={drawing === mode.id}
                  onChange={() => setDrawing(mode.id)}
                  className="peer sr-only"
                />
                <span className="flex h-9 items-center px-2.5 text-sm font-semibold text-muted underline-offset-[0.4em] transition-colors hover:text-foreground peer-checked:text-foreground peer-checked:underline peer-checked:decoration-accent peer-checked:decoration-2 peer-focus-visible:ring-2 peer-focus-visible:ring-accent pointer-coarse:h-11 pointer-coarse:px-3">
                  {mode.label}
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      </header>

      <div
        className={`grid @3xl:grid-cols-[minmax(0,1fr)_19rem] ${
          isLarge ? "min-h-0 flex-1 grid-rows-[minmax(0,1fr)_minmax(0,42%)] @3xl:grid-rows-[minmax(0,1fr)]" : ""
        }`}
      >
        <div className="relative flex min-h-0 min-w-0 flex-col">
          <div
            className={`relative min-w-0 overflow-hidden bg-beige-200 ${
              isLarge ? "min-h-0 flex-1" : "aspect-(--sheet) max-h-[62svh] min-h-64 w-full @3xl:max-h-[min(42rem,78vh)] @3xl:min-h-112"
            }`}
            style={{ "--sheet": `${width} / ${height}` } as React.CSSProperties}
          >
            <div
              ref={frameRef}
              role="application"
              aria-roledescription="map"
              aria-label={`Floor plan, ${countOf(data.rooms.length, "room")}`}
              aria-describedby={`${id}-keys`}
              tabIndex={0}
              onKeyDown={onMapKey}
              className="peer absolute inset-0 scroll-mt-20 cursor-default touch-pan-y select-none overflow-hidden outline-none data-[movable=true]:cursor-grab data-[dragging=true]:cursor-grabbing"
            >
              <svg aria-hidden className="pointer-events-none absolute inset-0 h-full w-full">
                <g ref={worldRef}>
                  <rect width={width} height={height} fill="#ffffff" />
                  {drawing !== "hide" && (
                    <image
                      href={imageUrl}
                      width={width}
                      height={height}
                      preserveAspectRatio="none"
                      opacity={drawing === "dim" ? 0.35 : 1}
                      onError={() => setImageFailed(true)}
                    />
                  )}
                  <BaseShapes
                    rooms={showRooms ? lists.rooms : NONE}
                    openings={showOpenings ? data.openings : NONE}
                    strong={drawing !== "show"}
                    slim={isNarrow}
                  />
                  <Highlights
                    hovered={hovered}
                    selected={selected}
                    joinedRooms={joinedRooms}
                    slim={isNarrow}
                    openings={showOpenings ? [...new Set([...openingsOf(hovered?.id), ...openingsOf(selected?.id)])] : NONE}
                  />
                  {showLabels && (
                    <g ref={labelsRef}>
                      <RoomLabels rooms={data.rooms} names={names} spots={spots} />
                    </g>
                  )}
                </g>
              </svg>

              {pinnedText && <MapLabel ref={calloutRef} {...pinnedText} isPinned={pinned === selected} />}
              {tooltip && <MapLabel ref={tooltipRef} {...tooltip} isPinned={false} />}
            </div>

            <span
              aria-hidden
              className="pointer-events-none absolute inset-0 hidden ring-[3px] ring-inset ring-accent peer-focus-visible:block"
            />

            <p
              aria-hidden
              className={`pointer-events-none absolute inset-x-0 bottom-4 mx-auto w-fit rounded-full bg-[#1c1610]/90 px-4 py-2 text-sm font-medium text-white motion-safe:transition-opacity motion-safe:duration-300 ${
                scrollHint.isVisible ? "opacity-100" : "opacity-0"
              }`}
            >
              {scrollHint.text}
            </p>
            {imageFailed && (
              <p role="alert" className="absolute left-3 top-3 max-w-64 bg-[#1c1610] px-3 py-2 text-sm text-white">
                The drawing couldn&apos;t be shown. Upload it again to see it under the map.
              </p>
            )}
          </div>

          {/* On top of a roomy map, but below a small one so they don't cover any rooms. */}
          <div
            ref={buttonsRef}
            className="pointer-events-none flex justify-between gap-1.5 border-t border-card-border px-4 py-2 @xl:absolute @xl:inset-y-3 @xl:right-3 @xl:flex-col-reverse @xl:border-t-0 @xl:p-0"
          >
            <div className="flex gap-1.5 @xl:flex-col">
              <MapButton label="Zoom in" isOff={limits.atMax} onClick={() => engineRef.current?.zoomBy(ZOOM_STEP)}>
                <Icon path="M8 3v10M3 8h10" />
              </MapButton>
              <MapButton label="Zoom out" isOff={limits.atMin} onClick={() => engineRef.current?.zoomBy(1 / ZOOM_STEP)}>
                <Icon path="M3 8h10" />
              </MapButton>
              <MapButton label="Fit the whole drawing" isOff={limits.atMin} onClick={() => engineRef.current?.fit()}>
                <span className="text-xs font-semibold">Fit</span>
              </MapButton>
            </div>
            <MapButton label={isLarge ? "Leave full screen" : "Full screen"} onClick={toggleFullScreen}>
              <Icon path={isLarge ? "M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4" : "M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"} />
            </MapButton>
          </div>
        </div>

        <div
          ref={panelRef}
          className={`relative min-h-0 min-w-0 border-t border-card-border @3xl:border-l @3xl:border-t-0 ${
            isLarge ? "overflow-y-auto" : ""
          }`}
        >
          {/* Beside the map the panel takes the map's height, and the list scrolls inside it. */}
          <div className="flex flex-col @3xl:absolute @3xl:inset-0">
            {isWide ? [list, details] : [details, list]}
          </div>
        </div>
      </div>

      <footer className="flex shrink-0 flex-wrap justify-between gap-x-6 gap-y-1 border-t border-card-border px-4 py-2.5 text-xs leading-5 text-muted">
        <p className="font-medium text-foreground">Read by AI from your drawing. Check it against the original.</p>
        <p className="pointer-coarse:hidden">
          {isLarge ? "Scroll" : "Hold Ctrl or ⌘ and scroll"} to zoom, then drag to move.
        </p>
        <p className="hidden pointer-coarse:block">Pinch to zoom, then drag to move.</p>
      </footer>

      <p id={`${id}-keys`} hidden>
        Arrow keys move the map. Plus and minus zoom. Zero shows the whole drawing. Escape clears the selection. Rooms,
        doors and windows are also listed after the map.
      </p>
      <p role="status" className="sr-only">
        {selected && [`Selected ${summarize(selected).title}`, summarize(selected).text].filter(Boolean).join(", ")}
      </p>
    </section>
  );
}

const NONE: never[] = [];

/** In full screen, Tab goes round the map's own controls instead of to the page behind it. */
function keepFocusInside(root: HTMLElement, event: KeyboardEvent) {
  const stops = [...root.querySelectorAll<HTMLElement>("button, input, [tabindex]")].filter(
    (element) => element.tabIndex >= 0 && element.getClientRects().length > 0
  );
  const [first, last] = [stops[0], stops[stops.length - 1]];
  if (document.activeElement !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

function Icon({ path }: { path: string }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 16 16"
      className="h-4 w-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={path} />
    </svg>
  );
}

function LayerSwitch({ isOn, onToggle, children }: { isOn: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={isOn}
      onClick={onToggle}
      className={`flex h-9 cursor-pointer items-center gap-2 px-2 text-sm font-semibold transition-colors pointer-coarse:h-11 ${FOCUS_RING} ${
        isOn
          ? "text-foreground"
          : "text-muted hover:text-foreground"
      }`}
    >
      <span
        aria-hidden
        className={`flex h-3.5 w-3.5 items-center justify-center border ${
          isOn ? "border-accent bg-accent text-accent-ink" : "border-beige-muted"
        }`}
      >
        {isOn && (
          <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.8">
            <path d="m2 5.2 2.2 2.1L8 3" />
          </svg>
        )}
      </span>
      {children}
    </button>
  );
}

function MapButton({
  label,
  isOff = false,
  onClick,
  children,
}: {
  label: string;
  isOff?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  // aria-disabled keeps the focus on the button when a zoom limit is reached.
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-disabled={isOff || undefined}
      onClick={() => !isOff && onClick()}
      className={`pointer-events-auto flex h-10 w-10 items-center justify-center bg-card transition-colors pointer-coarse:h-11 pointer-coarse:w-11 ${FOCUS_RING} ${
        isOff ? "cursor-default text-muted/50" : "cursor-pointer text-foreground hover:bg-beige-100"
      }`}
    >
      {children}
    </button>
  );
}

/** A small label over the map: daylight for the selected item, dark for the one under the pointer.
 *  The map puts it in place, so it starts out hidden. */
function MapLabel({
  ref,
  title,
  text,
  isPrinted,
  isPinned,
}: {
  ref: React.Ref<HTMLDivElement>;
  title: string;
  text: string | null;
  isPrinted: boolean;
  isPinned: boolean;
}) {
  return (
    <div
      ref={ref}
      aria-hidden
      className={`pointer-events-none invisible absolute left-0 top-0 w-max max-w-[min(15rem,80%)] rounded-lg px-3 py-2 ${
        isPinned ? "bg-daylight text-daylight-ink" : "bg-[#1c1610] text-white"
      }`}
    >
      <p className="text-sm font-semibold leading-5 wrap-anywhere">{title}</p>
      {text && <p className={`text-xs wrap-anywhere ${isPrinted ? "font-mono" : ""}`}>{text}</p>}
    </div>
  );
}
