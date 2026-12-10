import Link from "next/link";
import { StatusBadge } from "@/components/ui/status-badge";

const KANBAN_PREVIEW = [
  {
    stage: "Architecture",
    title: "Next.js App Router",
    description:
      "Server-first routing, typed layouts, and clean API route handlers.",
    tag: "Core",
  },
  {
    stage: "Security & Data",
    title: "MongoDB & Mongoose",
    description:
      "Cached database connection pool paired with Auth.js JWT sessions.",
    tag: "Active",
  },
  {
    stage: "Verification",
    title: "Vitest & Testing Library",
    description:
      "Hybrid unit, integration, and end-to-end suites with coverage.",
    tag: "Verified",
  },
] as const;

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center bg-background px-4 py-16 text-foreground sm:px-8">
      <div className="flex w-full max-w-5xl flex-col gap-10">
        <section className="rounded-2xl border border-border bg-surface p-8 shadow-[0_1px_3px_rgba(41,37,36,0.04)] sm:p-12">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <StatusBadge label="Foundation Ready" variant="success" />
            <a
              href="/api/health"
              className="inline-flex items-center rounded-xl border border-border bg-surface-muted px-3.5 py-1.5 font-mono text-xs font-medium text-muted transition-colors hover:text-foreground"
            >
              Check /api/health
            </a>
          </div>

          <h1 className="mt-7 font-serif text-3xl font-medium tracking-tight text-foreground sm:text-5xl">
            Event Management System
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-relaxed text-muted sm:text-lg">
            Planzo brings thoughtful simplicity to organizing events—built with
            strict TypeScript, warm editorial design tokens, Mongoose caching,
            and Auth.js JWT sessions.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/register"
              className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
            >
              Get Started
            </Link>
            <Link
              href="/login"
              className="rounded-xl border border-border bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              Sign In
            </Link>
          </div>
        </section>

        <section
          aria-label="Platform capabilities board"
          className="grid gap-5 md:grid-cols-3"
        >
          {KANBAN_PREVIEW.map((card) => (
            <article
              key={card.title}
              className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(41,37,36,0.03)]"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs uppercase tracking-wider text-muted">
                    {card.stage}
                  </span>
                  <span className="rounded-full border border-primary/20 bg-primary-soft px-2.5 py-0.5 text-xs font-medium text-primary">
                    {card.tag}
                  </span>
                </div>
                <h2 className="mt-4 font-serif text-lg font-medium text-foreground">
                  {card.title}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {card.description}
                </p>
              </div>
            </article>
          ))}
        </section>
      </div>
    </main>
  );
}
