import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createEvent,
  deleteEvent,
  EventApiError,
  fetchEvents,
  fetchOrganizeEvents,
  searchEvents,
  updateEvent,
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

  it("calls GET /api/events/search with encoded filters and sorting", async () => {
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
      minPrice: "10",
      maxPrice: "100",
      sortBy: "amount",
      sortOrder: "desc",
      page: 1,
      limit: 10,
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      "/api/events/search?name=Tech+Summit&minPrice=10&maxPrice=100&sortBy=amount&sortOrder=desc&page=1&limit=10",
      { method: "GET" },
    );
  });

  it("throws EventApiError with status and fieldErrors when POST/PUT/DELETE fail", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          error: "Validation failed.",
          errors: { eventCode: "Event code is required." },
        }),
        { status: 400 },
      ),
    );

    await expect(
      createEvent({
        organizerId: "507f1f77bcf86cd799439011",
        title: "Test",
        description: "Desc",
        totalSpots: 10,
        amount: 0,
        eventCode: "",
        startDate: "2026-12-25T09:00:00.000Z",
        endDate: "2026-12-25T17:00:00.000Z",
      }),
    ).rejects.toMatchObject({
      name: "EventApiError",
      message: "Validation failed.",
      status: 400,
      fieldErrors: { eventCode: "Event code is required." },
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
});
