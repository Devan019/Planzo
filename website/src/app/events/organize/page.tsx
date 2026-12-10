import { Suspense } from "react";
import { redirect } from "next/navigation";
import { OrganizeEventsWorkspace } from "@/components/events/organize-events-workspace";
import { getCurrentUser } from "@/lib/auth/session";

export async function OrganizeEventsPageContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  if (user.role.trim().toLowerCase() !== "admin") {
    redirect("/events");
  }

  return <OrganizeEventsWorkspace />;
}

export default function OrganizeEventsPage() {
  return (
    <main className="flex flex-1 flex-col items-center bg-background px-4 py-10 text-foreground sm:px-8 sm:py-12">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label="Loading organizer events workspace"
            className="h-64 w-full max-w-6xl rounded-2xl border border-border bg-surface-muted"
          />
        }
      >
        <OrganizeEventsPageContent />
      </Suspense>
    </main>
  );
}
