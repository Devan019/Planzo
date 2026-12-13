
"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { DeleteEventDialog } from "@/components/events/delete-event-dialog";
import { EventCard } from "@/components/events/event-card";
import { EventFormModal } from "@/components/events/event-form-modal";
import { EventPagination } from "@/components/events/event-pagination";
import { EventSearchBar } from "@/components/events/event-search-bar";
import {
  EventApiError,
  type EventMutationResponse,
  type EventSearchParams,
  fetchEventCategories,
  fetchEvents,
  searchEvents,
} from "@/lib/events/client";
import type {
  SerializedEvent,
  SerializedEventCategory,
} from "@/lib/events/serialize";
import type { PaginationMeta } from "@/lib/events/validation";

export interface EventsWorkspaceProps {
  userRole: string;
}

const DEFAULT_LIMIT = 10;

export function EventsWorkspace({ userRole }: EventsWorkspaceProps) {
  const isAdmin = userRole.trim().toLowerCase() === "admin";

  const [events, setEvents] = useState<SerializedEvent[]>([]);
  const [categories, setCategories] = useState<SerializedEventCategory[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: DEFAULT_LIMIT,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  });

  const [activeFilters, setActiveFilters] =
    useState<EventSearchParams | null>(null);

  const [searchResetKey, setSearchResetKey] = useState(0);

  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [recentDraft, setRecentDraft] = useState<SerializedEvent | null>(null);

  const [formState, setFormState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; event: SerializedEvent }
  >({ open: false });

  const [deletingEvent, setDeletingEvent] =
    useState<SerializedEvent | null>(null);

  const loadEventsPage = useCallback(
    async (page: number, filters: EventSearchParams | null) => {
      setIsLoading(true);
      setLoadError(null);

      try {
        const result = filters
          ? await searchEvents({
              ...filters,
              page,
              limit: DEFAULT_LIMIT,
            })
          : await fetchEvents(page, DEFAULT_LIMIT);

        setEvents(result.events);
        setPagination(result.pagination);
      } catch (error: unknown) {
        if (error instanceof EventApiError) {
          setLoadError(error.message);
        } else {
          setLoadError("Unable to load events right now. Please try again.");
        }
      } finally {
        setIsLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    let isCancelled = false;

    async function fetchInitialData() {
      const [eventsResult, categoriesResult] = await Promise.allSettled([
        fetchEvents(1, DEFAULT_LIMIT),
        fetchEventCategories({ isActive: true }),
      ]);

      if (isCancelled) return;

      if (categoriesResult.status === "fulfilled") {
        setCategories(categoriesResult.value.categories);
      }

      if (eventsResult.status === "fulfilled") {
        setEvents(eventsResult.value.events);
        setPagination(eventsResult.value.pagination);
        setLoadError(null);
      } else {
        const error = eventsResult.reason;

        if (error instanceof EventApiError) {
          setLoadError(error.message);
        } else {
          setLoadError("Unable to load events right now. Please try again.");
        }
      }

      setIsLoading(false);
    }

    void fetchInitialData();

    return () => {
      isCancelled = true;
    };
  }, []);

  function handleSearch(filters: EventSearchParams) {
    setSuccessMessage(null);
    setActiveFilters(filters);
    void loadEventsPage(1, filters);
  }

  function handleResetSearch() {
    setSuccessMessage(null);
    setActiveFilters(null);

    // Reset all local EventSearchBar state.
    setSearchResetKey((prev) => prev + 1);

    void loadEventsPage(1, null);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1) return;
    void loadEventsPage(nextPage, activeFilters);
  }

  function handleFormSuccess(
    savedEvent: SerializedEvent,
    mode: "create" | "edit",
  ) {
    setFormState({ open: false });

    if (mode === "create") {
      setRecentDraft(savedEvent);
      setSuccessMessage(
        `Event "${savedEvent.title}" (${savedEvent.eventCode}) created in DRAFT status. Publish it to show it in the public upcoming events list.`,
      );
    } else {
      if (recentDraft?.id === savedEvent.id) {
        setRecentDraft(savedEvent.status === "DRAFT" ? savedEvent : null);
      }

      setSuccessMessage(`Event "${savedEvent.title}" updated successfully.`);
    }

    void loadEventsPage(pagination.page, activeFilters);
  }

  function handleEventDeleted(
    deleted: SerializedEvent,
    response?: EventMutationResponse,
  ) {
    setDeletingEvent(null);

    if (recentDraft?.id === deleted.id) {
      setRecentDraft(null);
    }

    if (response?.action === "CANCELLED") {
      setSuccessMessage(
        `Event "${deleted.title}" had existing bookings and was cancelled (${response.cancelledBookingsCount ?? 0} active booking(s) cancelled, history preserved).`,
      );
    } else {
      setSuccessMessage(`Event "${deleted.title}" deleted successfully.`);
    }

    const targetPage =
      response?.action !== "CANCELLED" &&
      events.length === 1 &&
      pagination.page > 1
        ? pagination.page - 1
        : pagination.page;

    void loadEventsPage(targetPage, activeFilters);
  }

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      {/* Header */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Events
            </h1>
            <p className="mt-1 text-sm text-muted">
              Discover and manage upcoming events.
            </p>
          </div>

          {isAdmin && (
            <div className="flex items-center gap-2">
              <Link
                href="/organize"
                className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:bg-surface-muted"
              >
                Organize My Events
              </Link>

              <button
                type="button"
                onClick={() =>
                  setFormState({ open: true, mode: "create" })
                }
                className="rounded-xl bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary-hover"
              >
                Create Event
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Search and filters */}
      <EventSearchBar
        key={searchResetKey}
        categories={categories}
        onSearch={handleSearch}
        onReset={handleResetSearch}
        isLoading={isLoading}
      />

      {/* Success message */}
      {successMessage && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <span>{successMessage}</span>

          {isAdmin && recentDraft && (
            <button
              type="button"
              onClick={() =>
                setFormState({
                  open: true,
                  mode: "edit",
                  event: recentDraft,
                })
              }
              className="rounded-lg border border-emerald-300 bg-white px-3 py-1 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100"
            >
              Edit / Publish Draft
            </button>
          )}
        </div>
      )}

      {/* Loading state */}
      {isLoading ? (
        <div
          role="status"
          aria-label="Loading events"
          className="grid gap-5 md:grid-cols-2 lg:grid-cols-3"
        >
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-64 animate-pulse rounded-2xl border border-border bg-surface-muted/70 p-6"
            />
          ))}
        </div>
      ) : loadError ? (
        /* Error state */
        <div
          role="alert"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-danger-soft p-6 sm:flex-row sm:items-center"
        >
          <div>
            <h2 className="font-serif text-lg font-medium text-danger">
              Could not load events
            </h2>
            <p className="mt-1 text-sm text-danger">{loadError}</p>
          </div>

          <button
            type="button"
            onClick={() =>
              void loadEventsPage(pagination.page, activeFilters)
            }
            className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : events.length === 0 ? (
        /* Empty state */
        <div className="rounded-2xl border border-border bg-surface p-10 text-center shadow-sm">
          <h2 className="font-serif text-xl font-medium text-foreground">
            {activeFilters
              ? "No matching upcoming events"
              : "No upcoming published events"}
          </h2>

          <p className="mt-2 text-sm text-muted">
            {activeFilters
              ? "Try adjusting your search filters or resetting to view all upcoming events."
              : "Check back soon for newly published events."}
          </p>

          {activeFilters && (
            <button
              type="button"
              onClick={handleResetSearch}
              className="mt-5 rounded-xl border border-border bg-surface px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        /* Events grid and pagination */
        <>
          <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                isAdmin={isAdmin}
                onEdit={(target) =>
                  setFormState({
                    open: true,
                    mode: "edit",
                    event: target,
                  })
                }
                onDelete={(target) => setDeletingEvent(target)}
              />
            ))}
          </div>

          <EventPagination
            pagination={pagination}
            onPageChange={handlePageChange}
          />
        </>
      )}

      {/* Create / Edit modal */}
      {isAdmin && formState.open && (
        <EventFormModal
          mode={formState.mode}
          initialEvent={
            formState.mode === "edit" ? formState.event : null
          }
          categories={categories.length > 0 ? categories : undefined}
          onSuccess={handleFormSuccess}
          onCancel={() => setFormState({ open: false })}
        />
      )}

      {/* Delete dialog */}
      {isAdmin && deletingEvent && (
        <DeleteEventDialog
          event={deletingEvent}
          onDeleted={handleEventDeleted}
          onCancel={() => setDeletingEvent(null)}
        />
      )}
    </div>
  );
}
