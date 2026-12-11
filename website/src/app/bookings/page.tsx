import { Suspense } from "react";
import { redirect } from "next/navigation";
import { MyBookingsWorkspace } from "@/components/bookings/my-bookings-workspace";
import { getCurrentUser } from "@/lib/auth/session";

export async function MyBookingsPageContent() {
  const user = await getCurrentUser();
  if (!user) {
    redirect("/login");
  }

  return <MyBookingsWorkspace currentUserId={user.id} />;
}

export default function MyBookingsPage() {
  return (
    <main className="flex flex-1 flex-col items-center bg-background px-4 py-10 text-foreground sm:px-8 sm:py-12">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label="Loading my bookings workspace"
            className="h-64 w-full max-w-5xl rounded-2xl border border-border bg-surface-muted"
          />
        }
      >
        <MyBookingsPageContent />
      </Suspense>
    </main>
  );
}
