"use client";

import type { PaginationMeta } from "@/lib/events/validation";

export interface EventPaginationProps {
  pagination: PaginationMeta;
  onPageChange: (nextPage: number) => void;
}

export function EventPagination({
  pagination,
  onPageChange,
}: EventPaginationProps) {
  return (
    <nav
      aria-label="Events pagination"
      className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-3.5"
    >
      <p className="text-sm text-muted">
        Page{" "}
        <span className="font-medium text-foreground">{pagination.page}</span>{" "}
        of{" "}
        <span className="font-medium text-foreground">
          {pagination.totalPages}
        </span>{" "}
        ({pagination.total} {pagination.total === 1 ? "event" : "events"})
      </p>

      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={!pagination.hasPrevPage}
          onClick={() => onPageChange(pagination.page - 1)}
          className="rounded-xl border border-border bg-surface px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          Previous
        </button>
        <button
          type="button"
          disabled={!pagination.hasNextPage}
          onClick={() => onPageChange(pagination.page + 1)}
          className="rounded-xl border border-border bg-surface px-4 py-1.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
        >
          Next
        </button>
      </div>
    </nav>
  );
}
