"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import { FRAGMENT, HEAD, RIGHT_JAMB, SILL, VERTEX } from "./scene";

interface EscapeWindowProps {
  /** Clear width in inches. */
  width: number;
  min: number;
  max: number;
  onChange: (width: number) => void;
  /** Read out after the number, for example "too narrow". */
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
const PHONE_HEADER = 104;

/**
 * Wide screens: the opening is cut off by the top edge, with room on the left for words.
 * Tall screens: it is cut off by the right edge, with the header above it and the words below.
 */
function getView(width: number, height: number): View {
  const aspect = width / height;
  const isTall = aspect < 0.9;
  const inches = isTall ? 31 / aspect : Math.max(34, 54 / aspect);
  const top = isTall ? 72 + (PHONE_HEADER * inches) / height : 69;
  return { x: RIGHT_JAMB + (isTall ? -0.6 : 4) - (aspect * inches) / 2, y: top - inches / 2, inches };
}

/**
 * A basement escape window whose left side can be dragged. The picture is only redrawn while something changes.
 * Without WebGL2 a still picture stays in place, and the slider still works.
 */
export default function EscapeWindow({ width, min, max, onChange, verdict }: EscapeWindowProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const moveTo = useRef<(width: number) => void>(() => {});
  const drag = useRef<{ x: number; width: number } | null>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [isDrawn, setIsDrawn] = useState(false);
  const firstWidth = useRef(width);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const frame = frameRef.current!;
    const scene = createScene(canvas);

    let shown = firstWidth.current;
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
      shown += (target - shown) * (1 - Math.exp(-elapsed / 90));
      if (Math.abs(target - shown) < 0.01) {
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

  useEffect(() => {
    moveTo.current(width);
  }, [width]);

  const view = size && getView(size.width, size.height);
  const pixels = view && size ? size.height / view.inches : 0; // screen pixels per inch of wall
  const toScreenX = (x: number) => (view && size ? size.width / 2 + (x - view.x) * pixels : 0);
  const jamb = toScreenX(RIGHT_JAMB - width);
  const toScreenY = (y: number) => (view && size ? size.height / 2 - (y - view.y) * pixels : 0);
  const sill = toScreenY(SILL);
  const head = toScreenY(HEAD);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.clientX, width };
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current || !pixels) return;
    if (event.buttons === 0) return endDrag();
    const next = drag.current.width + (drag.current.x - event.clientX) / pixels;
    onChange(Math.min(max, Math.max(min, next)));
  };
  const endDrag = () => {
    if (!drag.current) return;
    drag.current = null;
    onChange(Math.round(width));
  };

  return (
    <div ref={frameRef} className="escape-window absolute inset-0 overflow-hidden">
      <canvas
        ref={canvasRef}
        aria-hidden
        className={`absolute inset-0 h-full w-full ${isDrawn ? "" : "invisible"}`}
      />
      {view && (
        <>
          <input
            type="range"
            min={min}
            max={max}
            step={1}
            value={Math.round(width)}
            onChange={(event) => onChange(Number(event.target.value))}
            aria-label="Window width"
            aria-valuetext={`${Math.round(width)} inches, ${verdict}`}
            className="peer sr-only"
          />
          {/* The part you can grab: the whole opening and a little of the wall beside it. */}
          <div
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
            className="absolute cursor-ew-resize touch-pan-y outline-offset-[-6px] outline-daylight peer-focus-visible:outline-2"
            style={{ left: jamb - 44, top: Math.max(0, head - 8), width: toScreenX(RIGHT_JAMB) - jamb + 60, height: sill - Math.max(0, head - 8) + 12 }}
          />
        </>
      )}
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
  const uniforms = { size: at("r"), opening: at("W"), view: at("view"), quality: at("quality") };

  return {
    draw(width: number, height: number, opening: number, view: View, quality: number) {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
      gl.uniform2f(uniforms.size, width, height);
      gl.uniform1f(uniforms.opening, opening);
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
