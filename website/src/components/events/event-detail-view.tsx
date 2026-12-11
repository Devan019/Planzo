"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EventBookingPanel } from "@/components/events/event-booking-panel";
import { StatusBadge, type StatusVariant } from "@/components/ui/status-badge";
import { EventApiError, fetchEventById } from "@/lib/events/client";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import type { SerializedEvent } from "@/lib/events/serialize";

export interface DefaultAttendeeInfo {
  name?: string;
  email?: string;
}

export interface EventDetailViewProps {
  eventId: string;
  isAuthenticated?: boolean;
  defaultAttendee?: DefaultAttendeeInfo;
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
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `₹${amount.toFixed(2)}`;
  }
}

function formatDate(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

export function EventDetailView({
  eventId,
  isAuthenticated = true,
  defaultAttendee,
}: EventDetailViewProps) {
  const [event, setEvent] = useState<SerializedEvent | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCancelled = false;
    async function loadEvent() {
      try {
        const res = await fetchEventById(eventId);
        if (!isCancelled) {
          setEvent(res.event);
          setError(null);
        }
      } catch (err: unknown) {
        if (!isCancelled) {
          setError(
            err instanceof EventApiError
              ? err.message
              : "Unable to load event details.",
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void loadEvent();
    return () => {
      isCancelled = true;
    };
  }, [eventId]);

  if (isLoading) {
    return (
      <div
        role="status"
        aria-label="Loading event details"
        className="h-80 w-full max-w-4xl animate-pulse rounded-2xl border border-border bg-surface-muted/70"
      />
    );
  }

  if (error || !event) {
    return (
      <div className="w-full max-w-4xl rounded-2xl border border-rose-200 bg-danger-soft p-8">
        <h1 className="font-serif text-2xl font-medium text-danger">
          Could not load event
        </h1>
        <p className="mt-2 text-sm text-danger">
          {error ?? "Event not found."}
        </p>
        <Link
          href="/events"
          className="mt-5 inline-flex rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground"
        >
          Back to Events
        </Link>
      </div>
    );
  }

  return (
    <article className="w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_1px_3px_rgba(41,37,36,0.04)]">
      {event.bannerImage ? (
        <div className="h-64 w-full overflow-hidden border-b border-border bg-surface-muted">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={event.bannerImage}
            alt={`${event.title} banner`}
            className="h-full w-full object-cover"
          />
        </div>
      ) : null}

      <div className="p-6 sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium text-muted">
              {event.eventCode}
            </span>
            <span className="rounded-lg border border-border bg-primary-soft px-2.5 py-1 font-mono text-xs font-medium text-primary">
              {event.eventType}
            </span>
            {event.category?.name ? (
              <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-foreground">
                {event.category.name}
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <StatusBadge
              label={event.visibility}
              variant={event.visibility === "PRIVATE" ? "warning" : "neutral"}
            />
            <StatusBadge
              label={event.status}
              variant={STATUS_BADGE_VARIANTS[event.status] ?? "neutral"}
            />
          </div>
        </div>

        <h1 className="mt-5 font-serif text-3xl font-medium tracking-tight text-foreground">
          {event.title}
        </h1>
        <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-muted">
          {event.description}
        </p>

        <dl className="mt-6 grid gap-4 rounded-xl border border-border bg-surface-muted/40 p-5 sm:grid-cols-2">
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-muted">
              Price
            </dt>
            <dd className="mt-1 text-base font-semibold text-foreground">
              {formatPrice(event.amount)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-muted">
              Availability
            </dt>
            <dd className="mt-1 text-base font-semibold text-foreground">
              {event.availableSpots} / {event.totalSpots} spots
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-muted">
              Event Schedule
            </dt>
            <dd className="mt-1 text-sm text-foreground">
              {formatDate(event.startDate)} — {formatDate(event.endDate)}
            </dd>
          </div>
          <div>
            <dt className="font-mono text-xs uppercase tracking-wider text-muted">
              Registration Window
            </dt>
            <dd className="mt-1 text-sm text-foreground">
              {formatDate(event.registrationStartDate)} —{" "}
              {formatDate(event.registrationEndDate)}
            </dd>
          </div>
          {event.venueName ? (
            <div className="sm:col-span-2">
              <dt className="font-mono text-xs uppercase tracking-wider text-muted">
                Venue
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {event.venueName} — {event.venueAddress}, {event.city},{" "}
                {event.state}, {event.country} {event.postalCode}
              </dd>
            </div>
          ) : null}
          {event.onlineMeetingUrl ? (
            <div className="sm:col-span-2">
              <dt className="font-mono text-xs uppercase tracking-wider text-muted">
                Online Meeting URL
              </dt>
              <dd className="mt-1 break-all text-sm text-primary">
                {event.status === "CANCELLED" ? (
                  <span className="text-danger">
                    Meeting link unavailable — this event has been cancelled.
                  </span>
                ) : (
                  <a
                    href={event.onlineMeetingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline hover:text-primary-hover"
                  >
                    {event.onlineMeetingUrl}
                  </a>
                )}
              </dd>
            </div>
          ) : null}
        </dl>

        <EventBookingPanel
          event={event}
          isAuthenticated={isAuthenticated}
          defaultAttendee={defaultAttendee}
          onBookingSuccess={(updatedAvailableSpots) =>
            setEvent((prev) =>
              prev ? { ...prev, availableSpots: updatedAvailableSpots } : prev,
            )
          }
        />

        {event.termsAndConditions || event.cancellationPolicy ? (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {event.termsAndConditions ? (
              <section className="rounded-xl border border-border p-4">
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                  Terms & Conditions
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm text-foreground">
                  {event.termsAndConditions}
                </p>
              </section>
            ) : null}
            {event.cancellationPolicy ? (
              <section className="rounded-xl border border-border p-4">
                <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                  Cancellation Policy
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm text-foreground">
                  {event.cancellationPolicy}
                </p>
              </section>
            ) : null}
          </div>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-5">
          <Link
            href="/events"
            className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
          >
            Back to Events
          </Link>
          <Link
            href="/bookings"
            className="text-sm font-medium text-primary transition-colors hover:text-primary-hover"
          >
            My Bookings
          </Link>
        </div>
      </div>
    </article>
  );
}
