"use client";

import Link from "next/link";
import ThemeToggle from "@/app/components/ThemeToggle";
import Footer from "@/app/components/Footer";

export default function PrivacyPolicyPage() {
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
        {/* Title & Metadata */}
        <div className="mb-10 pb-8 border-b border-card-border">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 mb-4 font-mono">
            <span>🛡️</span>
            <span>Student Prototype</span>
          </div>
          <h1 className="text-3xl md:text-4xl font-extrabold text-municipal-blue dark:text-slate-100 tracking-tight mb-3">
            Privacy
          </h1>
          <p className="text-sm text-muted dark:text-slate-400 font-mono">
            What this app does with the information you give it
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
              PraxisCompliance is a student prototype. Its blueprints, building code clauses, correction letters and
              permit applications are sample data.
            </p>
            <p>
              Please don&apos;t enter real personal data, use a real password or upload a private drawing.
            </p>
            <p>
              This page covers what the app&apos;s own code does. It does not cover Google or the web host.
            </p>
          </section>

          {/* Section 2 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">02.</span>
              <span>Files You Upload</span>
            </h2>
            <ul className="list-disc pl-6 space-y-2">
              <li>The file is sent to the app&apos;s server, which uses only its name, type and size.</li>
              <li>The app does not look at the drawing itself, and it does not save the file.</li>
              <li>The file name can appear in the server&apos;s log.</li>
              <li>
                The file name decides which sample blueprint is checked. The results describe that sample blueprint, not
                your drawing.
              </li>
            </ul>
          </section>

          {/* Section 3 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">03.</span>
              <span>What Is Sent to Google Gemini</span>
            </h2>
            <p>
              The app uses Google Gemini only when its server has a Gemini API key. Without a key, nothing is sent to
              Gemini and the app uses saved sample results. With a key, it sends:
            </p>
            <ul className="list-disc pl-6 space-y-2">
              <li>
                <strong className="text-foreground dark:text-slate-100">When you upload a file:</strong> the file&apos;s name, type
                and size, if the name contains a word the app recognizes, such as &ldquo;basement&rdquo; or
                &ldquo;setback&rdquo;. The file itself is not sent.
              </li>
              <li>
                <strong className="text-foreground dark:text-slate-100">When you run a check:</strong> one sample blueprint,
                sample NBC 2016 clauses and sample reviewer patterns.
              </li>
              <li>
                <strong className="text-foreground dark:text-slate-100">When you open an application in the reviewer queue:</strong>{" "}
                that sample application, including its sample applicant name, address and findings.
              </li>
            </ul>
            <p>The email and password you type on the sign-in page are not sent to Gemini.</p>
          </section>

          {/* Section 4 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">04.</span>
              <span>Demo Sign-In</span>
            </h2>
            <p>
              The sign-in is a demo and does not protect anything. Any email and password works. The password is not
              checked, saved or sent anywhere.
            </p>
            <p>The app saves these items in your browser&apos;s local storage:</p>
            <div className="bg-card border border-card-border p-4 rounded-xl space-y-2">
              <ul className="list-disc pl-5 space-y-1 text-xs text-muted dark:text-slate-400">
                <li><span className="font-mono">crossbeam-auth</span>: that you signed in</li>
                <li><span className="font-mono">crossbeam-role</span>: the role you picked</li>
                <li><span className="font-mono">crossbeam-email</span>: the email you typed</li>
                <li><span className="font-mono">praxis-theme</span>: light or dark mode, if you switch it</li>
              </ul>
            </div>
            <p>
              Signing out removes the first three. Clearing this site&apos;s data in your browser removes all of them.
            </p>
          </section>

          {/* Section 5 */}
          <section className="space-y-3">
            <h2 className="text-xl font-bold text-municipal-blue dark:text-blue-300 flex items-center gap-2">
              <span className="text-base font-mono text-accent">05.</span>
              <span>Session Activity Log</span>
            </h2>
            <p>
              The session activity log lists actions such as checks you run and sample applications you mark as approved
              or rejected. The log, your reviewer decisions and your letter edits are kept only in the memory of the open
              browser tab. They are gone when you reload or close it.
            </p>
          </section>
        </div>
      </main>

      {/* Footer */}
      <Footer />
    </div>
  );
}
