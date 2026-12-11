"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { StatusBadge, type StatusVariant } from "@/components/ui/status-badge";
import { EventApiError, fetchMyBookings } from "@/lib/events/client";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import type {
  SerializedBooking,
  SerializedBookingWithDetails,
} from "@/lib/events/serialize";

export interface MyBookingsWorkspaceProps {
  currentUserId: string;
}

const BOOKING_STATUS_VARIANTS: Record<string, StatusVariant> = {
  PENDING: "warning",
  CONFIRMED: "success",
  CANCELLED: "error",
  EXPIRED: "neutral",
};

function formatInr(amount: number): string {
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

function formatDate(value?: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(parsed);
}

function canCancelBooking(
  booking: SerializedBookingWithDetails,
  currentUserId: string,
  nowMs: number,
): { allowed: boolean; reason?: string } {
  if (booking.userId !== currentUserId) {
    return { allowed: false, reason: "Only booking owner can cancel." };
  }
  if (booking.status === "CANCELLED") {
    return { allowed: false, reason: "Booking is already cancelled." };
  }
  if (booking.status === "EXPIRED") {
    return { allowed: false, reason: "Expired bookings cannot be cancelled." };
  }
  if (booking.event?.status === "CANCELLED") {
    return { allowed: false, reason: "Event has been cancelled." };
  }
  if (booking.event?.status === "COMPLETED") {
    return { allowed: false, reason: "Event has already completed." };
  }
  if (booking.event?.startDate) {
    const startMs = new Date(booking.event.startDate).getTime();
    if (!Number.isNaN(startMs) && startMs <= nowMs) {
      return {
        allowed: false,
        reason: "Event has already started.",
      };
    }
  }
  return { allowed: true };
}

export function MyBookingsWorkspace({
  currentUserId,
}: MyBookingsWorkspaceProps) {
  const [bookings, setBookings] = useState<SerializedBookingWithDetails[]>([]);
  const [nowMs] = useState(() => Date.now());
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [cancellingBooking, setCancellingBooking] =
    useState<SerializedBookingWithDetails | null>(null);

  const loadBookings = useCallback(async () => {
    setIsLoading(true);
    setLoadError(null);
    try {
      const res = await fetchMyBookings();
      setBookings(res.bookings);
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setLoadError(error.message);
      } else {
        setLoadError("Unable to load your bookings right now. Please try again.");
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let isCancelled = false;

    async function fetchInitialBookings() {
      try {
        const res = await fetchMyBookings();
        if (isCancelled) return;
        setBookings(res.bookings);
        setLoadError(null);
      } catch (error: unknown) {
        if (isCancelled) return;
        if (error instanceof EventApiError) {
          setLoadError(error.message);
        } else {
          setLoadError(
            "Unable to load your bookings right now. Please try again.",
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchInitialBookings();

    return () => {
      isCancelled = true;
    };
  }, []);

  function handleBookingCancelled(
    updatedBooking: SerializedBooking,
    restoredSeats: number,
  ) {
    setCancellingBooking(null);
    setBookings((prev) =>
      prev.map((item) => {
        if (item.id !== updatedBooking.id) return item;
        return {
          ...item,
          status: updatedBooking.status,
          tickets: item.tickets.map((ticket) => ({
            ...ticket,
            status: "CANCELLED",
          })),
        };
      }),
    );
    setSuccessMessage(
      `Booking ${updatedBooking.id} cancelled successfully (${restoredSeats} seat(s) restored).`,
    );
  }

  return (
    <div className="flex w-full max-w-5xl flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_3px_rgba(41,37,36,0.04)] sm:p-8">
        <div>
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-xs font-medium uppercase tracking-wider text-muted">
            Reservations & Passes
          </span>
          <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight text-foreground">
            My Bookings
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            View your event bookings, unique ticket codes, and manage eligible
            cancellations.
          </p>
        </div>

        <Link
          href="/events"
          className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
        >
          Browse Events
        </Link>
      </section>

      {successMessage ? (
        <div
          role="status"
          className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {successMessage}
        </div>
      ) : null}

      {isLoading ? (
        <div
          role="status"
          aria-label="Loading your bookings"
          className="flex flex-col gap-4"
        >
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-48 animate-pulse rounded-2xl border border-border bg-surface-muted/70 p-6"
            />
          ))}
        </div>
      ) : loadError ? (
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-danger-soft p-6 sm:flex-row sm:items-center"
        >
          <div>
            <h2 className="font-serif text-lg font-medium text-danger">
              Could not load bookings
            </h2>
            <p className="mt-1 text-sm text-danger">{loadError}</p>
          </div>
          <button
            type="button"
            onClick={() => void loadBookings()}
            className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : bookings.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface p-10 text-center shadow-[0_1px_2px_rgba(41,37,36,0.03)]">
          <h2 className="font-serif text-xl font-medium text-foreground">
            No bookings yet
          </h2>
          <p className="mt-2 text-sm text-muted">
            Explore upcoming events and reserve your tickets to see them here.
          </p>
          <Link
            href="/events"
            className="mt-5 inline-flex rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Explore Events
          </Link>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          {bookings.map((booking) => {
            const eligibility = canCancelBooking(
              booking,
              currentUserId,
              nowMs,
            );
            const badgeVariant =
              BOOKING_STATUS_VARIANTS[booking.status] ?? "neutral";

            return (
              <article
                key={booking.id}
                data-testid={`booking-card-${booking.id}`}
                className="overflow-hidden rounded-2xl border border-border bg-surface shadow-[0_1px_2px_rgba(41,37,36,0.04)]"
              >
                <div className="flex flex-col md:flex-row">
                  {booking.event?.bannerImage ? (
                    <div className="h-44 w-full shrink-0 border-b border-border bg-surface-muted md:h-auto md:w-56 md:border-b-0 md:border-r">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={booking.event.bannerImage}
                        alt={`${booking.event.title} banner`}
                        className="h-full w-full object-cover"
                      />
                    </div>
                  ) : null}

                  <div className="flex flex-1 flex-col justify-between p-6">
                    <div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 font-mono text-xs font-medium text-muted">
                          Booking ID: {booking.id}
                        </span>
                        <StatusBadge
                          label={booking.status}
                          variant={badgeVariant}
                        />
                      </div>

                      <h2 className="mt-3 font-serif text-xl font-medium text-foreground">
                        {booking.event ? (
                          <Link
                            href={`/events/${booking.eventId}`}
                            className="hover:text-primary"
                          >
                            {booking.event.title}
                          </Link>
                        ) : (
                          "Event Unavailable"
                        )}
                      </h2>

                      <dl className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5 text-xs sm:grid-cols-4">
                        <div>
                          <dt className="font-mono uppercase tracking-wider text-muted">
                            Tickets
                          </dt>
                          <dd className="mt-1 text-sm font-semibold text-foreground">
                            {booking.totalTickets}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono uppercase tracking-wider text-muted">
                            Total Amount
                          </dt>
                          <dd className="mt-1 text-sm font-semibold text-foreground">
                            {formatInr(booking.totalAmount)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono uppercase tracking-wider text-muted">
                            Booked On
                          </dt>
                          <dd className="mt-1 text-xs text-foreground">
                            {formatDate(booking.createdAt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-mono uppercase tracking-wider text-muted">
                            Event Starts
                          </dt>
                          <dd className="mt-1 text-xs text-foreground">
                            {formatDate(booking.event?.startDate)}
                          </dd>
                        </div>
                      </dl>

                      {booking.tickets.length > 0 ? (
                        <div className="mt-4">
                          <h3 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                            Tickets ({booking.tickets.length})
                          </h3>
                          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                            {booking.tickets.map((ticket) => (
                              <li
                                key={ticket.id}
                                className="flex flex-col gap-1 rounded-xl border border-border bg-surface-muted/30 px-3 py-2 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono font-semibold text-foreground">
                                    {ticket.ticketCode}
                                  </span>
                                  <StatusBadge
                                    label={ticket.status}
                                    variant={
                                      BOOKING_STATUS_VARIANTS[ticket.status] ??
                                      "neutral"
                                    }
                                  />
                                </div>
                                {ticket.attendeeName ? (
                                  <p className="text-[11px] text-muted">
                                    <span className="font-medium text-foreground">
                                      {ticket.attendeeName}
                                    </span>
                                    {ticket.attendeeEmail
                                      ? ` · ${ticket.attendeeEmail}`
                                      : ""}
                                    {ticket.attendeeContactNo
                                      ? ` · ${ticket.attendeeContactNo}`
                                      : ""}
                                  </p>
                                ) : null}
                              </li>
                            ))}
                          </ul>
                        </div>
                      ) : null}
                    </div>

                    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                      {booking.event ? (
                        <Link
                          href={`/events/${booking.eventId}`}
                          className="text-xs font-medium text-primary transition-colors hover:text-primary-hover"
                        >
                          View Event Details
                        </Link>
                      ) : (
                        <span />
                      )}

                      {eligibility.allowed ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSuccessMessage(null);
                            setCancellingBooking(booking);
                          }}
                          className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-2 text-xs font-medium text-danger transition-colors hover:bg-rose-100"
                        >
                          Cancel Booking
                        </button>
                      ) : (
                        <span className="text-xs text-muted">
                          {eligibility.reason}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {cancellingBooking ? (
        <CancelBookingDialog
          booking={cancellingBooking}
          onCancelled={handleBookingCancelled}
          onCancel={() => setCancellingBooking(null)}
        />
      ) : null}
    </div>
  );
}
