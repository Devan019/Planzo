"use client";

import { useState, type FormEvent } from "react";
import {
  bookEvent,
  type BookEventResponse,
  EventApiError,
} from "@/lib/events/client";
import {
  type BookAttendeeInput,
  validateBookEventInput,
} from "@/lib/events/validation";

export interface DefaultAttendeeInfo {
  name?: string;
  email?: string;
}

export interface AttendeeDetailsDialogProps {
  eventId: string;
  eventTitle: string;
  ticketCount: number;
  totalAmountLabel: string;
  defaultAttendee?: DefaultAttendeeInfo;
  onBookingComplete: (response: BookEventResponse) => void;
  onClose: () => void;
}

function createInitialAttendees(
  count: number,
  defaultAttendee?: DefaultAttendeeInfo,
): BookAttendeeInput[] {
  return Array.from({ length: count }, (_, index) => ({
    name: index === 0 ? (defaultAttendee?.name ?? "") : "",
    email: index === 0 ? (defaultAttendee?.email ?? "") : "",
    contactNo: "",
  }));
}

/**
 * Modal form collecting individual attendee details (name, email, contact number)
 * for each ticket before submitting POST /api/events/:id/book.
 */
export function AttendeeDetailsDialog({
  eventId,
  eventTitle,
  ticketCount,
  totalAmountLabel,
  defaultAttendee,
  onBookingComplete,
  onClose,
}: AttendeeDetailsDialogProps) {
  const [attendees, setAttendees] = useState<BookAttendeeInput[]>(() =>
    createInitialAttendees(ticketCount, defaultAttendee),
  );
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function updateAttendeeField(
    index: number,
    field: keyof BookAttendeeInput,
    value: string,
  ) {
    setAttendees((prev) =>
      prev.map((item, idx) =>
        idx === index ? { ...item, [field]: value } : item,
      ),
    );
    setFieldErrors((prev) => {
      const errorKey = `attendees.${index}.${field}`;
      if (!(errorKey in prev)) return prev;
      const next = { ...prev };
      delete next[errorKey];
      return next;
    });
    setFormError(null);
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isSubmitting) return;

    setFormError(null);

    const validation = validateBookEventInput({
      tickets: ticketCount,
      attendees,
    });

    if (!validation.success) {
      setFieldErrors(validation.errors);
      setFormError(
        validation.errors.attendees ??
          validation.errors.tickets ??
          validation.errors.form ??
          "Please fix the attendee details highlighted below.",
      );
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      const response = await bookEvent(
        eventId,
        validation.data.tickets,
        validation.data.attendees,
      );
      onBookingComplete(response);
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setFieldErrors(error.fieldErrors);
        if (error.status === 401) {
          setFormError("Please sign in to book tickets.");
        } else {
          setFormError(error.fieldErrors.tickets ?? error.message);
        }
      } else {
        setFormError("Network error while booking tickets. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendee-details-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-surface shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-border px-6 py-5">
          <div>
            <h2
              id="attendee-details-title"
              className="font-serif text-xl font-medium text-foreground"
            >
              Attendee Details
            </h2>
            <p className="mt-1 text-sm text-muted">
              Enter details for {ticketCount}{" "}
              {ticketCount === 1 ? "ticket" : "tickets"} &middot;{" "}
              <span className="font-medium text-foreground">{eventTitle}</span>{" "}
              &middot; Total:{" "}
              <span className="font-semibold text-foreground">
                {totalAmountLabel}
              </span>
            </p>
          </div>
          <button
            type="button"
            aria-label="Close attendee details form"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-xl border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-muted transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
          >
            Close
          </button>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col"
        >
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
            {formError ? (
              <div
                role="alert"
                className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
              >
                {formError}
              </div>
            ) : null}

            {attendees.map((attendee, index) => {
              const nameError = fieldErrors[`attendees.${index}.name`];
              const emailError = fieldErrors[`attendees.${index}.email`];
              const contactError = fieldErrors[`attendees.${index}.contactNo`];

              return (
                <fieldset
                  key={index}
                  className="rounded-xl border border-border bg-surface-muted/40 p-4"
                >
                  <legend className="px-1 font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                    Ticket {index + 1} &mdash; Attendee {index + 1}
                  </legend>

                  <div className="mt-2 grid gap-3 sm:grid-cols-3">
                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`attendee-${index}-name`}
                        className="text-xs font-medium text-foreground"
                      >
                        Full Name *
                      </label>
                      <input
                        id={`attendee-${index}-name`}
                        name={`attendees[${index}].name`}
                        type="text"
                        required
                        placeholder="John Doe"
                        disabled={isSubmitting}
                        value={attendee.name}
                        onChange={(e) =>
                          updateAttendeeField(index, "name", e.target.value)
                        }
                        aria-invalid={Boolean(nameError)}
                        className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
                      />
                      {nameError ? (
                        <span className="text-xs text-danger">{nameError}</span>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`attendee-${index}-email`}
                        className="text-xs font-medium text-foreground"
                      >
                        Email Address *
                      </label>
                      <input
                        id={`attendee-${index}-email`}
                        name={`attendees[${index}].email`}
                        type="email"
                        required
                        placeholder="john@example.com"
                        disabled={isSubmitting}
                        value={attendee.email}
                        onChange={(e) =>
                          updateAttendeeField(index, "email", e.target.value)
                        }
                        aria-invalid={Boolean(emailError)}
                        className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
                      />
                      {emailError ? (
                        <span className="text-xs text-danger">
                          {emailError}
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-col gap-1">
                      <label
                        htmlFor={`attendee-${index}-contactNo`}
                        className="text-xs font-medium text-foreground"
                      >
                        Contact Number *
                      </label>
                      <input
                        id={`attendee-${index}-contactNo`}
                        name={`attendees[${index}].contactNo`}
                        type="tel"
                        required
                        placeholder="9876543210"
                        disabled={isSubmitting}
                        value={attendee.contactNo}
                        onChange={(e) =>
                          updateAttendeeField(
                            index,
                            "contactNo",
                            e.target.value,
                          )
                        }
                        aria-invalid={Boolean(contactError)}
                        className="rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-primary focus:ring-2 focus:ring-primary/15 disabled:opacity-60"
                      />
                      {contactError ? (
                        <span className="text-xs text-danger">
                          {contactError}
                        </span>
                      ) : null}
                    </div>
                  </div>
                </fieldset>
              );
            })}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-border px-6 py-4">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={onClose}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting ? "Booking..." : "Confirm & Book Tickets"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
