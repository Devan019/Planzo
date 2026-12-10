import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";

const FOUNDATION_MODULES = [
  {
    name: "Next.js App Router",
    description: "Server-first routing, typed layouts, and API route handlers.",
  },
  {
    name: "MongoDB & Mongoose",
    description: "Cached database connection pool with health diagnostics.",
  },
  {
    name: "Vitest & Testing Library",
    description: "Fast unit, API, and UI component test suite with coverage.",
  },
] as const;

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-zinc-50 px-6 py-16 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <section className="w-full max-w-3xl rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <StatusBadge label="Foundation Ready" variant="success" />
          <Link
            href="/api/health"
            className="text-sm font-medium text-zinc-600 underline decoration-zinc-300 underline-offset-4 transition-colors hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
          >
            Check /api/health
          </Link>
        </div>

        <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">
          Event Management System
        </h1>
        <p className="mt-3 text-base leading-relaxed text-zinc-600 dark:text-zinc-400">
          Application foundation initialized with strict TypeScript, Tailwind
          CSS, Mongoose connection caching, and automated testing.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {FOUNDATION_MODULES.map((module) => (
            <article
              key={module.name}
              className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60"
            >
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {module.name}
              </h2>
              <p className="mt-1.5 text-sm leading-5 text-zinc-600 dark:text-zinc-400">
                {module.description}
              </p>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
