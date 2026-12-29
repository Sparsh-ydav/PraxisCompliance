// Pan and zoom for the map. It moves one SVG group directly, so React does not re-render
// while the map is moving. The React component creates it once and listens to its callbacks.

import type { Box } from "./geometry";

export interface View {
  x: number; // where the drawing's top-left corner sits in the frame
  y: number;
  k: number; // screen pixels per drawing pixel
}

interface EngineOptions {
  frame: HTMLElement; // the visible window
  world: SVGGElement; // the group that moves
  width: number; // drawing size
  height: number;
  /** Width to keep free on the right, for buttons on top of the map. Read when the size changes. */
  gutter: () => number;
  /** Runs after every move. `pointer` is the resting mouse, if it is over the map. */
  onMove: (view: View, frame: { width: number; height: number }, pointer: Spot | null) => void;
  onTap: (spot: Spot, view: View, touch: boolean) => void;
  onLimits: (limits: ZoomLimits) => void;
  /** Someone scrolled over the map without the zoom key. */
  onPlainScroll: () => void;
  /** In full screen there is no page to scroll, so a plain wheel can zoom. */
  wheelAlwaysZooms: () => boolean;
}

export interface Spot {
  x: number;
  y: number;
}

export interface ZoomLimits {
  atMin: boolean;
  atMax: boolean;
}

export interface MapEngine {
  zoomBy: (factor: number) => void;
  /** Moves the drawing. Returns false when it is already at that edge. */
  panBy: (dx: number, dy: number) => boolean;
  fit: () => void;
  /** Brings a box into view, only if it isn't already comfortably visible. */
  reveal: (box: Box, options: { minSize: number }) => void;
  /** Runs onMove right away, for example after a label was added. */
  refresh: () => void;
  /** Ignores the resting mouse until it moves again. */
  forgetPointer: () => void;
  destroy: () => void;
}

const DRAG_START = 4; // px a pointer may wander before a tap becomes a drag
const DOUBLE_TAP_MS = 320;

