import Link from "next/link";

export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-start justify-center px-5 sm:px-10 lg:px-14">
      <h1 className="text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-8xl">There&apos;s only wall here</h1>
      <p className="mt-6 text-lg">This page doesn&apos;t exist.</p>
      <Link
        href="/"
        className="mt-8 flex h-13 items-center bg-daylight px-7 text-base font-semibold text-daylight-ink hover:bg-foreground hover:text-background"
      >
        Back to the window
      </Link>
    </main>
  );
}
