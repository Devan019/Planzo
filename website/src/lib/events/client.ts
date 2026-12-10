import type { SerializedEvent } from "@/lib/events/serialize";
import type {
  EventSortField,
  PaginationMeta,
  SortDirection,
} from "@/lib/events/validation";
import type { EventStatus } from "@/lib/events/constants";

export interface EventsListResponse {
  events: SerializedEvent[];
  pagination: PaginationMeta;
}

export interface EventMutationResponse {
  event: SerializedEvent;
  message?: string;
}

export interface CreateEventPayload {
  organizerId?: string;
  title: string;
  description: string;
  totalSpots: number;
  amount: number;
  eventCode?: string;
  startDate: string;
  endDate: string;
}

export interface UpdateEventPayload {
  title?: string;
  description?: string;
  totalSpots?: number;
  availableSpots?: number;
  amount?: number;
  eventCode?: string;
  status?: EventStatus;
  startDate?: string;
  endDate?: string;
}

export interface EventSearchParams {
  name?: string;
  startDate?: string;
  endDate?: string;
  minPrice?: string;
  maxPrice?: string;
  sortBy?: EventSortField;
  sortOrder?: SortDirection;
  page?: number;
  limit?: number;
}

interface ApiErrorPayload {
  error?: string;
  errors?: Record<string, string>;
}

/**
 * Typed API error carrying HTTP status and optional field-level validation errors.
 */
export class EventApiError extends Error {
  status: number;
  fieldErrors: Record<string, string>;

  constructor(
    message: string,
    status: number,
    fieldErrors: Record<string, string> = {},
  ) {
    super(message);
    this.name = "EventApiError";
    this.status = status;
    this.fieldErrors = fieldErrors;
  }
}

async function parseApiResponse<T>(
  response: Response,
  fallbackError: string,
): Promise<T> {
  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new EventApiError(fallbackError, response.status);
    }
    throw new EventApiError("Unexpected response format.", response.status);
  }

  if (!response.ok) {
    const errPayload = (
      typeof payload === "object" && payload !== null ? payload : {}
    ) as ApiErrorPayload;
    throw new EventApiError(
      errPayload.error ?? fallbackError,
      response.status,
      errPayload.errors ?? {},
    );
  }

  return payload as T;
}

/**
 * Fetches upcoming published events via GET /api/events.
 */
export async function fetchEvents(
  page = 1,
  limit = 10,
): Promise<EventsListResponse> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  const response = await fetch(`/api/events?${params.toString()}`, {
    method: "GET",
  });

  return parseApiResponse<EventsListResponse>(
    response,
    "Unable to load events.",
  );
}

/**
 * Fetches events owned by the authenticated organizer/admin via GET /api/events/organize.
 */
export async function fetchOrganizeEvents(options?: {
  page?: number;
  limit?: number;
  status?: EventStatus | "ALL";
}): Promise<EventsListResponse> {
  const page = options?.page ?? 1;
  const limit = options?.limit ?? 10;
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });

  if (options?.status && options.status !== "ALL") {
    params.set("status", options.status);
  }

  const response = await fetch(`/api/events/organize?${params.toString()}`, {
    method: "GET",
  });

  return parseApiResponse<EventsListResponse>(
    response,
    "Unable to load organizer events.",
  );
}

/**
 * Searches upcoming published events via GET /api/events/search.
 */
export async function searchEvents(
  filters: EventSearchParams,
): Promise<EventsListResponse> {
  const params = new URLSearchParams();

  if (filters.name?.trim()) params.set("name", filters.name.trim());
  if (filters.startDate?.trim()) {
    params.set("startDate", filters.startDate.trim());
  }
  if (filters.endDate?.trim()) params.set("endDate", filters.endDate.trim());
  if (filters.minPrice?.trim()) {
    params.set("minPrice", filters.minPrice.trim());
  }
  if (filters.maxPrice?.trim()) {
    params.set("maxPrice", filters.maxPrice.trim());
  }
  if (filters.sortBy) params.set("sortBy", filters.sortBy);
  if (filters.sortOrder) params.set("sortOrder", filters.sortOrder);
  if (filters.page !== undefined) params.set("page", String(filters.page));
  if (filters.limit !== undefined) params.set("limit", String(filters.limit));

  const response = await fetch(`/api/events/search?${params.toString()}`, {
    method: "GET",
  });

  return parseApiResponse<EventsListResponse>(
    response,
    "Unable to search events.",
  );
}

/**
 * Creates a new event (Admin only) via POST /api/events.
 */
export async function createEvent(
  payload: CreateEventPayload,
): Promise<EventMutationResponse> {
  const response = await fetch("/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return parseApiResponse<EventMutationResponse>(
    response,
    "Unable to create event.",
  );
}

/**
 * Updates an existing event (Admin only) via PUT /api/events/:id.
 */
export async function updateEvent(
  id: string,
  payload: UpdateEventPayload,
): Promise<EventMutationResponse> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return parseApiResponse<EventMutationResponse>(
    response,
    "Unable to update event.",
  );
}

/**
 * Deletes an existing event (Admin only) via DELETE /api/events/:id.
 */
export async function deleteEvent(id: string): Promise<EventMutationResponse> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

  return parseApiResponse<EventMutationResponse>(
    response,
    "Unable to delete event.",
  );
}
