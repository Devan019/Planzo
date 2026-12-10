import { redirect } from "next/navigation";
import { StatusBadge } from "@/components/ui/status-badge";
import { getCurrentUser } from "@/lib/auth/session";

export async function DashboardContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <section className="w-full max-w-3xl rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusBadge label="Authenticated Session" variant="success" />
        <span className="text-xs font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Role: {user.role}
        </span>
      </div>

      <h1 className="mt-6 text-3xl font-semibold tracking-tight">
        Welcome, {user.name || user.email}
      </h1>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        Signed in as <span className="font-medium">{user.email}</span>.
      </p>

      <div className="mt-8 rounded-xl border border-zinc-200 bg-zinc-50 p-5 dark:border-zinc-800 dark:bg-zinc-950/60">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Dashboard Overview
        </h2>
        <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
          This protected workspace is ready for upcoming Event Management
          modules.
        </p>
      </div>
    </section>
  );
}
