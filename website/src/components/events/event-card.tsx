"use client";

import Link from "next/link";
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
  if (amount === 0) {
    return "Free";
  }

  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: DEFAULT_CURRENCY,
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(2)}`;
  }
}

function formatEventDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

function formatVenueSummary(event: SerializedEvent): string {
  if (event.eventType === "ONLINE") {
    return "Online Event";
  }

  const parts = [event.venueName, event.city, event.country].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  if (parts.length > 0) {
    return parts.join(", ");
  }

  return event.eventType === "HYBRID" ? "Hybrid Venue" : "Venue TBD";
}

export function EventCard({
  event,
  isAdmin,
  onEdit,
  onDelete,
  onStatusChange,
  isStatusUpdating = false,
}: EventCardProps) {
  const badgeVariant = STATUS_BADGE_VARIANTS[event.status] ?? "neutral";
  const isSoldOut = event.availableSpots === 0;

  return (
    <article
      data-testid={`event-card-${event.eventCode}`}
      className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_1px_2px_rgba(41,37,36,0.04)] transition-shadow hover:shadow-[0_4px_12px_rgba(41,37,36,0.06)]"
    >
      <div>
        {event.bannerImage ? (
          <div className="h-40 w-full overflow-hidden border-b border-border bg-surface-muted">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={event.bannerImage}
              alt={`${event.title} banner`}
              className="h-full w-full object-cover"
            />
          </div>
        ) : null}

        <div className="p-6 pb-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-muted">
                {event.eventCode}
              </span>
              <span className="rounded-lg border border-border bg-primary-soft px-2 py-1 font-mono text-[11px] font-medium uppercase tracking-wide text-primary">
                {event.eventType}
              </span>
              {event.category?.name ? (
                <span className="rounded-lg border border-border bg-surface-muted/80 px-2 py-1 text-[11px] font-medium text-foreground">
                  {event.category.name}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-1.5">
              {isAdmin || event.visibility === "PRIVATE" ? (
                <StatusBadge
                  label={event.visibility}
                  variant={event.visibility === "PRIVATE" ? "warning" : "neutral"}
                />
              ) : null}
              <StatusBadge label={event.status} variant={badgeVariant} />
            </div>
          </div>

          <h2 className="mt-4 font-serif text-xl font-medium tracking-tight text-foreground">
            {event.title}
          </h2>
          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-muted">
            {event.description}
          </p>

          <dl className="mt-5 grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-xs">
            <div>
              <dt className="font-mono uppercase tracking-wider text-muted">
                Price
              </dt>
              <dd className="mt-1 text-sm font-semibold text-foreground">
                {formatPrice(event.amount)}
              </dd>
            </div>
            <div>
              <dt className="font-mono uppercase tracking-wider text-muted">
                Availability
              </dt>
              <dd
                className={`mt-1 text-sm font-semibold ${
                  isSoldOut ? "text-danger" : "text-foreground"
                }`}
              >
                {event.availableSpots} / {event.totalSpots} spots
              </dd>
            </div>
            <div className="col-span-2 border-t border-border/80 pt-2.5">
              <dt className="font-mono uppercase tracking-wider text-muted">
                Venue / Mode
              </dt>
              <dd className="mt-1 text-xs font-medium text-foreground">
                {formatVenueSummary(event)}
              </dd>
            </div>
            <div className="col-span-2 border-t border-border/80 pt-2.5">
              <dt className="font-mono uppercase tracking-wider text-muted">
                Schedule
              </dt>
              <dd className="mt-1 text-xs text-foreground">
                <span>{formatEventDate(event.startDate)}</span>
                <span className="mx-1.5 text-muted">to</span>
                <span>{formatEventDate(event.endDate)}</span>
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-4">
        <Link
          href={`/events/${event.id}`}
          className="text-xs font-medium text-primary transition-colors hover:text-primary-hover"
        >
          View Details
        </Link>

        {isAdmin ? (
          <div className="flex flex-wrap items-center gap-2">
            {onStatusChange ? (
              <div className="flex items-center gap-2">
                <label
                  htmlFor={`status-select-${event.eventCode}`}
                  className="sr-only"
                >
                  Status for {event.title}
                </label>
                <select
                  id={`status-select-${event.eventCode}`}
                  aria-label={`Change status for ${event.title}`}
                  value={event.status}
                  disabled={isStatusUpdating}
                  onChange={(e) =>
                    onStatusChange(event, e.target.value as EventStatus)
                  }
                  className="rounded-xl border border-border bg-surface-muted px-2.5 py-1.5 font-mono text-xs font-medium text-foreground outline-none transition-colors focus:border-primary disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {EVENT_STATUSES.map((statusOption) => (
                    <option key={statusOption} value={statusOption}>
                      {statusOption}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <button
              type="button"
              onClick={() => onEdit?.(event)}
              className="rounded-xl border border-border bg-surface px-3.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => onDelete?.(event)}
              className="rounded-xl border border-rose-200 bg-danger-soft px-3.5 py-1.5 text-xs font-medium text-danger transition-colors hover:bg-rose-100"
            >
              Delete
            </button>
          </div>
        ) : null}
      </div>
    </article>
  );
}
