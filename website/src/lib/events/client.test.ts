import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bookEvent,
  cancelBooking,
  createEvent,
  createEventCategory,
  deleteEvent,
  deleteEventCategory,
  EventApiError,
  fetchEventCategories,
  fetchEvents,
  fetchMyBookings,
  fetchOrganizeEvents,
  searchEvents,
  updateEvent,
  updateEventCategory,
} from "@/lib/events/client";

describe("events API client", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("calls GET /api/events with pagination parameters", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [],
          pagination: {
            page: 2,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200 },
      ),
    );

    const result = await fetchEvents(2, 10);

    expect(globalThis.fetch).toHaveBeenCalledWith("/api/events?page=2&limit=10", {
      method: "GET",
    });
    expect(result.events).toEqual([]);
  });

  it("calls GET /api/events/organize with pagination and optional status filter", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [],
          pagination: {
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200 },
      ),
    );

    const result = await fetchOrganizeEvents({
      page: 1,
      limit: 10,
      status: "DRAFT",
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/events/organize?page=1&limit=10&status=DRAFT",
      { method: "GET" },
    );
    expect(result.events).toEqual([]);
  });

  it("calls GET /api/events/search with category, eventType, venue, and sorting", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [],
          pagination: {
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200 },
      ),
    );

    await searchEvents({
      name: "  Tech Summit  ",
      category: "6758c0010000000000000001",
      eventType: "HYBRID",
      venue: "Bengaluru",
      minPrice: "10",
      maxPrice: "100",
      sortBy: "amount",
      sortOrder: "desc",
      page: 1,
      limit: 10,
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/events/search?name=Tech+Summit&category=6758c0010000000000000001&eventType=HYBRID&venue=Bengaluru&minPrice=10&maxPrice=100&sortBy=amount&sortOrder=desc&page=1&limit=10",
      { method: "GET" },
    );
  });

  it("supports EventCategory API client CRUD calls", async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ categories: [] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            category: { id: "cat_1", name: "Tech", isActive: true },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            category: { id: "cat_1", name: "Tech", isActive: false },
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "Deleted",
            category: { id: "cat_1", name: "Tech", isActive: false },
          }),
          { status: 200 },
        ),
      );

    await fetchEventCategories({ isActive: true });
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      "/api/event-categories?isActive=true",
      { method: "GET" },
    );

    await createEventCategory({ name: "Tech" });
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      "/api/event-categories",
      expect.objectContaining({ method: "POST" }),
    );

    await updateEventCategory("cat_1", { isActive: false });
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      "/api/event-categories/cat_1",
      expect.objectContaining({ method: "PUT" }),
    );

    await deleteEventCategory("cat_1");
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      "/api/event-categories/cat_1",
      { method: "DELETE" },
    );
  });

  it("throws EventApiError with status and fieldErrors when POST/PUT/DELETE fail", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "Validation failed.",
          errors: { categoryId: "Category is required." },
        }),
        { status: 400 },
      ),
    );

    await expect(
      createEvent({
        categoryId: "",
        title: "Test",
        description: "Desc",
        eventType: "ONLINE",
        totalSpots: 10,
        amount: 0,
        startDate: "2026-12-25T09:00:00.000Z",
        endDate: "2026-12-25T17:00:00.000Z",
        registrationStartDate: "2026-12-12T00:00:00.000Z",
        registrationEndDate: "2026-12-24T23:59:59.000Z",
        onlineMeetingUrl: "https://meet.planzo.test/room",
      }),
    ).rejects.toMatchObject({
      name: "EventApiError",
      message: "Validation failed.",
      status: 400,
      fieldErrors: { categoryId: "Category is required." },
    });

    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ error: "Event not found." }), {
        status: 404,
      }),
    );

    await expect(
      updateEvent("missing-id", { title: "Updated" }),
    ).rejects.toBeInstanceOf(EventApiError);

    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ error: "Forbidden: Admin access is required." }), {
        status: 403,
      }),
    );

    await expect(deleteEvent("evt-1")).rejects.toMatchObject({
      status: 403,
      message: "Forbidden: Admin access is required.",
    });
  });

  it("supports booking, fetching my bookings, and cancelling bookings via API client", async () => {
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            booking: { id: "bk_1", totalTickets: 2, totalAmount: 1000, status: "PENDING" },
            tickets: [],
            event: { id: "evt_1", availableSpots: 8, totalSpots: 10 },
          }),
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ bookings: [] }), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            message: "Cancelled",
            restoredSeats: 2,
            booking: { id: "bk_1", status: "CANCELLED" },
            event: { id: "evt_1", availableSpots: 10, totalSpots: 10 },
          }),
          { status: 200 },
        ),
      );

    const attendees = [
      { name: "John Doe", email: "john@example.com", contactNo: "9876543210" },
      { name: "Jane Doe", email: "jane@example.com", contactNo: "9876543211" },
    ];
    await bookEvent("evt_1", 2, attendees);
    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/events/evt_1/book",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ tickets: 2, attendees }),
      }),
    );

    await fetchMyBookings();
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/bookings/me", {
      method: "GET",
    });

    await cancelBooking("bk_1");
    expect(globalThis.fetch).toHaveBeenCalledWith("/api/bookings/bk_1/cancel", {
      method: "POST",
    });
  });
});
