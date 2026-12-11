"use client";

import { useState } from "react";
import {
  deleteEvent,
  EventApiError,
  type EventMutationResponse,
} from "@/lib/events/client";
import type { SerializedEvent } from "@/lib/events/serialize";

export interface DeleteEventDialogProps {
  event: SerializedEvent;
  onDeleted: (
    deletedEvent: SerializedEvent,
    response?: EventMutationResponse,
  ) => void;
  onCancel: () => void;
}

export function DeleteEventDialog({
  event,
  onDeleted,
  onCancel,
}: DeleteEventDialogProps) {
  const [error, setError] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  async function handleConfirmDelete() {
    setError(null);
    setIsDeleting(true);
    try {
      const response = await deleteEvent(event.id);
      onDeleted(response.event ?? event, response);
    } catch (err: unknown) {
      if (err instanceof EventApiError) {
        setError(err.message);
      } else {
        setError("Network error while deleting event. Please try again.");
      }
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-event-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl">
        <h2
          id="delete-event-title"
          className="font-serif text-xl font-medium text-foreground"
        >
          Delete Event
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Are you sure you want to permanently delete{" "}
          <span className="font-medium text-foreground">{event.title}</span> (
          <span className="font-mono text-xs">{event.eventCode}</span>)? This
          action cannot be undone.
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
            disabled={isDeleting}
            className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirmDelete}
            disabled={isDeleting}
            className="rounded-xl bg-danger px-4 py-2 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isDeleting ? "Deleting..." : "Confirm Delete"}
          </button>
        </div>
      </div>
    </div>
  );
}
