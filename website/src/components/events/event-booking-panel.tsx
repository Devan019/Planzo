"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AttendeeDetailsDialog,
  type DefaultAttendeeInfo,
} from "@/components/events/attendee-details-dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import type { BookEventResponse } from "@/lib/events/client";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import type { SerializedEvent } from "@/lib/events/serialize";
import { validateBookTicketCount } from "@/lib/events/validation";

export interface EventBookingPanelProps {
  event: SerializedEvent;
  isAuthenticated: boolean;
  defaultAttendee?: DefaultAttendeeInfo;
  onBookingSuccess: (updatedAvailableSpots: number) => void;
}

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

export function EventBookingPanel({
  event,
  isAuthenticated,
  defaultAttendee,
  onBookingSuccess,
}: EventBookingPanelProps) {
  const [ticketsInput, setTicketsInput] = useState("1");
  const [pendingBookingCount, setPendingBookingCount] = useState<number | null>(
    null,
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<BookEventResponse | null>(
    null,
  );
  const [nowMs] = useState(() => Date.now());

  const isPastEvent =
    new Date(event.startDate).getTime() <= nowMs ||
    new Date(event.endDate).getTime() <= nowMs;
  const isPublished = event.status === "PUBLISHED";
  const isSoldOut = event.availableSpots <= 0;
  const isBookable = isPublished && !isPastEvent && !isSoldOut;

  const parsedNumber = Number(ticketsInput.trim());
  const validQuantity =
    ticketsInput.trim() !== "" &&
    Number.isInteger(parsedNumber) &&
    parsedNumber >= 1
      ? parsedNumber
      : 0;
  const computedTotal = Math.round(event.amount * validQuantity * 100) / 100;

  function handleOpenAttendeeForm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pendingBookingCount !== null) return;

    setErrorMessage(null);

    if (!isAuthenticated) {
      setErrorMessage("Please sign in to book tickets for this event.");
      return;
    }

    const rawTickets =
      ticketsInput.trim() === "" ? undefined : Number(ticketsInput.trim());
    const validation = validateBookTicketCount(rawTickets);

    if (!validation.success) {
      setErrorMessage(
        validation.errors.tickets ??
          validation.errors.form ??
          "Enter a valid ticket quantity.",
      );
      return;
    }

    if (validation.data.tickets > event.availableSpots) {
      setErrorMessage(
        `Requested tickets (${validation.data.tickets}) exceed available seats (${event.availableSpots}).`,
      );
      return;
    }

    setPendingBookingCount(validation.data.tickets);
  }

  function handleBookingComplete(res: BookEventResponse) {
    setPendingBookingCount(null);
    setConfirmation(res);
    setTicketsInput("1");
    onBookingSuccess(res.event.availableSpots);
  }

  function adjustTickets(delta: number) {
    const current = validQuantity || 1;
    const next = Math.max(
      1,
      Math.min(event.availableSpots || 1, current + delta),
    );
    setTicketsInput(String(next));
    setErrorMessage(null);
  }

  return (
    <section
      aria-label="Book event tickets"
      className="mt-6 rounded-2xl border border-border bg-surface-muted/40 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-serif text-xl font-medium text-foreground">
            Reserve Your Seats
          </h2>
          <p className="mt-1 text-sm text-muted">
            {formatInr(event.amount)} per ticket &middot;{" "}
            <span
              className={
                isSoldOut
                  ? "font-medium text-danger"
                  : "font-medium text-foreground"
              }
            >
              {event.availableSpots} / {event.totalSpots} spots available
            </span>
          </p>
        </div>
        {isSoldOut ? (
          <StatusBadge label="SOLD OUT" variant="error" />
        ) : !isPublished ? (
          <StatusBadge label={event.status} variant="neutral" />
        ) : isPastEvent ? (
          <StatusBadge label="EVENT ENDED" variant="neutral" />
        ) : null}
      </div>

      {!isAuthenticated ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-muted">
            Sign in to your Planzo account to book tickets for this event.
          </p>
          <Link
            href="/login"
            className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Sign in to Book Tickets
          </Link>
        </div>
      ) : !isBookable ? (
        <div className="mt-4 rounded-xl border border-border bg-surface p-4 text-sm text-muted">
          {!isPublished
            ? `This event is currently ${event.status} and is not open for booking.`
            : isPastEvent
              ? "Booking is closed because this event's date and time have already passed."
              : "All spots for this event have been booked."}
        </div>
      ) : (
        <form
          noValidate
          onSubmit={handleOpenAttendeeForm}
          className="mt-4 flex flex-col gap-4"
        >
          {errorMessage ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="book-tickets-count"
                className="text-xs font-medium uppercase tracking-wider text-muted"
              >
                Number of Tickets
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Decrease ticket quantity"
                  disabled={validQuantity <= 1}
                  onClick={() => adjustTickets(-1)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-muted text-sm font-semibold text-foreground transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  -
                </button>
                <input
                  id="book-tickets-count"
                  name="tickets"
                  type="number"
                  min={1}
                  max={event.availableSpots}
                  step={1}
                  value={ticketsInput}
                  onChange={(e) => {
                    setTicketsInput(e.target.value);
                    setErrorMessage(null);
                  }}
                  className="w-24 rounded-xl border border-border bg-surface px-3 py-2 text-center text-sm font-medium text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
                />
                <button
                  type="button"
                  aria-label="Increase ticket quantity"
                  disabled={validQuantity >= event.availableSpots}
                  onClick={() => adjustTickets(1)}
                  className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-muted text-sm font-semibold text-foreground transition-colors hover:bg-surface disabled:cursor-not-allowed disabled:opacity-50"
                >
                  +
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:text-right">
              <span className="font-mono text-xs uppercase tracking-wider text-muted">
                Total Amount
              </span>
              <span
                data-testid="booking-total-amount"
                className="mt-1 text-2xl font-semibold text-foreground"
              >
                {validQuantity > 0 ? formatInr(computedTotal) : "—"}
              </span>
            </div>

            <button
              type="submit"
              className="rounded-xl bg-primary px-6 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              Book Tickets
            </button>
          </div>
        </form>
      )}

      {confirmation ? (
        <div
          role="status"
          data-testid="booking-confirmation"
          className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-serif text-lg font-medium">
                Booking Confirmed
              </h3>
              <p className="mt-0.5 text-xs text-emerald-800">
                Booking ID:{" "}
                <span className="font-mono font-medium">
                  {confirmation.booking.id}
                </span>{" "}
                &middot; {confirmation.booking.totalTickets} ticket(s) &middot;{" "}
                Total:{" "}
                <span className="font-semibold">
                  {formatInr(confirmation.booking.totalAmount)}
                </span>
              </p>
            </div>
            <StatusBadge
              label={confirmation.booking.status}
              variant={
                confirmation.booking.status === "CONFIRMED"
                  ? "success"
                  : "warning"
              }
            />
          </div>

          <div className="mt-4">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider text-emerald-900">
              Generated Tickets
            </p>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {confirmation.tickets.map((ticket) => (
                <li
                  key={ticket.id}
                  className="flex flex-col gap-1 rounded-lg border border-emerald-200 bg-white px-3 py-2 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-foreground">
                      {ticket.ticketCode}
                    </span>
                    <StatusBadge
                      label={ticket.status}
                      variant={
                        ticket.status === "CONFIRMED" ? "success" : "warning"
                      }
                    />
                  </div>
                  {ticket.attendeeName ? (
                    <p className="text-[11px] text-emerald-900/90">
                      <span className="font-medium text-foreground">
                        {ticket.attendeeName}
                      </span>
                      {ticket.attendeeEmail ? ` · ${ticket.attendeeEmail}` : ""}
                      {ticket.attendeeContactNo
                        ? ` · ${ticket.attendeeContactNo}`
                        : ""}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <div className="mt-4 flex justify-end">
            <Link
              href="/bookings"
              className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-medium text-emerald-950 transition-colors hover:bg-emerald-100"
            >
              View My Bookings
            </Link>
          </div>
        </div>
      ) : null}
      {pendingBookingCount !== null ? (
        <AttendeeDetailsDialog
          eventId={event.id}
          eventTitle={event.title}
          ticketCount={pendingBookingCount}
          totalAmountLabel={formatInr(
            Math.round(event.amount * pendingBookingCount * 100) / 100,
          )}
          defaultAttendee={defaultAttendee}
          onBookingComplete={handleBookingComplete}
          onClose={() => setPendingBookingCount(null)}
        />
      ) : null}
    </section>
  );
}
