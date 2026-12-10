"use client";

import { StatusBadge, type StatusVariant } from "@/components/ui/status-badge";
import { EVENT_STATUSES, type EventStatus } from "@/lib/events/constants";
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

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(amount);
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
      className="flex flex-col justify-between rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_2px_rgba(41,37,36,0.04)] transition-shadow hover:shadow-[0_4px_12px_rgba(41,37,36,0.06)]"
    >
      <div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium tracking-wide text-muted">
            {event.eventCode}
          </span>
          <StatusBadge label={event.status} variant={badgeVariant} />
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

      {isAdmin ? (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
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

          <div className="ml-auto flex items-center gap-2">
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
        </div>
      ) : null}
    </article>
  );
}
