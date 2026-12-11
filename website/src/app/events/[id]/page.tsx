import { Suspense } from "react";
import { redirect } from "next/navigation";
import { EventDetailView } from "@/components/events/event-detail-view";
import { getCurrentUser } from "@/lib/auth/session";

export const instant = false;

interface EventDetailPageProps {
  params: Promise<{ id: string }>;
}

export async function EventDetailPageContent({
  params,
}: EventDetailPageProps) {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  const { id } = await params;
  return (
    <EventDetailView
      eventId={id}
      isAuthenticated={Boolean(user)}
      defaultAttendee={{ name: user.name, email: user.email }}
    />
  );
}

export default function EventDetailPage({ params }: EventDetailPageProps) {
  return (
    <main className="flex flex-1 flex-col items-center bg-background px-4 py-10 text-foreground sm:px-8 sm:py-12">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label="Loading event details"
            className="h-80 w-full max-w-4xl rounded-2xl border border-border bg-surface-muted"
          />
        }
      >
        <EventDetailPageContent params={params} />
      </Suspense>
    </main>
  );
}
