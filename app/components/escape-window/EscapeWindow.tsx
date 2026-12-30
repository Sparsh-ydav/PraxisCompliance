"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { FRAGMENT, HEAD, RIGHT_JAMB, VERTEX } from "./scene";

/** The two measurements that can be dragged, in inches. */
export interface Opening {
  width: number;
  sill: number; // height above the floor
}

export type Side = keyof Opening;

interface EscapeWindowProps {
  opening: Opening;
  limits: Record<Side, [min: number, max: number]>;
  onChange: (side: Side, inches: number) => void;
  /** Read out after the numbers, for example "too narrow". */
  verdict: string;
}

/** Which part of the wall is in the picture: the wall point at its centre, and how many inches tall it is. */
interface View {
  x: number;
  y: number;
  inches: number;
}

const EYE_X = 20;

/** Room above the opening for the page header on phones, in screen pixels. */
const PHONE_HEADER = 88;
/** On phones the sill stops here, so the window never covers the words. */
const PHONE_LOWEST_SILL = 41;

/**
 * Wide screens: the opening is cut off by the top edge, with room on the left for words.
 * Tall screens: it is cut off by the right edge, with the header above it and the words below.
 */
function getView(width: number, height: number): View {
  const aspect = width / height;
  const isTall = aspect < 0.9;
  // On tall screens the opening must also fit between the header and the words when its sill is at its lowest.
  const words = width < 640 ? 357 : 395;
  const tallest = (height - PHONE_HEADER - words) / (HEAD - PHONE_LOWEST_SILL); // pixels per inch
  const inches = isTall ? Math.max(36 / aspect, height / tallest) : Math.max(34, 54 / aspect);
  const top = isTall ? 72 + (PHONE_HEADER * inches) / height : 69;
  return { x: RIGHT_JAMB + (isTall ? -0.6 : 4) - (aspect * inches) / 2, y: top - inches / 2, inches };
}

/**
 * A basement escape window whose left side and sill can be dragged. The picture is only redrawn while something
 * changes. Without WebGL2 a still picture stays in place, and the sliders still work.
 */
export default function EscapeWindow({ opening, limits, onChange, verdict }: EscapeWindowProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moveTo = useRef<(opening: Opening) => void>(() => {});
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [isDrawn, setIsDrawn] = useState(false);
  const first = useRef(opening);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const frame = frameRef.current!;
    const scene = createScene(canvas);

    let shown = first.current;
    let target = shown;
    let request = 0;
    let lastTime = 0;
    let movingScale = 1; // lowered on slow graphics cards, to keep dragging smooth
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");

    const draw = (isMoving: boolean) => {
      const { clientWidth, clientHeight } = frame;
      if (!scene || scene.isLost() || !clientWidth || !clientHeight) return;
      const sharp = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4.2e6 / (clientWidth * clientHeight)));
      const scale = isMoving ? Math.min(sharp, movingScale) : sharp;
      scene.draw(Math.round(clientWidth * scale), Math.round(clientHeight * scale), shown, getView(clientWidth, clientHeight), isMoving ? 1 : 2);
      setIsDrawn(true);
    };

    const step = (time: number) => {
      const elapsed = lastTime ? time - lastTime : 16;
      // Longer gaps come from a tab in the background, not from a slow graphics card.
      if (elapsed > 45 && elapsed < 250) movingScale = Math.max(0.5, movingScale * 0.85);
      lastTime = time;
      const share = 1 - Math.exp(-elapsed / 90);
      shown = {
        width: shown.width + (target.width - shown.width) * share,
        sill: shown.sill + (target.sill - shown.sill) * share,
      };
      if (Math.abs(target.width - shown.width) + Math.abs(target.sill - shown.sill) < 0.01) {
        shown = target;
        request = 0;
        lastTime = 0;
        draw(false);
        return;
      }
      draw(true);
      request = requestAnimationFrame(step);
    };

    moveTo.current = (next) => {
      target = next;
      if (still.matches) {
        shown = next;
        draw(false);
      } else if (!request) {
        request = requestAnimationFrame(step);
      }
    };

    const observer = new ResizeObserver(() => {
      setSize({ width: frame.clientWidth, height: frame.clientHeight });
      draw(false);
    });
    observer.observe(frame);
    const showStill = () => setIsDrawn(false);
    canvas.addEventListener("webglcontextlost", showStill);
    return () => {
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", showStill);
      cancelAnimationFrame(request);
      moveTo.current = () => {};
      scene?.destroy();
    };
  }, []);

  const { width, sill } = opening;
  useEffect(() => {
    moveTo.current({ width, sill });
  }, [width, sill]);

  const view = size && getView(size.width, size.height);
  const pixels = view && size ? size.height / view.inches : 0; // screen pixels per inch of wall
  const toScreenX = (x: number) => (view && size ? size.width / 2 + (x - view.x) * pixels : 0);
  const toScreenY = (y: number) => (view && size ? size.height / 2 - (y - view.y) * pixels : 0);

  const left = toScreenX(RIGHT_JAMB - width);
  const right = toScreenX(RIGHT_JAMB);
  const top = Math.max(0, toScreenY(HEAD) - 8);
  const bottom = toScreenY(sill);
  const isPhone = Boolean(size && size.width / size.height < 0.9);
  const lowest = isPhone ? Math.max(limits.sill[0], PHONE_LOWEST_SILL) : limits.sill[0];

  return (
    <div ref={frameRef} className="escape-window absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-hidden
        className={`absolute inset-0 h-full w-full ${isDrawn ? "" : "invisible"}`}
      />
      {view && (
        <>
          {/* The parts you can grab: most of the opening for its width, and a strip along the sill for its height. */}
          <Handle
            label="Window width"
            value={width}
            limits={limits.width}
            valueText={`${Math.round(width)} inches wide, ${verdict}`}
            inchesMoved={(from, to) => (from.x - to.x) / pixels}
            onChange={(inches) => onChange("width", inches)}
            className="cursor-ew-resize touch-pan-y"
            area={{ left: left - 44, top, width: right - left + 60, height: bottom - top - 40 }}
          />
          <Handle
            label="Sill height"
            value={sill}
            limits={[lowest, limits.sill[1]]}
            valueText={`${Math.round(sill)} inches above the floor, ${verdict}`}
            inchesMoved={(from, to) => (from.y - to.y) / pixels}
            onChange={(inches) => onChange("sill", inches)}
            className="cursor-ns-resize touch-none"
            area={{ left: left - 16, top: bottom - 40, width: right - left + 32, height: 64 }}
          />
        </>
      )}
    </div>
  );
}

