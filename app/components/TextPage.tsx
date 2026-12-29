import Link from "next/link";
import Footer from "@/app/components/Footer";

/** The layout of the privacy and copyright pages: plain, readable text in one column. */
export default function TextPage({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col justify-between">
      <div className="px-5 pt-3 sm:px-10 sm:pt-6 lg:px-14">
        <Link href="/" className="inline-block py-2 text-lg font-semibold tracking-tight">
          PraxisCompliance
        </Link>
        <main className="pt-10 sm:pt-16">
          <h1 className="text-5xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl lg:text-8xl">{title}</h1>
          <p className="mt-6 text-2xl font-medium leading-tight tracking-tight">{intro}</p>
          <div className="mt-16 max-w-2xl space-y-14 text-lg leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_h2]:text-2xl [&_h2]:font-medium [&_h2]:leading-tight [&_h2]:tracking-tight [&_li]:pl-1 [&_section]:space-y-4 [&_strong]:font-semibold [&_ul]:list-disc [&_ul]:space-y-3 [&_ul]:pl-6">
            {children}
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
