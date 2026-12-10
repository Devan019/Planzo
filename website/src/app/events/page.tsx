import { Suspense } from "react";
import { redirect } from "next/navigation";
import { EventsWorkspace } from "@/components/events/events-workspace";
import { getCurrentUser } from "@/lib/auth/session";

export async function EventsPageContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return <EventsWorkspace userRole={user.role} />;
}

export default function EventsPage() {
  return (
    <main className="flex flex-1 flex-col items-center bg-background px-4 py-10 text-foreground sm:px-8 sm:py-12">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label="Loading events workspace"
            className="h-64 w-full max-w-6xl rounded-2xl border border-border bg-surface-muted"
          />
        }
      >
        <EventsPageContent />
      </Suspense>
    </main>
  );
}