const prefersStill = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const clampTo = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function createMapEngine(options: EngineOptions): MapEngine {
  const { frame, world, width, height } = options;
  let size = { width: 0, height: 0 };
  let gutter = 0;
  let view: View = { x: 0, y: 0, k: 1 };
  let target: View | null = null; // where a running animation is heading
  let frameRequest = 0;
  let lastLimits = "";

  // --- Limits ---

  const edge = () => (size.width < 480 ? 8 : 16);

  const fitView = (): View => {
    const k = Math.min(
      Math.max(1, size.width - gutter - edge() * 2) / width,
      Math.max(1, size.height - edge() * 2) / height
    );
    return { k, x: (size.width - gutter - width * k) / 2, y: (size.height - height * k) / 2 };
  };
  const minScale = () => fitView().k;
  const maxScale = () => Math.max(3, minScale() * 4);

  // Keeps the drawing in the frame. Once it is bigger than the frame it may move a little
  // past the edges, so rooms at the border are easy to look at.
  const limitAxis = (position: number, length: number, room: number) => {
    const spare = length + edge() * 2 - room;
    if (spare <= 0) return (room - length) / 2;
    const slack = edge() + Math.min(56, room * 0.08, spare / 2);
    return clampTo(position, room - length - slack, slack);
  };
  const limit = (next: View): View => {
    const k = clampTo(next.k, minScale(), maxScale());
    return {
      k,
      x: limitAxis(next.x, width * k, size.width - gutter),
      y: limitAxis(next.y, height * k, size.height),
    };
  };

  // --- Drawing ---

  let pointer: Spot | null = null;
  let dragging = false;

  const draw = () => {
    world.setAttribute("transform", `translate(${view.x} ${view.y}) scale(${view.k})`);
    const atMin = view.k <= minScale() * 1.001;
    const atMax = view.k >= maxScale() * 0.999;
    // Whole drawing visible: one finger scrolls the page. Zoomed in: one finger moves the map.
    frame.style.touchAction = atMin && !options.wheelAlwaysZooms() ? "pan-y" : "none";
    frame.dataset.movable = String(!atMin);
    const limits = `${atMin}${atMax}`;
    if (limits !== lastLimits) {
      lastLimits = limits;
      options.onLimits({ atMin, atMax });
    }
    options.onMove(view, size, dragging ? null : pointer);
  };

  const requestDraw = () => {
    if (!frameRequest) {
      frameRequest = requestAnimationFrame(() => {
        frameRequest = 0;
        draw();
      });
    }
  };

  const stop = () => {
    cancelAnimationFrame(frameRequest);
    frameRequest = 0;
    target = null;
  };

  const moveTo = (next: View) => {
    if (target) stop();
    view = limit(next);
    requestDraw();
  };

  const glideTo = (next: View, duration = 320) => {
    stop();
    const from = view;
    const to = limit(next);
    if (prefersStill()) {
      view = to;
      requestDraw();
      return;
    }
    target = to;
    let started = 0;
    const tick = (now: number) => {
      started ||= now;
      const t = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const k = from.k * Math.pow(to.k / from.k, eased);
      // Tie the movement to the zoom so the point being zoomed on stays still.
      const share = Math.abs(to.k - from.k) > 1e-6 ? (k - from.k) / (to.k - from.k) : eased;
      view = { k, x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
      if (t < 1) {
        frameRequest = requestAnimationFrame(tick);
      } else {
        view = to;
        target = null;
        frameRequest = 0;
      }
      draw();
    };
    frameRequest = requestAnimationFrame(tick);
  };

  const zoomedAt = (base: View, spot: Spot, factor: number): View => {
    const k = clampTo(base.k * factor, minScale(), maxScale());
    const ratio = k / base.k;
    return { k, x: spot.x - (spot.x - base.x) * ratio, y: spot.y - (spot.y - base.y) * ratio };
  };

  // --- Mouse, pen and touch ---

  const pressed = new Map<number, Spot>();
  let pressedAt: Spot = { x: 0, y: 0 };
  let wasMoved = false;
  let lastTap: (Spot & { time: number }) | null = null;

  const spotOf = (event: { clientX: number; clientY: number }): Spot => {
    const bounds = frame.getBoundingClientRect();
    return { x: event.clientX - bounds.left - frame.clientLeft, y: event.clientY - bounds.top - frame.clientTop };
  };

  const setDragging = (value: boolean) => {
    dragging = value;
    frame.dataset.dragging = String(value);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    frame.setPointerCapture(event.pointerId);
    const spot = spotOf(event);
    pressed.set(event.pointerId, spot);
    if (pressed.size === 1) {
      pressedAt = spot;
      wasMoved = false;
    } else {
      wasMoved = true; // two fingers are never a tap
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    const spot = spotOf(event);
    const before = pressed.get(event.pointerId);
    if (event.pointerType !== "touch") pointer = spot;
    if (before && event.pointerType === "mouse" && event.buttons === 0) {
      onPointerCancel(event); // the release got lost, for example to a right-click menu
      return;
    }
    if (!before) {
      requestDrawIfStill();
      return;
    }

    if (pressed.size === 1) {
      if (!wasMoved && Math.hypot(spot.x - pressedAt.x, spot.y - pressedAt.y) < DRAG_START) return;
      wasMoved = true;
      if (!dragging) setDragging(true);
      pressed.set(event.pointerId, spot);
      moveTo({ ...view, x: view.x + spot.x - before.x, y: view.y + spot.y - before.y });
      return;
    }

    const [a, b] = [...pressed.values()];
    pressed.set(event.pointerId, spot);
    const [c, d] = [...pressed.values()];
    const gap = Math.hypot(a.x - b.x, a.y - b.y);
    const nextGap = Math.hypot(c.x - d.x, c.y - d.y);
    const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const nextMiddle = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
    const zoomed = zoomedAt(view, middle, gap > 0 ? nextGap / gap : 1);
    moveTo({ ...zoomed, x: zoomed.x + nextMiddle.x - middle.x, y: zoomed.y + nextMiddle.y - middle.y });
  };

  // During an animation the next frame is already on its way.
  const requestDrawIfStill = () => {
    if (!target) requestDraw();
  };

  const onPointerUp = (event: PointerEvent) => {
    if (!pressed.delete(event.pointerId) || pressed.size > 0) return;
    if (dragging) setDragging(false);
    if (wasMoved) {
      requestDrawIfStill();
      return;
    }

    const spot = spotOf(event);
    const time = event.timeStamp;
    if (lastTap && time - lastTap.time < DOUBLE_TAP_MS && Math.hypot(spot.x - lastTap.x, spot.y - lastTap.y) < 28) {
      lastTap = null;
      glideTo(zoomedAt(view, spot, 2));
      return;
    }
    lastTap = { ...spot, time };
    options.onTap(spot, view, event.pointerType === "touch");
  };

  const onPointerCancel = (event: PointerEvent) => {
    pressed.delete(event.pointerId);
    wasMoved = true;
    if (dragging && pressed.size === 0) setDragging(false);
  };

  const onPointerLeave = () => {
    pointer = null;
    requestDrawIfStill();
  };

  // Two fingers belong to the map, also while one finger scrolls the page.
  const onTouch = (event: TouchEvent) => {
    if (event.touches.length > 1 && event.cancelable) event.preventDefault();
  };

  // --- Wheel and trackpad ---

  const onWheel = (event: WheelEvent) => {
    if (!event.ctrlKey && !event.metaKey && !options.wheelAlwaysZooms()) {
      if (pointer) options.onPlainScroll();
      return;
    }
    event.preventDefault();
    const pixels = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    // A pinch sends many small steps and a mouse wheel a few big ones.
    moveTo(zoomedAt(view, spotOf(event), Math.exp(-clampTo(pixels, -30, 30) * 0.01)));
  };

  // Safari on a Mac reports trackpad pinches as its own gesture events.
  let gestureScale = 1;
  const onGesture = (event: Event) => {
    event.preventDefault();
    if (pressed.size > 0) return; // on touch screens the pointers already handle this
    const gesture = event as Event & { scale: number; clientX: number; clientY: number };
    if (event.type === "gesturechange") {
      moveTo(zoomedAt(view, spotOf(gesture), gesture.scale / gestureScale));
    }
    gestureScale = gesture.scale;
  };

  // --- Size changes ---

  const measure = () => {
    const next = { width: frame.clientWidth, height: frame.clientHeight };
    if (next.width === 0 || next.height === 0) return;
    if (next.width === size.width && next.height === size.height) return;
    const isFirst = size.width === 0;
    const wasFit = isFirst || (target ?? view).k <= minScale() * 1.001;
    const middle = { x: (size.width / 2 - view.x) / view.k, y: (size.height / 2 - view.y) / view.k };
    stop();
    size = next;
    gutter = options.gutter();
    view = wasFit
      ? fitView()
      : limit({ k: view.k, x: size.width / 2 - middle.x * view.k, y: size.height / 2 - middle.y * view.k });
    draw();
  };
  const resizeObserver = new ResizeObserver(measure);

  const listeners = new AbortController();
  const { signal } = listeners;
  frame.addEventListener("pointerdown", onPointerDown, { signal });
  frame.addEventListener("pointermove", onPointerMove, { signal });
  frame.addEventListener("pointerup", onPointerUp, { signal });
  frame.addEventListener("pointercancel", onPointerCancel, { signal });
  frame.addEventListener("pointerleave", onPointerLeave, { signal });
  frame.addEventListener("touchstart", onTouch, { signal, passive: false });
  frame.addEventListener("touchmove", onTouch, { signal, passive: false });
  frame.addEventListener("wheel", onWheel, { signal, passive: false });
  frame.addEventListener("gesturestart", onGesture, { signal, passive: false });
  frame.addEventListener("gesturechange", onGesture, { signal, passive: false });
  resizeObserver.observe(frame);
  measure();

  return {
    zoomBy(factor) {
      const base = target ?? view;
      glideTo(zoomedAt(base, { x: (size.width - gutter) / 2, y: size.height / 2 }, factor), 220);
    },
    panBy(dx, dy) {
      const base = target ?? view;
      const next = limit({ ...base, x: base.x + dx, y: base.y + dy });
      if (Math.abs(next.x - base.x) < 0.5 && Math.abs(next.y - base.y) < 0.5) return false;
      glideTo(next, 160);
      return true;
    },
    fit() {
      glideTo(fitView());
    },
    reveal(box, { minSize }) {
      const base = target ?? view;
      const usable = size.width - gutter;
      const margin = Math.min(40, usable / 10, size.height / 10);
      const boxWidth = Math.max(1, box.maxX - box.minX);
      const boxHeight = Math.max(1, box.maxY - box.minY);
      const biggestScale = Math.min(
        (usable - margin * 2) / boxWidth,
        (size.height - margin * 2) / boxHeight
      );
      const left = base.x + box.minX * base.k;
      const top = base.y + box.minY * base.k;
      const right = base.x + box.maxX * base.k;
      const bottom = base.y + box.maxY * base.k;
      const isVisible = left >= 0 && top >= 0 && right <= usable && bottom <= size.height;
      const isBigEnough = Math.max(boxWidth, boxHeight) * base.k >= minSize;
      if (isVisible && isBigEnough) return;

      const wanted = isBigEnough ? base.k : (minSize * 2) / Math.max(boxWidth, boxHeight);
      const k = clampTo(Math.min(wanted, biggestScale), minScale(), maxScale());
      glideTo({
        k,
        x: usable / 2 - ((box.minX + box.maxX) / 2) * k,
        y: size.height / 2 - ((box.minY + box.maxY) / 2) * k,
      });
    },
    refresh() {
      if (size.width > 0) draw();
    },
    forgetPointer() {
      pointer = null;
    },
    destroy() {
      stop();
      listeners.abort();
      resizeObserver.disconnect();
    },
  };
}
