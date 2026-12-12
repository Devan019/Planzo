"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CategoryManagementPanel } from "@/components/events/category-management-panel";
import { DeleteEventDialog } from "@/components/events/delete-event-dialog";
import { EventCard } from "@/components/events/event-card";
import { EventFormModal } from "@/components/events/event-form-modal";
import { EventPagination } from "@/components/events/event-pagination";
import {
  type AdminDataChangedDetail,
  PLANZO_ADMIN_DATA_CHANGED_EVENT,
} from "@/lib/admin/ai-events";
import {
  EventApiError,
  type EventMutationResponse,
  fetchOrganizeEvents,
  updateEvent,
} from "@/lib/events/client";
import { EVENT_STATUSES, type EventStatus } from "@/lib/events/constants";
import type { SerializedEvent } from "@/lib/events/serialize";
import type { PaginationMeta } from "@/lib/events/validation";

type StatusFilter = "ALL" | EventStatus;
type WorkspaceTab = "events" | "categories";

const STATUS_TABS: readonly StatusFilter[] = ["ALL", ...EVENT_STATUSES];
const DEFAULT_LIMIT = 10;

export function OrganizeEventsWorkspace() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>("events");
  const [events, setEvents] = useState<SerializedEvent[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("ALL");
  const [pagination, setPagination] = useState<PaginationMeta>({
    page: 1,
    limit: DEFAULT_LIMIT,
    total: 0,
    totalPages: 0,
    hasNextPage: false,
    hasPrevPage: false,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);

  const [formState, setFormState] = useState<
    | { open: false }
    | { open: true; mode: "create" }
    | { open: true; mode: "edit"; event: SerializedEvent }
  >({ open: false });
  const [deletingEvent, setDeletingEvent] = useState<SerializedEvent | null>(
    null,
  );

  const loadEventsPage = useCallback(
    async (
      page: number,
      status: StatusFilter,
      options: { silent?: boolean } = {},
    ) => {
      if (!options.silent) {
        setIsLoading(true);
        setLoadError(null);
      }

      try {
        const result = await fetchOrganizeEvents({
          page,
          limit: DEFAULT_LIMIT,
          status,
        });
        setEvents(result.events);
        setPagination(result.pagination);
        if (options.silent) {
          setLoadError(null);
        }
      } catch (error: unknown) {
        if (!options.silent) {
          if (error instanceof EventApiError) {
            setLoadError(error.message);
          } else {
            setLoadError(
              "Unable to load your organizer events right now. Please try again.",
            );
          }
        }
      } finally {
        if (!options.silent) {
          setIsLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    let isCancelled = false;

    async function fetchInitialEvents() {
      try {
        const result = await fetchOrganizeEvents({
          page: 1,
          limit: DEFAULT_LIMIT,
          status: "ALL",
        });
        if (isCancelled) return;
        setEvents(result.events);
        setPagination(result.pagination);
        setLoadError(null);
      } catch (error: unknown) {
        if (isCancelled) return;
        if (error instanceof EventApiError) {
          setLoadError(error.message);
        } else {
          setLoadError(
            "Unable to load your organizer events right now. Please try again.",
          );
        }
      } finally {
        if (!isCancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchInitialEvents();

    return () => {
      isCancelled = true;
    };
  }, []);

  useEffect(() => {
    function handleAdminDataChanged(event: Event) {
      const customEvent = event as CustomEvent<AdminDataChangedDetail>;
      const toolName = customEvent.detail?.toolName;

      if (toolName === "create_event") {
        const nextFilter =
          statusFilter === "ALL" || statusFilter === "DRAFT"
            ? statusFilter
            : "ALL";
        if (nextFilter !== statusFilter) {
          setStatusFilter(nextFilter);
        }
        void loadEventsPage(1, nextFilter, { silent: true });
        return;
      }

      if (
        toolName === "delete_event" &&
        events.length === 1 &&
        pagination.page > 1
      ) {
        void loadEventsPage(pagination.page - 1, statusFilter, {
          silent: true,
        });
        return;
      }

      void loadEventsPage(pagination.page, statusFilter, { silent: true });
    }

    window.addEventListener(
      PLANZO_ADMIN_DATA_CHANGED_EVENT,
      handleAdminDataChanged,
    );
    return () => {
      window.removeEventListener(
        PLANZO_ADMIN_DATA_CHANGED_EVENT,
        handleAdminDataChanged,
      );
    };
  }, [loadEventsPage, statusFilter, pagination.page, events.length]);

  function handleStatusTabChange(nextStatus: StatusFilter) {
    setActionError(null);
    setSuccessMessage(null);
    setStatusFilter(nextStatus);
    void loadEventsPage(1, nextStatus);
  }

  function handlePageChange(nextPage: number) {
    if (nextPage < 1) return;
    void loadEventsPage(nextPage, statusFilter);
  }

  async function handleInlineStatusChange(
    targetEvent: SerializedEvent,
    nextStatus: EventStatus,
  ) {
    if (targetEvent.status === nextStatus) return;

    setActionError(null);
    setSuccessMessage(null);
    setUpdatingStatusId(targetEvent.id);

    try {
      const response = await updateEvent(targetEvent.id, {
        status: nextStatus,
      });
      const updated = response.event;
      if (
        updated.status === "CANCELLED" &&
        response.cancellationSummary &&
        response.cancellationSummary.cancelledBookingsCount > 0
      ) {
        setSuccessMessage(
          `Event "${updated.title}" cancelled and ${response.cancellationSummary.cancelledBookingsCount} active booking(s) (${response.cancellationSummary.cancelledTicketsCount} ticket(s)) automatically cancelled.`,
        );
      } else {
        setSuccessMessage(
          `Event "${updated.title}" status updated to ${updated.status}.`,
        );
      }

      const shouldDropFromTab =
        statusFilter !== "ALL" && updated.status !== statusFilter;
      const targetPage =
        shouldDropFromTab && events.length === 1 && pagination.page > 1
          ? pagination.page - 1
          : pagination.page;
      void loadEventsPage(targetPage, statusFilter);
    } catch (error: unknown) {
      if (error instanceof EventApiError) {
        setActionError(error.message);
      } else {
        setActionError("Unable to update event status right now.");
      }
    } finally {
      setUpdatingStatusId(null);
    }
  }

  function handleFormSuccess(
    savedEvent: SerializedEvent,
    mode: "create" | "edit",
  ) {
    setFormState({ open: false });
    setActionError(null);

    if (mode === "create") {
      setSuccessMessage(
        `Event "${savedEvent.title}" (${savedEvent.eventCode}) created in ${savedEvent.status} status.`,
      );
      const nextFilter =
        statusFilter === "ALL" || statusFilter === "DRAFT"
          ? statusFilter
          : "ALL";
      setStatusFilter(nextFilter);
      void loadEventsPage(1, nextFilter);
      return;
    }

    setSuccessMessage(`Event "${savedEvent.title}" updated successfully.`);
    const shouldDropFromTab =
      statusFilter !== "ALL" && savedEvent.status !== statusFilter;
    const targetPage =
      shouldDropFromTab && events.length === 1 && pagination.page > 1
        ? pagination.page - 1
        : pagination.page;
    void loadEventsPage(targetPage, statusFilter);
  }

  function handleEventDeleted(
    deleted: SerializedEvent,
    response?: EventMutationResponse,
  ) {
    setDeletingEvent(null);
    setActionError(null);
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
    void loadEventsPage(targetPage, statusFilter);
  }

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-border bg-surface p-6 shadow-[0_1px_3px_rgba(41,37,36,0.04)] sm:p-8">
        <div>
          <span className="rounded-full border border-border bg-surface-muted px-3 py-1 font-mono text-xs font-medium uppercase tracking-wider text-muted">
            Organizer CRM
          </span>
          <h1 className="mt-3 font-serif text-3xl font-medium tracking-tight text-foreground">
            Organize Events
          </h1>
          <p className="mt-1.5 text-sm text-muted">
            Manage your own events across every stage, and configure event
            categories for Planzo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/events"
            className="rounded-xl border border-border bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
          >
            See All Events
          </Link>
          <button
            type="button"
            onClick={() => setFormState({ open: true, mode: "create" })}
            className="rounded-xl bg-primary px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-hover"
          >
            Create Event
          </button>
        </div>
      </section>

      <div
        role="tablist"
        aria-label="Organizer workspace sections"
        className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "events"}
          onClick={() => setActiveTab("events")}
          className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${activeTab === "events"
              ? "bg-primary text-white"
              : "text-muted hover:bg-surface-muted hover:text-foreground"
            }`}
        >
          My Events
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "categories"}
          onClick={() => setActiveTab("categories")}
          className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${activeTab === "categories"
              ? "bg-primary text-white"
              : "text-muted hover:bg-surface-muted hover:text-foreground"
            }`}
        >
          Manage Categories
        </button>

      </div>

      {activeTab === "categories" ? (
        <CategoryManagementPanel />
      ) : (
        <>
          <div
            role="group"
            aria-label="Filter your events by status"
            className="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface p-3"
          >
            {STATUS_TABS.map((tab) => {
              const isActive = statusFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => handleStatusTabChange(tab)}
                  className={`rounded-xl px-4 py-2 font-mono text-xs font-medium uppercase tracking-wider transition-colors ${isActive
                      ? "bg-primary text-white"
                      : "border border-border bg-surface-muted/60 text-muted hover:bg-surface-muted hover:text-foreground"
                    }`}
                >
                  {tab}
                </button>
              );
            })}
          </div>

          {successMessage ? (
            <div
              role="status"
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
            >
              {successMessage}
            </div>
          ) : null}

          {actionError ? (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-danger-soft px-4 py-3 text-sm text-danger"
            >
              {actionError}
            </div>
          ) : null}

          {isLoading ? (
            <div
              role="status"
              aria-label="Loading organizer events"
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
            <div
              role="alert"
              className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-rose-200 bg-danger-soft p-6 sm:flex-row sm:items-center"
            >
              <div>
                <h2 className="font-serif text-lg font-medium text-danger">
                  Could not load organizer events
                </h2>
                <p className="mt-1 text-sm text-danger">{loadError}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void loadEventsPage(pagination.page, statusFilter)
                }
                className="rounded-xl border border-rose-300 bg-white px-4 py-2 text-sm font-medium text-danger transition-colors hover:bg-rose-50"
              >
                Retry
              </button>
            </div>
          ) : events.length === 0 ? (
            <div className="rounded-2xl border border-border bg-surface p-10 text-center shadow-[0_1px_2px_rgba(41,37,36,0.03)]">
              <h2 className="font-serif text-xl font-medium text-foreground">
                {statusFilter === "ALL"
                  ? "No events created yet"
                  : `No ${statusFilter.toLowerCase()} events`}
              </h2>
              <p className="mt-2 text-sm text-muted">
                {statusFilter === "ALL"
                  ? "Create your first event to start managing it from this CRM workspace."
                  : "Switch status tabs or create a new event."}
              </p>
            </div>
          ) : (
            <>
              <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
                {events.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    isAdmin
                    onStatusChange={handleInlineStatusChange}
                    isStatusUpdating={updatingStatusId === event.id}
                    onEdit={(target) =>
                      setFormState({ open: true, mode: "edit", event: target })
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
        </>
      )}

      {formState.open ? (
        <EventFormModal
          mode={formState.mode}
          initialEvent={formState.mode === "edit" ? formState.event : null}
          onSuccess={handleFormSuccess}
          onCancel={() => setFormState({ open: false })}
        />
      ) : null}

      {deletingEvent ? (
        <DeleteEventDialog
          event={deletingEvent}
          onDeleted={handleEventDeleted}
          onCancel={() => setDeletingEvent(null)}
        />
      ) : null}
    </div>
  );
}
