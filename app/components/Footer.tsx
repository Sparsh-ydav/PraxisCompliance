"use client";

import Link from "next/link";

export default function Footer() {
  return (
    <footer className="border-t border-card-border bg-card/80 dark:bg-slate-900/90 text-slate-text dark:text-slate-300 transition-colors duration-200 mt-20">
      {/* Top Grid Section */}
      <div className="max-w-6xl mx-auto px-6 pt-16 pb-12">
        <div className="grid grid-cols-1 md:grid-cols-5 gap-10">
          {/* Col 1 & 2: Brand & Mission */}
          <div className="md:col-span-2 space-y-4">
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 bg-accent rounded-sm inline-block shadow-xs" />
              <span className="text-xl font-extrabold text-municipal-blue dark:text-blue-400 tracking-tight">
                PraxisCompliance
              </span>
            </div>
            <p className="text-sm text-muted dark:text-slate-400 leading-relaxed max-w-sm">
              Student prototype. It checks sample blueprints against sample NBC 2016 clauses and
              hand-written reviewer patterns.
            </p>
          </div>

          {/* Col 3: Platform Tools */}
          <div>
            <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-municipal-blue dark:text-blue-300 mb-4">
              Platform
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  href="/app?tab=applicant"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors"
                >
                  Applicant Pre-Check
                </Link>
              </li>
              <li>
                <Link
                  href="/app?tab=reviewer"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors"
                >
                  Reviewer Queue
                </Link>
              </li>
              <li>
                <Link
                  href="/app"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors"
                >
                  Ripple Effect Simulator
                </Link>
              </li>
              <li>
                <Link
                  href="/login"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors"
                >
                  Demo sign-in
                </Link>
              </li>
            </ul>
          </div>

          {/* Col 4: Building Codes */}
          <div>
            <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-municipal-blue dark:text-blue-300 mb-4">
              Building Code
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li className="text-muted dark:text-slate-400">
                <span className="font-medium text-foreground dark:text-slate-200">NBC 2016</span> sample clauses
              </li>
            </ul>
          </div>

          {/* Col 5: Governance & Legal */}
          <div>
            <h4 className="text-xs font-bold font-mono uppercase tracking-wider text-municipal-blue dark:text-blue-300 mb-4">
              Legal
            </h4>
            <ul className="space-y-2.5 text-sm">
              <li>
                <Link
                  href="/privacy"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors font-medium"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  href="/copyright"
                  className="text-muted dark:text-slate-400 hover:text-signature-ink dark:hover:text-blue-400 transition-colors font-medium"
                >
                  Copyright &amp; Sources
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {/* Prototype Notice */}
        <div className="mt-12 p-4 rounded-xl border border-card-border bg-card/60 dark:bg-slate-950/60 text-xs text-muted dark:text-slate-400 leading-relaxed">
          <span className="font-bold text-foreground dark:text-slate-200">Prototype Notice:</span>{" "}
          The readiness score is a demo figure. PraxisCompliance does not issue permits or approve applications.
        </div>

        {/* Bottom bar */}
        <div className="mt-8 pt-6 border-t border-card-border flex flex-col sm:flex-row justify-between items-center gap-4 text-xs text-muted dark:text-slate-500">
          <p>
            &copy; {new Date().getFullYear()} PraxisCompliance. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <Link href="/privacy" className="hover:underline">
              Privacy
            </Link>
            <Link href="/copyright" className="hover:underline">
              Copyright &amp; Sources
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
