"use client";

// Turns an uploaded drawing into an interactive map:
// prepare the image → have the AI read it → line the result up with the drawn walls → show the map.
// If the rooms don't fit the drawn walls, a second AI model reads it too and the better fit is shown.

import { useEffect, useRef, useState } from "react";
import BlueprintMap from "@/app/components/BlueprintMap";
import { countOf } from "@/app/components/blueprint-map/describe";
import { BlueprintFileError, prepareBlueprint } from "@/lib/blueprint-file";
import type { PreparedBlueprint } from "@/lib/blueprint-file";
import { toMapData } from "@/lib/blueprint-map";
import type { BlueprintMapData, BlueprintMapError, BlueprintMapResponse, BlueprintReading } from "@/lib/blueprint-map";
import { snapToWalls } from "@/lib/snap-to-walls";
import { isBetterFit, isPoorFit, measureFit } from "@/lib/wall-fit";

type Step =
  | { status: "opening" }
  | { status: "reading"; imageUrl: string; isSecondLook?: boolean }
  | { status: "ready"; imageUrl: string; data: BlueprintMapData }
  | { status: "problem"; message: string; canRetry: boolean; imageUrl?: string };

const ERROR_MESSAGES: Record<BlueprintMapError, string> = {
  no_key: "The AI isn't set up on this server, so your drawing can't be read.",
  busy: "The AI has reached its limit or is very busy. Wait a minute, then try again.",
  bad_image: "The server couldn't open this drawing. Try saving it as a PNG or PDF.",
  failed: "The AI couldn't read this drawing. Try again. If it keeps failing, use a sharper image.",
};
const NOT_A_PLAN = "No rooms were found. Upload a floor plan seen from above, with its walls clearly visible.";
const NO_CONNECTION = "Couldn't reach the server. Check your connection, then try again.";
const UNEXPECTED = "Something went wrong while making the map. Try again.";

const SECOND_LOOK_LIMIT_MS = 35_000; // the first map is good enough to show after this
const PAGE_PAUSE_MS = 700; // so clicking quickly through a PDF doesn't send every page to the AI

