import type {
  EventStatus,
  EventType,
  EventVisibility,
} from "@/lib/events/constants";
import type {
  SerializedBooking,
  SerializedBookingWithDetails,
  SerializedEvent,
  SerializedEventCategory,
  SerializedTicket,
} from "@/lib/events/serialize";
import type {
  BookAttendeeInput,
  EventSortField,
  PaginationMeta,
  SortDirection,
} from "@/lib/events/validation";

export interface EventsListResponse {
  events: SerializedEvent[];
  pagination: PaginationMeta;
}

export interface EventMutationResponse {
  event: SerializedEvent;
  message?: string;
  action?: "DELETED" | "CANCELLED";
  cancelledBookingsCount?: number;
  cancelledTicketsCount?: number;
  cancellationSummary?: {
    cancelledBookingsCount: number;
    cancelledTicketsCount: number;
  };
}

export interface CategoriesListResponse {
  categories: SerializedEventCategory[];
}

export interface CategoryMutationResponse {
  category: SerializedEventCategory;
  message?: string;
}

export interface BookEventResponse {
  booking: SerializedBooking;
  tickets: SerializedTicket[];
  event: {
    id: string;
    availableSpots: number;
    totalSpots: number;
  };
}

export interface MyBookingsResponse {
  bookings: SerializedBookingWithDetails[];
}

export interface CancelBookingResponse {
  message: string;
  restoredSeats: number;
  booking: SerializedBooking;
  event: {
    id: string;
    availableSpots: number;
    totalSpots: number;
  };
}

export interface CreateCategoryPayload {
  name: string;
  description?: string;
  isActive?: boolean;
}

export interface UpdateCategoryPayload {
  name?: string;
  description?: string;
  isActive?: boolean;
}

export interface CreateEventPayload {
  categoryId: string;
  title: string;
  description: string;
  eventType: EventType;
  visibility?: EventVisibility;
  totalSpots: number;
  amount: number;
  currency?: string;
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationEndDate: string;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
}

export interface UpdateEventPayload {
  categoryId?: string;
  title?: string;
  description?: string;
  eventType?: EventType;
  visibility?: EventVisibility;
  totalSpots?: number;
  availableSpots?: number;
  amount?: number;
  currency?: string;
  status?: EventStatus;
  startDate?: string;
  endDate?: string;
  registrationStartDate?: string;
  registrationEndDate?: string;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
}

export interface EventSearchParams {
  name?: string;
  category?: string;
  eventType?: EventType | "ALL";
  venue?: string;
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
 * Fetches upcoming published public events via GET /api/events.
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
 * Fetches a single event by ID via GET /api/events/:id.
 */
export async function fetchEventById(
  id: string,
): Promise<EventMutationResponse> {
  const response = await fetch(`/api/events/${encodeURIComponent(id)}`, {
    method: "GET",
  });

  return parseApiResponse<EventMutationResponse>(
    response,
    "Unable to load event details.",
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
 * Searches upcoming published public events via GET /api/events/search.
 */
export async function searchEvents(
  filters: EventSearchParams,
): Promise<EventsListResponse> {
  const params = new URLSearchParams();

  if (filters.name?.trim()) params.set("name", filters.name.trim());
  if (filters.category?.trim()) params.set("category", filters.category.trim());
  if (filters.eventType && filters.eventType !== "ALL") {
    params.set("eventType", filters.eventType);
  }
  if (filters.venue?.trim()) params.set("venue", filters.venue.trim());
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

/**
 * Fetches event categories via GET /api/event-categories.
 */
export async function fetchEventCategories(options?: {
  isActive?: boolean | "all";
}): Promise<CategoriesListResponse> {
  const params = new URLSearchParams();
  if (options?.isActive !== undefined) {
    params.set("isActive", String(options.isActive));
  }

  const query = params.toString();
  const response = await fetch(
    `/api/event-categories${query ? `?${query}` : ""}`,
    { method: "GET" },
  );

  return parseApiResponse<CategoriesListResponse>(
    response,
    "Unable to load event categories.",
  );
}

/**
 * Creates a new event category (Admin only) via POST /api/event-categories.
 */
export async function createEventCategory(
  payload: CreateCategoryPayload,
): Promise<CategoryMutationResponse> {
  const response = await fetch("/api/event-categories", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  return parseApiResponse<CategoryMutationResponse>(
    response,
    "Unable to create event category.",
  );
}

/**
 * Updates or deactivates an event category (Admin only) via PUT /api/event-categories/:id.
 */
export async function updateEventCategory(
  id: string,
  payload: UpdateCategoryPayload,
): Promise<CategoryMutationResponse> {
  const response = await fetch(
    `/api/event-categories/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
  );

  return parseApiResponse<CategoryMutationResponse>(
    response,
    "Unable to update event category.",
  );
}

/**
 * Deletes an unreferenced event category (Admin only) via DELETE /api/event-categories/:id.
 */
export async function deleteEventCategory(
  id: string,
): Promise<CategoryMutationResponse> {
  const response = await fetch(
    `/api/event-categories/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );

  return parseApiResponse<CategoryMutationResponse>(
    response,
    "Unable to delete event category.",
  );
}

/**
 * Books tickets for an event via POST /api/events/:id/book.
 */
export async function bookEvent(
  eventId: string,
  tickets: number,
  attendees: BookAttendeeInput[],
): Promise<BookEventResponse> {
  const response = await fetch(
    `/api/events/${encodeURIComponent(eventId)}/book`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tickets, attendees }),
    },
  );

  return parseApiResponse<BookEventResponse>(
    response,
    "Unable to book tickets right now.",
  );
}

/**
 * Retrieves the authenticated user's bookings via GET /api/bookings/me.
 */
export async function fetchMyBookings(): Promise<MyBookingsResponse> {
  const response = await fetch("/api/bookings/me", {
    method: "GET",
  });

  return parseApiResponse<MyBookingsResponse>(
    response,
    "Unable to load your bookings.",
  );
}

/**
 * Cancels an eligible booking via POST /api/bookings/:id/cancel.
 */
export async function cancelBooking(
  bookingId: string,
): Promise<CancelBookingResponse> {
  const response = await fetch(
    `/api/bookings/${encodeURIComponent(bookingId)}/cancel`,
    {
      method: "POST",
    },
  );

  return parseApiResponse<CancelBookingResponse>(
    response,
    "Unable to cancel booking right now.",
  );
}
