"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import ThemeToggle from "@/app/components/ThemeToggle";
import Footer from "@/app/components/Footer";

const HeroOrb = dynamic(() => import("@/app/components/HeroOrb"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <div className="w-28 h-28 rounded-full bg-gradient-to-br from-blue-500/20 to-amber-500/10 animate-pulse" />
    </div>
  ),
});

export default function LandingPage() {
  const router = useRouter();
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    setIsLoggedIn(localStorage.getItem("crossbeam-auth") === "true");
  }, []);

  const handleProtectedNav = (path: string) => {
    if (isLoggedIn) {
      router.push(path);
    } else {
      router.push(`/login?redirect=${encodeURIComponent(path)}`);
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-200 flex flex-col selection:bg-accent/20">
      {/* Prototype Notice */}
      <p className="w-full px-6 py-2 text-center text-sm font-semibold bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-b border-amber-200 dark:border-amber-900">
        Student prototype. Sample data only.
      </p>

      {/* Navigation */}
      <nav className="border-b border-card-border bg-card/90 dark:bg-slate-900/90 sticky top-0 z-30 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 py-4 flex justify-between items-center">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="w-5 h-5 bg-accent rounded-sm inline-block shadow-xs" />
            <span className="text-xl font-extrabold text-municipal-blue dark:text-blue-400 tracking-tight">
              PraxisCompliance
            </span>
          </Link>
          <div className="flex gap-4 items-center">
            <ThemeToggle />

            {isLoggedIn ? (
              <button
                onClick={() => {
                  localStorage.removeItem("crossbeam-auth");
                  localStorage.removeItem("crossbeam-role");
                  localStorage.removeItem("crossbeam-email");
                  setIsLoggedIn(false);
                }}
                className="text-sm font-medium text-muted hover:text-signature-ink dark:hover:text-blue-400 cursor-pointer transition-colors"
              >
                Sign Out
              </button>
            ) : (
              <Link
                href="/login"
                className="text-sm font-medium text-muted hover:text-signature-ink dark:hover:text-blue-400 transition-colors"
              >
                Sign In
              </Link>
            )}
            <Link
              href="/app"
              className="text-sm font-semibold bg-signature-ink hover:bg-blue-700 text-white px-4 py-2 rounded-lg shadow-xs transition-colors"
            >
              Launch Platform
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative max-w-6xl mx-auto px-6 py-16 md:py-20 overflow-hidden">
        <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 gap-10 items-center">
          {/* Left — text content */}
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold bg-beige-100 dark:bg-blue-950/80 text-municipal-blue dark:text-blue-300 border border-card-border dark:border-blue-800 mb-6 font-mono">
              <span className="text-sm">🏛️</span>
              <span>Municipal Plan Review &amp; Pre-Submission Readiness</span>
            </div>
            <h1 className="text-4xl md:text-5xl font-black text-municipal-blue dark:text-slate-100 leading-[1.15] mb-6 max-w-2xl tracking-tight">
              Stop writing the same correction letter twice.
            </h1>
            <p className="text-base md:text-lg text-muted dark:text-slate-400 mb-8 max-w-xl leading-relaxed">
              PraxisCompliance checks sample blueprints against sample NBC 2016 clauses and hand-written
              reviewer patterns. It shows how egress and setback issues could be spotted before a plan is filed.
            </p>

            {/* CTA buttons */}
            <div className="flex flex-wrap gap-4 mb-8">
              <button
                onClick={() => handleProtectedNav("/app?tab=applicant")}
                className="bg-signature-ink text-white px-6 py-3 rounded-lg font-bold hover:bg-blue-700 cursor-pointer shadow-sm transition-all flex items-center gap-2"
              >
                <span>Check a Blueprint</span>
                <span>&rarr;</span>
              </button>
              <button
                onClick={() => handleProtectedNav("/app?tab=reviewer")}
                className="border border-card-border dark:border-slate-700 text-foreground dark:text-slate-200 bg-card dark:bg-slate-900 px-6 py-3 rounded-lg font-bold hover:bg-beige-100 dark:hover:bg-slate-800 cursor-pointer transition-colors shadow-xs"
              >
                Reviewer Dashboard
              </button>
            </div>

            {/* Standards Ticker */}
            <div className="pt-2 text-xs font-mono text-muted dark:text-slate-500 flex flex-wrap items-center gap-x-4 gap-y-1">
              <span className="font-semibold text-foreground dark:text-slate-300">Sample clauses:</span>
              <span>NBC 2016 Parts 2, 3, 4 &amp; 8</span>
            </div>
          </div>

          {/* Right — 3D Orb canvas */}
          <div className="relative w-full h-[440px] md:h-[500px] flex items-center justify-center">
            <div
              className="absolute inset-0 pointer-events-none rounded-full blur-3xl opacity-60 dark:opacity-30"
              style={{
                background:
                  "radial-gradient(circle at 50% 50%, rgba(29, 78, 216, 0.12) 0%, rgba(217, 119, 6, 0.08) 45%, transparent 70%)",
              }}
            />
            <div className="relative w-full h-full">
              <HeroOrb />
            </div>
          </div>
        </div>

        {/* Before / After Comparison */}
        <div className="relative z-10 grid md:grid-cols-2 gap-6 mt-12 mb-16">
          <div className="border border-card-border dark:border-slate-800 rounded-xl p-6 bg-card dark:bg-slate-900 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-rose-600 dark:text-rose-400 font-mono uppercase tracking-wider">
                Without a Pre-Check
              </span>
              <span className="text-xs font-mono text-muted dark:text-slate-500">Example</span>
            </div>
            <div className="space-y-2.5 text-xs text-muted dark:text-slate-300">
              <div className="flex items-start gap-2">
                <span className="font-mono text-slate-400">01</span>
                <span>Applicant files a blueprint with a 16&quot; wide egress window</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-slate-400">02</span>
                <span>Plan examiner measures the window against the 20&quot; minimum</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-slate-400">03</span>
                <span>Reviewer writes a correction letter about the window width</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-slate-400">04</span>
                <span>Applicant shifts the window east and re-submits</span>
              </div>
              <div className="flex items-start gap-2 text-rose-600 dark:text-rose-400 font-semibold pt-1">
                <span>&times;</span>
                <span>The move cuts the side setback below 6 ft, so another correction is needed</span>
              </div>
            </div>
          </div>

          <div className="border border-emerald-500/50 dark:border-emerald-600/60 rounded-xl p-6 bg-card dark:bg-slate-900 shadow-xs">
            <div className="flex items-center justify-between mb-4">
              <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 font-mono uppercase tracking-wider">
                PraxisCompliance Demo
              </span>
              <span className="text-xs font-mono text-emerald-600 dark:text-emerald-400 font-semibold">Sample Blueprint B</span>
            </div>
            <div className="space-y-2.5 text-xs text-slate-text dark:text-slate-300">
              <div className="flex items-start gap-2">
                <span className="font-mono text-emerald-600 font-bold">01</span>
                <span>Applicant picks a sample blueprint to check</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-emerald-600 font-bold">02</span>
                <span>Window W2 is flagged under sample NBC Clause 4.10 (16&quot; vs 20&quot; minimum)</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-emerald-600 font-bold">03</span>
                <span><strong>The Ripple Effect Simulator</strong> tests moving W2 300 mm east</span>
              </div>
              <div className="flex items-start gap-2">
                <span className="font-mono text-emerald-600 font-bold">04</span>
                <span>The egress findings stay open, and a side setback finding is added</span>
              </div>
              <div className="flex items-start gap-2 text-emerald-600 dark:text-emerald-400 font-semibold pt-1">
                <span>&check;</span>
                <span>Applicant sees that moving the window does not fix it, before re-submitting</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Sample Case Studies */}
      <section className="bg-card/60 dark:bg-slate-900/50 border-y border-card-border py-16">
        <div className="max-w-6xl mx-auto px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-4">
            <div>
              <div className="text-xs font-bold font-mono text-signature-ink dark:text-blue-400 uppercase tracking-wider mb-2">
                Sample Cases
              </div>
              <h2 className="text-2xl md:text-3xl font-extrabold text-municipal-blue dark:text-slate-100 tracking-tight">
                Sample Pre-Submission Audits
              </h2>
            </div>
            <p className="text-xs text-muted dark:text-slate-400 max-w-md">
              Made-up example cases. Scores and findings are the saved sample results for each sample blueprint.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Case 1 */}
            <div className="bg-card dark:bg-slate-900 p-6 rounded-xl border border-card-border shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900">
                    BPR-2025-0388
                  </span>
                  <span className="text-xs font-mono font-bold text-rose-600">Score: 20/100</span>
                </div>
                <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-1">
                  Basement Bedroom Conversion
                </h3>
                <p className="text-xs text-muted mb-4">45 Birchwood Lane &bull; R-1 District</p>
                <div className="space-y-2 text-xs border-t border-card-border pt-3">
                  <p className="text-rose-600 dark:text-rose-400 font-semibold">
                    &bull; 3 Blocking: NBC Part 4 Cl 4.10 (Window W2: width 16&quot; &lt; 20&quot;, height 22&quot; &lt; 24&quot;, sill 50&quot; &gt; 44&quot;)
                  </p>
                  <p className="text-rose-600 dark:text-rose-400 font-semibold">
                    &bull; 1 Blocking: NBC Part 4 Table 7 (No interconnected smoke alarm plan)
                  </p>
                  <p className="text-muted dark:text-slate-400">
                    &bull; Sample reviewer pattern: no rounding on egress window width.
                  </p>
                </div>
              </div>
              <div className="mt-6 pt-3 border-t border-card-border text-[11px] font-mono text-muted flex justify-between">
                <span>Action: Remediation required</span>
                <span className="text-signature-ink font-semibold">Sample Blueprint B</span>
              </div>
            </div>

            {/* Case 2 */}
            <div className="bg-card dark:bg-slate-900 p-6 rounded-xl border border-card-border shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                    BPR-2025-0402
                  </span>
                  <span className="text-xs font-mono font-bold text-amber-600">Score: 95/100</span>
                </div>
                <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-1">
                  Side-Yard Kitchen Addition
                </h3>
                <p className="text-xs text-muted mb-4">88 Maple Street &bull; R-1 District</p>
                <div className="space-y-2 text-xs border-t border-card-border pt-3">
                  <p className="text-amber-600 dark:text-amber-400 font-semibold">
                    &bull; Advisory: NBC Part 3 Cl 8.2.3 (Side setback 1.73 m vs 1.8 m min)
                  </p>
                  <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    &bull; Within the 150 mm waiver limit in sample NBC Part 2 Cl 12.5
                  </p>
                  <p className="text-muted dark:text-slate-400">
                    &bull; Sample reviewer pattern: waiver granted with a surveyor plan.
                  </p>
                </div>
              </div>
              <div className="mt-6 pt-3 border-t border-card-border text-[11px] font-mono text-muted flex justify-between">
                <span>Action: Attach surveyor plan</span>
                <span className="text-signature-ink font-semibold">Sample Blueprint C</span>
              </div>
            </div>

            {/* Case 3 */}
            <div className="bg-card dark:bg-slate-900 p-6 rounded-xl border border-card-border shadow-xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                    BPR-2025-0407
                  </span>
                  <span className="text-xs font-mono font-bold text-emerald-600">Score: 100/100</span>
                </div>
                <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-1">
                  Rear Bedroom Addition
                </h3>
                <p className="text-xs text-muted mb-4">302 Cedar Court &bull; R-1 District</p>
                <div className="space-y-2 text-xs border-t border-card-border pt-3">
                  <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    &bull; Egress: Window W1 is 48&quot; wide &times; 54&quot; high (min 20&quot; &times; 24&quot;)
                  </p>
                  <p className="text-emerald-600 dark:text-emerald-400 font-semibold">
                    &bull; Setbacks: side 8 ft (min 6 ft), rear 28 ft (min 25 ft)
                  </p>
                  <p className="text-muted dark:text-slate-400">
                    &bull; The saved sample result has no findings. A live AI check can still find some.
                  </p>
                </div>
              </div>
              <div className="mt-6 pt-3 border-t border-card-border text-[11px] font-mono text-muted flex justify-between">
                <span>Action: None in saved result</span>
                <span className="text-signature-ink font-semibold">Sample Blueprint A</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Dual Audience Section */}
      <section className="max-w-6xl mx-auto px-6 py-20">
        <div className="grid md:grid-cols-2 gap-12 items-center">
          <div>
            <div className="inline-block text-xs font-bold font-mono text-signature-ink dark:text-blue-400 uppercase tracking-wider mb-2">
              For Architects &amp; Permit Expeditors
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-municipal-blue dark:text-slate-100 mb-4">
              Pre-submission checks on sample blueprints.
            </h2>
            <p className="text-sm text-muted dark:text-slate-400 mb-6 leading-relaxed">
              Pick a sample blueprint. PraxisCompliance checks its preset measurements against sample regulation
              clauses and sample reviewer patterns. If the AI is unavailable, it shows a saved sample result.
            </p>
            <ul className="space-y-3 text-xs text-foreground dark:text-slate-300 mb-8">
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Approval Readiness Score (100-point transparent formula)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Sample NBC 2016 clause citations (e.g., Part 4 Cl 4.10)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Ripple Effect simulation that shows when moving a window adds a side setback finding</span>
              </li>
            </ul>
            <button
              onClick={() => handleProtectedNav("/app?tab=applicant")}
              className="bg-signature-ink text-white px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
            >
              Test an Applicant Submission
            </button>
          </div>

          <div>
            <div className="inline-block text-xs font-bold font-mono text-signature-ink dark:text-blue-400 uppercase tracking-wider mb-2">
              For Municipal Plans Examiners
            </div>
            <h2 className="text-2xl md:text-3xl font-bold text-municipal-blue dark:text-slate-100 mb-4">
              Severity-sorted queues &amp; AI drafting co-pilot.
            </h2>
            <p className="text-sm text-muted dark:text-slate-400 mb-6 leading-relaxed">
              The reviewer demo uses a queue of sample applications. PraxisDraft drafts a letter for each one, citing
              sample NBC 2016 clauses for any findings, for the reviewer to edit or sign off.
            </p>
            <ul className="space-y-3 text-xs text-foreground dark:text-slate-300 mb-8">
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Severity-prioritized pending queue (blocking vs advisory items)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Reviewer sign-off controls: approve as-is, edit draft, or reject</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-emerald-600 font-bold">&check;</span>
                <span>Session activity log of checks, simulations and reviewer decisions</span>
              </li>
            </ul>
            <button
              onClick={() => handleProtectedNav("/app?tab=reviewer")}
              className="border border-card-border text-foreground dark:text-slate-200 bg-card dark:bg-slate-900 px-5 py-2.5 rounded-lg text-sm font-semibold hover:bg-beige-100 dark:hover:bg-slate-800 transition-colors shadow-xs cursor-pointer"
            >
              Access Reviewer Console
            </button>
          </div>
        </div>
      </section>

      {/* 4 Core Pillars */}
      <section className="bg-card/40 dark:bg-slate-900/40 border-t border-card-border py-20">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center max-w-2xl mx-auto mb-16">
            <h2 className="text-2xl md:text-3xl font-extrabold text-municipal-blue dark:text-slate-100 tracking-tight mb-3">
              Four Core Capabilities
            </h2>
            <p className="text-xs text-muted dark:text-slate-400">
              What this prototype does with its sample blueprints, sample NBC 2016 clauses and sample correction letters.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="p-6 rounded-xl border border-card-border bg-card dark:bg-slate-900 shadow-xs">
              <div className="w-10 h-10 rounded-lg bg-blue-50 dark:bg-blue-950/80 text-signature-ink flex items-center justify-center font-mono font-bold text-lg mb-4">
                01
              </div>
              <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-2">
                Sample Blueprint Evidence
              </h3>
              <p className="text-xs text-muted dark:text-slate-400 leading-relaxed">
                The sample blueprints come with preset room, window and setback measurements. These are checked against
                sample regulation clauses, and findings can show the measurement behind them.
              </p>
            </div>

            <div className="p-6 rounded-xl border border-card-border bg-card dark:bg-slate-900 shadow-xs">
              <div className="w-10 h-10 rounded-lg bg-amber-50 dark:bg-amber-950/80 text-amber-600 flex items-center justify-center font-mono font-bold text-lg mb-4">
                02
              </div>
              <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-2">
                The Ripple Effect Simulator
              </h3>
              <p className="text-xs text-muted dark:text-slate-400 leading-relaxed">
                A change made to fix one finding can add another. The simulator moves a window on a sample blueprint,
                reruns rule-based egress and setback checks, and shows which findings change.
              </p>
            </div>

            <div className="p-6 rounded-xl border border-card-border bg-card dark:bg-slate-900 shadow-xs">
              <div className="w-10 h-10 rounded-lg bg-purple-50 dark:bg-purple-950/80 text-purple-600 flex items-center justify-center font-mono font-bold text-lg mb-4">
                03
              </div>
              <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-2">
                Jurisdiction Memory
              </h3>
              <p className="text-xs text-muted dark:text-slate-400 leading-relaxed">
                Shows preset reviewer patterns based on sample correction letters. Some are stricter than the sample
                clauses, and some are more lenient.
              </p>
            </div>

            <div className="p-6 rounded-xl border border-card-border bg-card dark:bg-slate-900 shadow-xs">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/80 text-emerald-600 flex items-center justify-center font-mono font-bold text-lg mb-4">
                04
              </div>
              <h3 className="text-base font-bold text-foreground dark:text-slate-100 mb-2">
                Reviewer Decision Support
              </h3>
              <p className="text-xs text-muted dark:text-slate-400 leading-relaxed">
                The reviewer demo drafts letters for sample applications. The reviewer can sign off as-is, edit, or reject,
                with decisions recorded in a session activity log. No real permits are approved or issued.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <Footer />
    </div>
  );
}
