import Link from "next/link";
import ThemeToggle from "@/app/components/ThemeToggle";

/** `hasThemes` is off on the landing page, which is always a dark room. */
export default function Footer({ hasThemes = true }: { hasThemes?: boolean }) {
  return (
    <footer className="px-5 pb-10 pt-16 text-base text-muted sm:px-10 lg:px-14">
      <p className="max-w-xl">
        PraxisCompliance is a student prototype. It does not issue permits or approve applications, and its readiness
        score is a demo figure.
      </p>
      <p className="mt-6 flex flex-wrap gap-x-8 gap-y-1">
        <Link href="/privacy" className="py-2 hover:text-foreground hover:underline">
          Privacy
        </Link>
        <Link href="/copyright" className="py-2 hover:text-foreground hover:underline">
          Copyright &amp; sources
        </Link>
        {hasThemes && <ThemeToggle />}
      </p>
    </footer>
  );
}
