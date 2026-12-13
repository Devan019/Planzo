
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { StatusBadge, type StatusVariant } from "@/components/ui/status-badge";
import {
  DEFAULT_CURRENCY,
  EVENT_STATUSES,
  type EventStatus,
} from "@/lib/events/constants";
import type { SerializedEvent } from "@/lib/events/serialize";

export interface EventCardProps {
  event: SerializedEvent;
  isAdmin: boolean;
  onEdit?: (event: SerializedEvent) => void;
  onDelete?: (event: SerializedEvent) => void;
  onStatusChange?: (event: SerializedEvent, nextStatus: EventStatus) => void;
  isStatusUpdating?: boolean;
}

const STATUS_BADGE_VARIANTS: Record<string, StatusVariant> = {
  PUBLISHED: "success",
  DRAFT: "neutral",
  CANCELLED: "error",
  COMPLETED: "info",
};

function formatPrice(amount: number): string {
  if (amount === 0) return "Free";

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: DEFAULT_CURRENCY,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(2)}`;
  }
}

export function EventCard({
  event,
  isAdmin,
  onEdit,
  onDelete,
  onStatusChange,
  isStatusUpdating = false,
}: EventCardProps) {
  const router = useRouter();

  const isSoldOut = event.availableSpots === 0;
  const badgeVariant = STATUS_BADGE_VARIANTS[event.status] ?? "neutral";

  function navigateToEvent() {
    router.push(`/events/${event.id}`);
  }

  return (
    <article
      data-testid={`event-card-${event.eventCode}`}
      role="link"
      tabIndex={0}
      aria-label={`View ${event.title}`}
      onClick={navigateToEvent}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;

        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          navigateToEvent();
        }
      }}
      className="group flex cursor-pointer flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-sm transition-all duration-200 hover:-translate-y-1 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      {/* Banner */}
      <div className="relative h-36 w-full overflow-hidden bg-surface-muted">
        {event.bannerImage ? (
          <img
            src={event.bannerImage}
            alt={`${event.title} banner`}
            loading="lazy"
            className="scale-110 h-full w-full object-cover transition-transform duration-300 group-hover:scale-115"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-gradient-to-br from-surface-muted to-surface">
            <span className="font-serif text-3xl font-semibold text-muted/40">
              {event.title.charAt(0).toUpperCase()}
            </span>
          </div>
        )}

        {isAdmin && (
          <div className="absolute right-3 top-3">
            <StatusBadge label={event.status} variant={badgeVariant} />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        {/* Event metadata */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-lg bg-primary-soft px-2.5 py-1 text-xs font-medium text-primary">
            {event.eventType}
          </span>

          {event.category?.name && (
            <span className="rounded-lg bg-surface-muted px-2.5 py-1 text-xs font-medium text-foreground">
              {event.category.name}
            </span>
          )}

          <span className="ml-auto text-sm font-semibold text-foreground">
            {formatPrice(event.amount)}
          </span>
        </div>

        {/* Title and description */}
        <div className="mt-4">
          <h2 className="line-clamp-1 font-serif text-xl font-semibold tracking-tight text-foreground transition-colors group-hover:text-primary">
            {event.title}
          </h2>

          <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">
            {event.description}
          </p>
        </div>

        {/* Availability and actions */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-border pt-4 mt-5">
          <div>
            <p className="text-xs text-muted">Availability</p>
            <p
              className={`mt-0.5 text-sm font-semibold ${
                isSoldOut ? "text-danger" : "text-foreground"
              }`}
            >
              {isSoldOut
                ? "Sold Out"
                : `${event.availableSpots} / ${event.totalSpots} spots`}
            </p>
          </div>

          <Link
            href={`/events/${event.id}`}
            onClick={(e) => e.stopPropagation()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            View More
            <svg
              className="h-4 w-4"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
            >
              <path d="M5 12h14m-7-7 7 7-7 7" />
            </svg>
          </Link>
        </div>

        {/* Admin actions */}
        {isAdmin && (
          <div
            className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3"
            onClick={(e) => e.stopPropagation()}
          >
            {onStatusChange && (
              <select
                aria-label={`Change status for ${event.title}`}
                value={event.status}
                disabled={isStatusUpdating}
                onChange={(e) =>
                  onStatusChange(event, e.target.value as EventStatus)
                }
                className="min-w-0 rounded-lg border border-border bg-surface px-2 py-1.5 text-xs text-foreground outline-none focus:border-primary disabled:opacity-60"
              >
                {EVENT_STATUSES.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => onEdit?.(event)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-surface-muted"
              >
                Edit
              </button>

              <button
                type="button"
                onClick={() => onDelete?.(event)}
                className="rounded-lg border border-rose-200 bg-danger-soft px-3 py-1.5 text-xs font-medium text-danger hover:bg-rose-100"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
