"use client";

import { useState } from "react";
import Link from "next/link";
import EscapeWindow, { type Opening, type Side } from "@/app/components/escape-window/EscapeWindow";
import { HEAD } from "@/app/components/escape-window/scene";
import LetterDesk from "@/app/components/landing/LetterDesk";
import LitPlan from "@/app/components/landing/LitPlan";
import SetbackSlide from "@/app/components/landing/SetbackSlide";
import Footer from "@/app/components/Footer";
import { BLUEPRINT_BLOCKING } from "@/fixtures/blueprints";

// The window on this page is window W2 of sample Blueprint B. Its limits are in sample clause FE-102.
const W2 = BLUEPRINT_BLOCKING.rooms[0].egressOpenings[0];
const NEEDED_WIDTH = 20;
const HIGHEST_SILL = 44;
const NEEDED_SQ_FT = 5.7;
const LIMITS: Record<Side, [number, number]> = { width: [12, 28], sill: [36, 54] };

/** What the page says about the window, one problem at a time. */
function judge(width: number, sill: number): { verdict: string; title: string; text: string } {
  const area = (width * (HEAD - sill)) / 144;
  if (width < NEEDED_WIDTH) {
    return {
      verdict: "too narrow",
      title: "Too narrow to climb out.",
      text: `The sample code needs ${NEEDED_WIDTH} inches. Drag the window wider.`,
    };
  }
  if (sill > HIGHEST_SILL) {
    return {
      verdict: "wide enough, but too high",
      title: "Wide enough to climb out.",
      text: `But the sill is ${sill} inches up, and the limit is ${HIGHEST_SILL}. Drag it down.`,
    };
  }
  if (area < NEEDED_SQ_FT) {
    return {
      verdict: "low enough, but too small",
      title: "Low enough to reach.",
      text: `The opening is ${(Math.floor(area * 10) / 10).toFixed(1)} square feet and needs ${NEEDED_SQ_FT}. Open it a little more.`,
    };
  }
  return {
    verdict: "big enough to climb out",
    title: "Now someone can get out.",
    text: "You fixed the window. See what else fails on this plan.",
  };
}

const PLACES = [
  {
    href: "/app",
    name: "Map your floor plan",
    text: "Upload a PDF or a photo. AI finds the rooms, doors and windows. Touch this one to see how it feels.",
    link: "Map your own plan",
    piece: <LitPlan />,
  },
  {
    href: "/app#check",
    name: "Check a sample plan",
    text: "Three made-up plans, measured against sample NBC 2016 clauses. Move this window and watch the rule bite.",
    link: "Check one of the plans",
    piece: <SetbackSlide />,
  },
  {
    href: "/app?tab=reviewer",
    name: "Sit in the reviewer’s chair",
    text: "Read the findings, then edit or sign off a drafted letter. Choose what goes in this one.",
    link: "Open the applications",
    piece: <LetterDesk />,
  },
];

export default function LandingPage() {
  const [opening, setOpening] = useState<Opening>({
    width: W2.clearWidthInches,
    sill: W2.sillHeightFromFloorInches,
  });
  const [side, setSide] = useState<Side>("width"); // the big number shows whichever was moved last
  const { verdict, title, text } = judge(Math.round(opening.width), Math.round(opening.sill));

  // The number widens as the window opens, in either direction.
  const [min, max] = LIMITS[side];
  const share = (opening[side] - min) / (max - min);
  const openness = side === "width" ? share : (1 - share) * 0.5; // leaves room for "off the floor"

  return (
    <div className="dark min-h-screen bg-background text-foreground">
      <main>
        <section className="relative h-svh min-h-[48rem] overflow-hidden sm:min-h-[38rem]">
          <EscapeWindow
            opening={opening}
            limits={LIMITS}
            onChange={(moved, inches) => {
              setSide(moved);
              setOpening((current) => ({ ...current, [moved]: inches }));
            }}
            verdict={verdict}
          />

          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-linear-to-b from-transparent to-background"
          />

          <div className="pointer-events-none relative flex h-full flex-col justify-between px-5 pb-7 pt-5 sm:px-10 sm:pb-10 sm:pt-8 lg:px-14">
            <header>
              <h1 className="text-lg font-semibold tracking-tight">PraxisCompliance</h1>
              <p className="text-base">Student prototype. Sample data only.</p>
            </header>

            <div className="max-w-md">
              <p
                aria-hidden
                className="-ml-[0.05em] text-[min(10.5rem,44vw)] whitespace-nowrap font-light leading-[0.78] tracking-[-0.06em] sm:text-[min(24vw,42svh)]"
                style={{ fontStretch: `${62 + openness * 63}%` }}
              >
                {Math.round(opening[side])}
                <span className="align-top text-[0.42em] leading-none tracking-normal">″</span>
                {side === "sill" && (
                  <span className="ml-2 inline-block text-lg font-normal leading-tight tracking-normal">
                    off the
                    <br />
                    floor
                  </span>
                )}
              </p>
              <p className="mt-6 text-2xl font-medium leading-tight tracking-tight sm:mt-8">
                {title}
              </p>
              <p className="mt-2 min-h-12 max-w-xs text-base leading-normal">
                {text}
              </p>
              <p className="pointer-events-auto mt-6 flex flex-wrap items-center gap-x-5 whitespace-nowrap text-base sm:gap-x-7 font-semibold">
                <Link
                  href="/app"
                  className="flex h-13 items-center bg-daylight px-6 text-daylight-ink sm:px-7 transition-colors hover:bg-foreground"
                >
                  Open a plan
                </Link>
                <Link href="/app?tab=reviewer" className="py-3 underline-offset-4 hover:underline">
                  Review applications
                </Link>
              </p>
            </div>
          </div>
        </section>

        <div className="space-y-32 px-5 py-28 sm:space-y-52 sm:px-10 sm:py-44 lg:px-14">
          {PLACES.map((place) => (
            <section key={place.href} className="grid items-center gap-x-16 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
              <div>
                <h2 className="max-w-lg text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl">
                  {place.name}
                </h2>
                <p className="mt-6 max-w-md text-lg text-muted">{place.text}</p>
                <Link
                  href={place.href}
                  className="mt-4 inline-flex min-h-11 items-center text-lg font-semibold text-accent underline-offset-4 hover:underline"
                >
                  {place.link}
                </Link>
              </div>
              {place.piece}
            </section>
          ))}
        </div>
      </main>
      <Footer hasThemes={false} />
    </div>
  );
}
