import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard/dashboard-sidebar";
import { StatusBadge } from "@/components/ui/status-badge";
import { getCurrentUser } from "@/lib/auth/session";

const KANBAN_COLUMNS = [
  {
    title: "Planning",
    count: 2,
    cards: [
      {
        title: "Design Review Meetup",
        category: "Community",
        meta: "Drafting schedule & venue notes",
      },
      {
        title: "Q1 Product Summit",
        category: "Keynote",
        meta: "Confirming speaker lineup",
      },
    ],
  },
  {
    title: "In Progress",
    count: 1,
    cards: [
      {
        title: "Engineering Workshop",
        category: "Workshop",
        meta: "Preparing registration & seating",
      },
    ],
  },
  {
    title: "Ready",
    count: 1,
    cards: [
      {
        title: "Foundation Workspace",
        category: "System",
        meta: "Auth.js JWT session & health checks active",
      },
    ],
  },
] as const;

export async function DashboardContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role.trim().toLowerCase() === "admin") {
    redirect("/events/organize");
  }

  const displayName = user.name || user.email;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6 lg:flex-row lg:items-start lg:gap-8">
      <DashboardSidebar userName={displayName} userRole={user.role} />

      <div className="flex min-w-0 flex-1 flex-col gap-6">
        <section className="rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_3px_rgba(41,37,36,0.04)] sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-xs font-medium uppercase tracking-wider text-muted">
              Role: {user.role}
            </span>
          </div>

          <h1 className="mt-5 font-serif text-3xl font-medium tracking-tight text-foreground">
            Welcome, {displayName}
          </h1>
          
        </section>

        
      </div>
    </div>
  );
}
