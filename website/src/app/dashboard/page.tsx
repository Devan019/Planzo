import { Suspense } from "react";
import { DashboardContent } from "@/components/dashboard/dashboard-content";

export default function DashboardPage() {
  return (
    <main className="flex flex-1 flex-col items-center bg-background px-4 py-10 text-foreground sm:px-8 sm:py-12">
      <Suspense
        fallback={
          <div
            role="status"
            aria-label="Loading dashboard"
            className="h-64 w-full max-w-6xl rounded-2xl border border-border bg-surface-muted"
          />
        }
      >
        <DashboardContent />
      </Suspense>
    </main>
  );
}
