"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

type UserRole = "applicant" | "reviewer";

const ROLES: { id: UserRole; label: string }[] = [
  { id: "applicant", label: "I file plans" },
  { id: "reviewer", label: "I review them" },
];

const FIELD =
  "mt-2 h-13 w-full border-b-2 border-beige-muted bg-beige-100/80 px-3 text-lg text-foreground outline-none focus:border-daylight";

function LoginForm() {
  const router = useRouter();
  const redirectTo = useSearchParams().get("redirect");
  const [role, setRole] = useState<UserRole>(redirectTo?.includes("reviewer") ? "reviewer" : "applicant");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    localStorage.setItem("crossbeam-auth", "true");
    localStorage.setItem("crossbeam-role", role);
    localStorage.setItem("crossbeam-email", email);
    router.push(redirectTo || `/app?tab=${role}`);
  };

  return (
    <div className="dark relative flex min-h-screen flex-col justify-between bg-background px-5 pb-8 pt-3 text-foreground sm:px-10 sm:pt-6 lg:px-14">
      <div aria-hidden className="escape-window absolute inset-0 hidden lg:block" />

      <Link href="/" className="relative w-fit py-2 text-lg font-semibold tracking-tight">
        PraxisCompliance
      </Link>

      <main className="relative w-full max-w-md py-12">
        <h1 className="text-6xl font-light leading-[0.95] tracking-[-0.045em] sm:text-7xl">Sign in</h1>
        <p className="mt-5 text-lg">
          This is a demo. Any email and password works, so please don&apos;t use a real password.
        </p>

        <form onSubmit={handleSubmit} className="mt-9">
          <fieldset className="flex gap-2">
            <legend className="sr-only">Your role</legend>
            {ROLES.map((option) => (
              <label key={option.id} className="flex-1 cursor-pointer">
                <input
                  type="radio"
                  name="role"
                  checked={role === option.id}
                  onChange={() => setRole(option.id)}
                  className="peer sr-only"
                />
                <span className="flex h-13 items-center justify-center bg-beige-100/80 text-base font-semibold peer-checked:bg-foreground peer-checked:text-background peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-accent">
                  {option.label}
                </span>
              </label>
            ))}
          </fieldset>

          <label className="mt-7 block text-base font-medium">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="off"
              className={FIELD}
              required
            />
          </label>
          <label className="mt-6 block text-base font-medium">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              className={FIELD}
              required
            />
          </label>

          <p className="mt-9 flex flex-wrap items-center gap-x-7 text-base font-semibold">
            <button
              type="submit"
              className="h-13 cursor-pointer bg-daylight px-7 text-daylight-ink transition-colors hover:bg-foreground"
            >
              Sign in
            </button>
            <Link href="/app" className="py-3 underline-offset-4 hover:underline">
              Skip this and open a plan
            </Link>
          </p>
        </form>
      </main>

      <p className="relative flex flex-wrap gap-x-8 text-base">
        <span className="py-2">Student prototype. Sample data only.</span>
        <Link href="/privacy" className="py-2 hover:underline">
          Privacy
        </Link>
      </p>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="dark min-h-screen bg-background" />}>
      <LoginForm />
    </Suspense>
  );
}
