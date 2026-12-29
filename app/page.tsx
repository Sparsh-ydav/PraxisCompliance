"use client";

import { useState } from "react";
import Link from "next/link";
import EscapeWindow from "@/app/components/escape-window/EscapeWindow";
import Footer from "@/app/components/Footer";
import { BLUEPRINT_BLOCKING } from "@/fixtures/blueprints";

// The window on this page is window W2 of sample Blueprint B. Its limits are in sample clause FE-102.
const W2 = BLUEPRINT_BLOCKING.rooms[0].egressOpenings[0];
const NEEDED_WIDTH = 20;
const NARROWEST = 12;
const WIDEST = 28;

const PLACES = [
  {
    href: "/app",
    name: "Map your floor plan",
    text: "Upload a PDF or a photo. AI finds the rooms, doors and windows.",
  },
  {
    href: "/app#check",
    name: "Check a sample plan",
    text: "Three made-up plans, measured against sample NBC 2016 clauses.",
  },
  {
    href: "/app?tab=reviewer",
    name: "Sit in the reviewer’s chair",
    text: "Read the findings, then edit or sign off a drafted letter.",
  },
];

export default function LandingPage() {
  const [width, setWidth] = useState(W2.clearWidthInches);
  const inches = Math.round(width);
  const isWideEnough = inches >= NEEDED_WIDTH;

  return (
    <div className="dark min-h-screen bg-background text-foreground">
      <main>
        <section className="relative h-svh min-h-[43rem] overflow-hidden sm:min-h-[38rem]">
          <EscapeWindow
            width={width}
            min={NARROWEST}
            max={WIDEST}
            onChange={setWidth}
            verdict={isWideEnough ? "wide enough" : "too narrow"}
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
                className="-ml-[0.05em] text-[min(10.5rem,44vw)] font-light leading-[0.78] tracking-[-0.06em] sm:text-[min(24vw,42svh)]"
                style={{ fontStretch: `${62 + ((width - NARROWEST) / (WIDEST - NARROWEST)) * 63}%` }}
              >
                {inches}
                <span className="align-top text-[0.42em] leading-none tracking-normal">″</span>
              </p>
              <p className="mt-6 text-2xl font-medium leading-tight tracking-tight sm:mt-8">
                {isWideEnough ? "Wide enough to climb out." : "Too narrow to climb out."}
              </p>
              <p className="mt-2 max-w-xs text-base leading-normal">
                {isWideEnough
                  ? "But the sill is still too high. See what else fails."
                  : `The sample code needs ${NEEDED_WIDTH} inches. Drag the window wider.`}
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

        <nav aria-label="What you can do" className="px-5 py-24 sm:px-10 sm:py-36 lg:px-14">
          <ul className="space-y-14 sm:space-y-20">
            {PLACES.map((place) => (
              <li key={place.href}>
                <Link href={place.href} className="group block max-w-4xl">
                  <span className="block text-4xl font-light leading-none tracking-[-0.04em] decoration-1 underline-offset-[0.14em] group-hover:underline sm:text-6xl lg:text-7xl">
                    {place.name}
                  </span>
                  <span className="mt-4 block text-lg text-muted">{place.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </main>
      <Footer hasThemes={false} />
    </div>
  );
}