interface Point {
  x: number;
  y: number;
}

/** A draggable part of the window, with a real slider for the keyboard and screen readers. */
function Handle({
  label,
  value,
  limits: [min, max],
  valueText,
  inchesMoved,
  onChange,
  className,
  area,
}: {
  label: string;
  value: number;
  limits: [number, number];
  valueText: string;
  inchesMoved: (from: Point, to: Point) => number;
  onChange: (inches: number) => void;
  className: string;
  area: React.CSSProperties;
}) {
  const drag = useRef<(Point & { value: number }) | null>(null);

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    onChange(Math.round(value));
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, y: event.clientY, value };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag.current) return;
    if (event.buttons === 0) return end();
    const next = drag.current.value + inchesMoved(drag.current, { x: event.clientX, y: event.clientY });
    onChange(Math.min(max, Math.max(min, next)));
  };

  return (
    <div>
      <input
        type="range"
        min={min}
        max={max}
        step={1}
        value={Math.round(value)}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-label={label}
        aria-valuetext={valueText}
        className="peer sr-only"
      />
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={end}
        onPointerCancel={end}
        className={`absolute outline-offset-[-6px] outline-daylight peer-focus-visible:outline-2 ${className}`}
        style={area}
      />
    </div>
  );
}

function createScene(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, failIfMajorPerformanceCaveat: true });
  if (!gl) return null;

  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("The window scene didn't compile:", gl.getProgramInfoLog(program));
    return null;
  }
  gl.useProgram(program);

  // One triangle that covers the whole canvas.
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  const at = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = { size: at("r"), width: at("W"), sill: at("SILL"), view: at("view"), quality: at("quality") };

  return {
    draw(width: number, height: number, opening: Opening, view: View, quality: number) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform1f(uniforms.width, opening.width);
      gl.uniform1f(uniforms.sill, opening.sill);
      gl.uniform4f(uniforms.view, view.x, view.y, view.inches, EYE_X);
      gl.uniform1f(uniforms.quality, quality);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    isLost: () => gl.isContextLost(),
    destroy() {
      gl.deleteProgram(program);
    },
  };
}
