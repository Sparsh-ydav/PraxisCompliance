"use client";

import Link from "next/link";
import ThemeToggle from "@/app/components/ThemeToggle";
import Footer from "@/app/components/Footer";

export default function CopyrightPage() {
  return (
    <div className="min-h-screen bg-background text-foreground transition-colors duration-200 flex flex-col">
      {/* Top Navigation */}
      <header className="bg-card/90 dark:bg-slate-900/90 border-b border-card-border dark:border-slate-800 sticky top-0 z-30 backdrop-blur-md">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 font-bold text-lg text-municipal-blue dark:text-blue-400 tracking-tight"
          >
            <span className="w-4 h-4 bg-accent rounded-sm inline-block" />
            <span>PraxisCompliance</span>
          </Link>
          <div className="flex items-center gap-4">
            <ThemeToggle />
            <Link
              href="/"
              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-card-border hover:bg-card transition-colors text-muted hover:text-foreground"
            >
              &larr; Back to Home
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl mx-auto px-6 py-14">
        {/* Header */}
        <div className="mb-10 pb-8 border-b border-card-border">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 mb-4 font-mono">
            <span>⚖️</span>
            <span>Student Prototype</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-municipal-blue dark:text-slate-100 tracking-tight mb-3">
            Copyright &amp; Sources
          </h1>
          <p className="text-sm text-muted dark:text-slate-400 font-mono">
            Where the text in this app comes from
          </p>
        </div>

        {/* Sections */}
        <div className="space-y-10 text-sm leading-relaxed text-slate-text dark:text-slate-300">
          {/* Section 1 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">01.</span>
              <span>About This Prototype</span>
            </h2>
            <p>
              PraxisCompliance is a student prototype that uses sample data. Do not use it for real permit decisions.
              Check the official building code and ask your local building authority.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">02.</span>
              <span>Building Code Names</span>
            </h2>
            <p>
              NBC 2016 and other building code names belong to the organizations that publish them. Using a name here
              does not mean that its owner has reviewed or approved this app.
            </p>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">03.</span>
              <span>Building Code Text</span>
            </h2>
            <p>
              The clauses labeled NBC 2016 in this app are synthetic sample text, not a copy of the code. The wording,
              clause numbers and measurements may not match the official version.
            </p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">04.</span>
              <span>Other Sample Content</span>
            </h2>
            <p>
              The blueprints, correction letters, reviewer patterns and permit applications in this app are also sample
              data. They do not describe actual projects or decisions.
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