/** Give this a new `key` for each file, so every drawing starts fresh. */
export default function BlueprintUploadMap({ file }: { file: File }) {
  const [step, setStep] = useState<Step>({ status: "opening" });
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [attempt, setAttempt] = useState(0);

  // Finished pages, so going back to a page doesn't ask the AI again.
  const finishedPages = useRef(new Map<number, Step>());
  // The page on screen, so "Try again" doesn't have to open the file again.
  const openPage = useRef<{ pageNumber: number; prepared: PreparedBlueprint } | null>(null);
  const imageUrls = useRef(new Set<string>());
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const urls = imageUrls.current;
    const pages = finishedPages.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
      pages.clear();
      openPage.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function buildMap() {
      const finished = finishedPages.current.get(pageNumber);
      if (finished) return finished;

      let prepared = openPage.current?.pageNumber === pageNumber ? openPage.current.prepared : null;
      if (!prepared) {
        prepared = await prepareBlueprint(file, { pageNumber, signal });
        if (signal.aborted) {
          URL.revokeObjectURL(prepared.url);
          return null;
        }
        openPage.current = { pageNumber, prepared };
        imageUrls.current.add(prepared.url);
        setPageCount(prepared.pageCount);
      }
      setStep({ status: "reading", imageUrl: prepared.url });
      if (pageNumber > 1) await new Promise((resolve) => setTimeout(resolve, PAGE_PAUSE_MS));
      if (signal.aborted) return null;

      const reply = await readDrawing(prepared.blob, signal);
      if (reply?.status !== "ok") {
        const problem = describeProblem(reply);
        return { status: "problem", ...problem, imageUrl: prepared.url } satisfies Step;
      }

      const firstLook = alignWithWalls(reply.reading, prepared);
      let data = firstLook.map;
      if (isPoorFit(firstLook.fit)) {
        setStep({ status: "reading", imageUrl: prepared.url, isSecondLook: true });
        const limit = AbortSignal.any([signal, AbortSignal.timeout(SECOND_LOOK_LIMIT_MS)]);
        const second = await readDrawing(prepared.blob, limit, true);
        if (signal.aborted) return null;
        if (second?.status === "ok") {
          const secondLook = alignWithWalls(second.reading, prepared);
          if (isBetterFit(secondLook.fit, firstLook.fit)) data = secondLook.map;
        }
      }
      const ready = { status: "ready", imageUrl: prepared.url, data } satisfies Step;
      finishedPages.current.set(pageNumber, ready);
      return ready;
    }

    buildMap()
      .then((next) => {
        if (next && !signal.aborted) setStep(next);
      })
      .catch((err) => {
        if (signal.aborted) return;
        console.error("Blueprint map failed:", err);
        const isFileProblem = err instanceof BlueprintFileError;
        setStep({
          status: "problem",
          message: isFileProblem ? err.message : UNEXPECTED,
          // "unreadable" can be temporary, for example when the PDF reader didn't load.
          canRetry: !isFileProblem || err.code === "unreadable",
        });
      });

    return () => controller.abort();
  }, [file, pageNumber, attempt]);

  const isWorking = step.status === "opening" || step.status === "reading";
  const imageUrl = step.status === "opening" ? undefined : step.imageUrl;

  const goToPage = (page: number) => {
    setStep({ status: "opening" });
    setPageNumber(page);
  };
  const retry = () => {
    setStep(imageUrl ? { status: "reading", imageUrl } : { status: "opening" });
    setAttempt((n) => n + 1);
    wrapperRef.current?.focus({ preventScroll: true }); // the button that had the focus goes away
  };

  const progress = {
    opening: "Opening your drawing…",
    reading:
      step.status === "reading" && step.isSecondLook
        ? "Checking the rooms again…"
        : "Finding rooms, doors and windows…",
    ready:
      step.status === "ready"
        ? `Map ready: ${countOf(step.data.rooms.length, "room")}, ${countOpenings(step.data, "door")}, ${countOpenings(step.data, "window")}.`
        : "",
    problem: "", // the message below is announced instead
  }[step.status];

  return (
    <div ref={wrapperRef} tabIndex={-1} className="mt-6 outline-none">
      <p role="status" className="sr-only">
        {progress}
      </p>

      {pageCount > 1 && (
        <nav aria-label="Pages in this PDF" className="mb-4 flex items-center gap-4 text-base">
          <PageButton label="Previous page" disabled={pageNumber <= 1} onClick={() => goToPage(pageNumber - 1)}>
            ←
          </PageButton>
          <span className="font-mono">
            Page {pageNumber} of {pageCount}
          </span>
          <PageButton label="Next page" disabled={pageNumber >= pageCount} onClick={() => goToPage(pageNumber + 1)}>
            →
          </PageButton>
        </nav>
      )}

      {step.status === "ready" ? (
        <BlueprintMap key={step.imageUrl} imageUrl={step.imageUrl} data={step.data} fileName={file.name} />
      ) : (
        <div className="relative flex min-h-96 items-center justify-center overflow-hidden bg-beige-200 p-4 md:min-h-[38rem]">
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- a local object URL can't be optimised
            <img
              src={imageUrl}
              alt={`Your drawing: ${file.name}`}
              className={`max-h-[34rem] w-auto max-w-full ${isWorking ? "opacity-60" : "opacity-25"}`}
            />
          )}
          <div className={imageUrl ? "absolute inset-0 flex items-center justify-center p-4" : ""}>
            <div className="max-w-md bg-background px-8 py-7">
              {step.status === "problem" ? (
                <>
                  <p role="alert" className="text-lg leading-snug">
                    {step.message}
                  </p>
                  {step.canRetry && (
                    <button
                      type="button"
                      onClick={retry}
                      className="mt-5 h-13 cursor-pointer bg-daylight px-7 text-base font-semibold text-daylight-ink hover:bg-foreground hover:text-background"
                    >
                      Try again
                    </button>
                  )}
                </>
              ) : (
                <div aria-hidden>
                  <p className="text-xl font-medium leading-tight tracking-tight motion-safe:animate-pulse">
                    {progress}
                  </p>
                  {step.status === "reading" && (
                    <p className="mt-2 text-base text-muted">This can take up to a minute.</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const countOpenings = (map: BlueprintMapData, type: "door" | "window") =>
  countOf(map.openings.filter((opening) => opening.type === type).length, type);

/** If an unusual drawing breaks the alignment, the AI's own positions are still a usable map. */
function alignWithWalls(reading: BlueprintReading, { width, height, pixels }: PreparedBlueprint) {
  const unaligned = toMapData(reading, width, height);
  try {
    const map = snapToWalls(unaligned, pixels);
    return { map, fit: measureFit(map, pixels) };
  } catch (err) {
    console.error("Lining up the map with the walls failed:", err);
    return { map: unaligned, fit: { onWall: 0, offWall: 0 } };
  }
}

/** Asks the server to read the drawing. Null means the server couldn't be reached. */
async function readDrawing(
  image: Blob,
  signal: AbortSignal,
  isSecondOpinion = false
): Promise<BlueprintMapResponse | null> {
  const form = new FormData();
  form.append("image", image, "drawing.jpg");
  if (isSecondOpinion) form.append("secondOpinion", "yes");
  const res = await fetch("/api/blueprint-map", { method: "POST", body: form, signal }).catch(() => null);
  if (!res) return null;

  // The host can answer with its own error page, for example after a timeout.
  const isJson = res.headers.get("content-type")?.includes("application/json");
  return isJson ? await res.json() : { status: "error", reason: "failed" };
}

function describeProblem(reply: Exclude<BlueprintMapResponse, { status: "ok" }> | null) {
  if (!reply) return { message: NO_CONNECTION, canRetry: true };
  if (reply.status === "not_a_plan") return { message: NOT_A_PLAN, canRetry: true };
  // Without a key, or with an image the server can't open, trying again gives the same answer.
  const canRetry = reply.reason !== "no_key" && reply.reason !== "bad_image";
  return { message: ERROR_MESSAGES[reply.reason], canRetry };
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="h-11 w-11 cursor-pointer text-xl hover:bg-beige-100 disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}
