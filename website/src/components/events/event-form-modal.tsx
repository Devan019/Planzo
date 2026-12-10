"use client";

import { useState, type FormEvent } from "react";
import {
  createEvent,
  EventApiError,
  updateEvent,
} from "@/lib/events/client";
import { EVENT_STATUSES, type EventStatus } from "@/lib/events/constants";
import type { SerializedEvent } from "@/lib/events/serialize";
import {
  validateCreateEventInput,
  validateUpdateEventInput,
} from "@/lib/events/validation";

export interface EventFormModalProps {
  mode: "create" | "edit";
  initialEvent?: SerializedEvent | null;
  onSuccess: (event: SerializedEvent, mode: "create" | "edit") => void;
  onCancel: () => void;
}

const INPUT_CLASS =
  "rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors placeholder:text-muted focus:border-primary focus:ring-2 focus:ring-primary/15";

function toDatetimeLocalValue(isoOrDate?: string): string {
  if (!isoOrDate) return "";
  const parsed = new Date(isoOrDate);
  if (Number.isNaN(parsed.getTime())) return "";

  const pad = (n: number) => String(n).padStart(2, "0");
  const year = parsed.getFullYear();
  const month = pad(parsed.getMonth() + 1);
  const day = pad(parsed.getDate());
  const hours = pad(parsed.getHours());
  const minutes = pad(parsed.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function EventFormModal({
  mode,
  initialEvent,
  onSuccess,
  onCancel,
}: EventFormModalProps) {
  const isEdit = mode === "edit" && Boolean(initialEvent);

  const [title, setTitle] = useState(initialEvent?.title ?? "");
  const [description, setDescription] = useState(
    initialEvent?.description ?? "",
  );
  const [eventCode, setEventCode] = useState(initialEvent?.eventCode ?? "");
  const [totalSpots, setTotalSpots] = useState(
    initialEvent ? String(initialEvent.totalSpots) : "",
  );
  const [availableSpots, setAvailableSpots] = useState(
    initialEvent ? String(initialEvent.availableSpots) : "",
  );
  const [amount, setAmount] = useState(
    initialEvent ? String(initialEvent.amount) : "0",
  );
  const [status, setStatus] = useState<EventStatus>(
    (initialEvent?.status as EventStatus) ?? "DRAFT",
  );
  const [startDate, setStartDate] = useState(
    toDatetimeLocalValue(initialEvent?.startDate),
  );
  const [endDate, setEndDate] = useState(
    toDatetimeLocalValue(initialEvent?.endDate),
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsedTotalSpots =
      totalSpots.trim() === "" ? undefined : Number(totalSpots.trim());
    const parsedAvailableSpots =
      availableSpots.trim() === "" ? undefined : Number(availableSpots.trim());
    const parsedAmount =
      amount.trim() === "" ? undefined : Number(amount.trim());
    const parsedStartDate = startDate
      ? new Date(startDate).toISOString()
      : undefined;
    const parsedEndDate = endDate ? new Date(endDate).toISOString() : undefined;

    if (!isEdit) {
      const validation = validateCreateEventInput({
        organizerId: "session-organizer",
        title,
        description,
        totalSpots: parsedTotalSpots,
        amount: parsedAmount,
        eventCode: "AUTO-GENERATED",
        startDate: parsedStartDate,
        endDate: parsedEndDate,
      });

      if (!validation.success) {
        setFieldErrors(validation.errors);
        setFormError(
          Object.values(validation.errors)[0] ??
            "Please fix the highlighted errors.",
        );
        return;
      }

      setIsSubmitting(true);
      try {
        const result = await createEvent({
          title: validation.data.title,
          description: validation.data.description,
          totalSpots: validation.data.totalSpots,
          amount: validation.data.amount,
          startDate: validation.data.startDate.toISOString(),
          endDate: validation.data.endDate.toISOString(),
        });
        onSuccess(result.event, "create");
      } catch (error: unknown) {
        if (error instanceof EventApiError) {
          setFormError(error.message);
          setFieldErrors(error.fieldErrors);
        } else {
          setFormError("Network error while creating event. Please try again.");
        }
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    if (!initialEvent) return;

    const validation = validateUpdateEventInput({
      title,
      description,
      totalSpots: parsedTotalSpots,
      availableSpots: parsedAvailableSpots,
      amount: parsedAmount,
      eventCode,
      status,
      startDate: parsedStartDate,
      endDate: parsedEndDate,
    });

    if (!validation.success) {
      setFieldErrors(validation.errors);
      setFormError(
        Object.values(validation.errors)[0] ??
          "Please fix the highlighted errors.",
      );
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await updateEvent(initialEvent.id, {
        title: validation.data.title,
        description: validation.data.description,
        totalSpots: validation.data.totalSpots,
        availableSpots: validation.data.availableSpots,
        amount: validation.data.amount,
        eventCode: validation.data.eventCode,
        status: validation.data.status,
        ...(validation.data.startDate
          ? { startDate: validation.data.startDate.toISOString() }
          : {}),
        ...(validation.data.endDate
          ? { endDate: validation.data.endDate.toISOString() }
          : {}),
      });
      onSuccess(result.event, "edit");
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setFormError(error.message);
        setFieldErrors(error.fieldErrors);
      } else {
        setFormError("Network error while updating event. Please try again.");
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="event-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-surface p-6 shadow-xl sm:p-8">
        <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
          <div>
            <h2
              id="event-modal-title"
              className="font-serif text-2xl font-medium tracking-tight text-foreground"
            >
              {isEdit ? "Edit Event" : "Create Event"}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {isEdit
                ? "Update event details, capacity, pricing, or publication status."
                : "New events are created in DRAFT status with an auto-generated event code."}
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close modal"
            className="rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-medium text-muted transition-colors hover:bg-surface-muted hover:text-foreground"
          >
            Close
          </button>
        </div>

        <form
          noValidate
          onSubmit={handleSubmit}
          className="mt-6 flex flex-col gap-4"
        >
          {formError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {formError}
            </div>
          ) : null}

          <div className={isEdit ? "grid gap-4 sm:grid-cols-2" : "flex flex-col gap-1.5"}>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-title"
                className="text-sm font-medium text-foreground"
              >
                Title
              </label>
              <input
                id="event-title"
                name="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.title ? (
                <p className="text-xs text-danger">{fieldErrors.title}</p>
              ) : null}
            </div>

            {isEdit ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="event-code"
                  className="text-sm font-medium text-foreground"
                >
                  Event Code
                </label>
                <input
                  id="event-code"
                  name="eventCode"
                  type="text"
                  placeholder="EVT-2026-A8K92F"
                  value={eventCode}
                  onChange={(e) => setEventCode(e.target.value)}
                  className={`${INPUT_CLASS} font-mono uppercase`}
                />
                {fieldErrors.eventCode ? (
                  <p className="text-xs text-danger">{fieldErrors.eventCode}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="event-description"
              className="text-sm font-medium text-foreground"
            >
              Description
            </label>
            <textarea
              id="event-description"
              name="description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={INPUT_CLASS}
            />
            {fieldErrors.description ? (
              <p className="text-xs text-danger">{fieldErrors.description}</p>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-total-spots"
                className="text-sm font-medium text-foreground"
              >
                Total Spots
              </label>
              <input
                id="event-total-spots"
                name="totalSpots"
                type="number"
                min="1"
                step="1"
                value={totalSpots}
                onChange={(e) => setTotalSpots(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.totalSpots ? (
                <p className="text-xs text-danger">{fieldErrors.totalSpots}</p>
              ) : null}
            </div>

            {isEdit ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="event-available-spots"
                  className="text-sm font-medium text-foreground"
                >
                  Available Spots
                </label>
                <input
                  id="event-available-spots"
                  name="availableSpots"
                  type="number"
                  min="0"
                  step="1"
                  value={availableSpots}
                  onChange={(e) => setAvailableSpots(e.target.value)}
                  className={INPUT_CLASS}
                />
                {fieldErrors.availableSpots ? (
                  <p className="text-xs text-danger">
                    {fieldErrors.availableSpots}
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-amount"
                className="text-sm font-medium text-foreground"
              >
                Amount ($)
              </label>
              <input
                id="event-amount"
                name="amount"
                type="number"
                min="0"
                step="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.amount ? (
                <p className="text-xs text-danger">{fieldErrors.amount}</p>
              ) : null}
            </div>

            {isEdit ? (
              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="event-status"
                  className="text-sm font-medium text-foreground"
                >
                  Status
                </label>
                <select
                  id="event-status"
                  name="status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as EventStatus)}
                  className={INPUT_CLASS}
                >
                  {EVENT_STATUSES.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
                {fieldErrors.status ? (
                  <p className="text-xs text-danger">{fieldErrors.status}</p>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-start-date"
                className="text-sm font-medium text-foreground"
              >
                Start Date
              </label>
              <input
                id="event-start-date"
                name="startDate"
                type="datetime-local"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.startDate ? (
                <p className="text-xs text-danger">{fieldErrors.startDate}</p>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="event-end-date"
                className="text-sm font-medium text-foreground"
              >
                End Date
              </label>
              <input
                id="event-end-date"
                name="endDate"
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={INPUT_CLASS}
              />
              {fieldErrors.endDate ? (
                <p className="text-xs text-danger">{fieldErrors.endDate}</p>
              ) : null}
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
            <button
              type="button"
              onClick={onCancel}
              disabled={isSubmitting}
              className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="rounded-xl bg-primary px-5 py-2 text-sm font-medium text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSubmitting
                ? isEdit
                  ? "Saving changes..."
                  : "Creating event..."
                : isEdit
                  ? "Save Changes"
                  : "Create Event"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
