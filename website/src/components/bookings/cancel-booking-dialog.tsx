"use client";

import { useState } from "react";
import { cancelBooking, EventApiError } from "@/lib/events/client";
import type {
  SerializedBooking,
  SerializedBookingWithDetails,
} from "@/lib/events/serialize";

export interface CancelBookingDialogProps {
  booking: SerializedBookingWithDetails;
  onCancelled: (
    updatedBooking: SerializedBooking,
    restoredSeats: number,
  ) => void;
  onCancel: () => void;
}

export function CancelBookingDialog({
  booking,
  onCancelled,
  onCancel,
}: CancelBookingDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  async function handleConfirmCancel() {
    if (isCancelling) return;
    setError(null);
    setIsCancelling(true);
    try {
      const response = await cancelBooking(booking.id);
      onCancelled(response.booking, response.restoredSeats);
    } catch (err: unknown) {
      if (err instanceof EventApiError) {
        setError(err.message);
      } else {
        setError("Network error while cancelling booking. Please try again.");
      }
    } finally {
      setIsCancelling(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="cancel-booking-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl">
        <h2
          id="cancel-booking-title"
          className="font-serif text-xl font-medium text-foreground"
        >
          Cancel Booking
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Are you sure you want to cancel your booking for{" "}
          <span className="font-medium text-foreground">
            {booking.event?.title ?? "this event"}
          </span>{" "}
          (<span className="font-mono text-xs">{booking.id}</span>)? This will
          cancel {booking.totalTickets} ticket(s) and release the seats back to
          event availability.
        </p>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            {error}
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isCancelling}
            className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            Keep Booking
          </button>
          <button
            type="button"
            onClick={handleConfirmCancel}
            disabled={isCancelling}
            className="rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isCancelling ? "Cancelling..." : "Confirm Cancellation"}
          </button>
        </div>
      </div>
    </div>
  );
}
