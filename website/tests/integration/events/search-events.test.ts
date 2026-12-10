import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockFind,
  mockSort,
  mockSkip,
  mockLimit,
  mockLean,
  mockCountDocuments,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFind: vi.fn(),
  mockSort: vi.fn(),
  mockSkip: vi.fn(),
  mockLimit: vi.fn(),
  mockLean: vi.fn(),
  mockCountDocuments: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    find: mockFind,
    countDocuments: mockCountDocuments,
  },
}));

import { GET } from "@/app/api/events/search/route";

interface SearchEventsResponse {
  events?: Array<{
    id: string;
    title: string;
    amount: number;
    status: string;
    startDate: string;
    endDate: string;
  }>;
  pagination?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
  error?: string;
  errors?: Record<string, string>;
}

describe("GET /api/events/search", () => {
  beforeEach(() => {
    mockConnectToDatabase.mockReset();
    mockFind.mockReset();
    mockSort.mockReset();
    mockSkip.mockReset();
    mockLimit.mockReset();
    mockLean.mockReset();
    mockCountDocuments.mockReset();

    mockConnectToDatabase.mockResolvedValue({});
    mockLean.mockResolvedValue([]);
    mockLimit.mockReturnValue({ lean: mockLean });
    mockSkip.mockReturnValue({ limit: mockLimit });
    mockSort.mockReturnValue({ skip: mockSkip });
    mockFind.mockReturnValue({ sort: mockSort });
    mockCountDocuments.mockResolvedValue(0);
  });

  it("filters by name, date range, price range, pagination, and sorting while enforcing upcoming PUBLISHED", async () => {
    mockLean.mockResolvedValue([
      {
        _id: { toString: () => "evt_match" },
        organizerId: { toString: () => "org_1" },
        title: "Planzo AI Summit",
        description: "Conference on AI systems.",
        totalSpots: 100,
        availableSpots: 75,
        amount: 50,
        eventCode: "AI-2026",
        status: "PUBLISHED",
        startDate: new Date("2026-12-25T09:00:00.000Z"),
        endDate: new Date("2026-12-25T17:00:00.000Z"),
      },
    ]);
    mockCountDocuments.mockResolvedValue(1);

    const request = new Request(
      "http://localhost:3000/api/events/search?name=Summit&startDate=2026-12-20T00:00:00.000Z&endDate=2026-12-30T23:59:59.000Z&minPrice=10&maxPrice=100&page=1&limit=5&sortBy=amount&sortOrder=desc",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(200);
    expect(mockFind).toHaveBeenCalledWith({
      status: "PUBLISHED",
      title: { $regex: "Summit", $options: "i" },
      startDate: { $gte: new Date("2026-12-20T00:00:00.000Z") },
      endDate: { $lte: new Date("2026-12-30T23:59:59.000Z") },
      amount: { $gte: 10, $lte: 100 },
    });
    expect(mockSort).toHaveBeenCalledWith({ amount: -1 });
    expect(mockSkip).toHaveBeenCalledWith(0);
    expect(mockLimit).toHaveBeenCalledWith(5);

    expect(payload.events).toHaveLength(1);
    expect(payload.events?.[0]).toMatchObject({
      id: "evt_match",
      title: "Planzo AI Summit",
      amount: 50,
      status: "PUBLISHED",
    });
    expect(payload.pagination).toEqual({
      page: 1,
      limit: 5,
      total: 1,
      totalPages: 1,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  it("supports single filter queries such as minPrice=0 or name only and returns empty arrays cleanly", async () => {
    const request = new Request(
      "http://localhost:3000/api/events/search?minPrice=0&maxPrice=0",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(appliedFilter.status).toBe("PUBLISHED");
    expect(appliedFilter.amount).toEqual({ $gte: 0, $lte: 0 });
    expect(payload.events).toEqual([]);
    expect(payload.pagination?.total).toBe(0);
  });

  it("escapes regex injection characters in name parameter", async () => {
    const request = new Request(
      "http://localhost:3000/api/events/search?name=" +
        encodeURIComponent(".*+?^${}()|[]\\'; DROP TABLE events;--"),
    );
    const response = await GET(request);

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      title?: { $regex: string; $options: string };
    };
    expect(appliedFilter.title).toEqual({
      $regex:
        "\\.\\*\\+\\?\\^\\$\\{\\}\\(\\)\\|\\[\\]\\\\'; DROP TABLE events;--",
      $options: "i",
    });
  });

  it("never allows past startDate queries to bypass the upcoming events restriction", async () => {
    const beforeCall = Date.now();
    const request = new Request(
      "http://localhost:3000/api/events/search?startDate=2020-01-01T00:00:00.000Z",
    );
    const response = await GET(request);

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      startDate?: { $gte: Date };
    };
    expect(appliedFilter.startDate?.$gte.getTime()).toBeGreaterThanOrEqual(
      beforeCall,
    );
  });

  it("rejects unsupported venue and category filters because those fields do not exist on Event", async () => {
    const request = new Request(
      "http://localhost:3000/api/events/search?venue=Auditorium&category=Music",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Validation failed.");
    expect(payload.errors?.venue).toMatch(/does not exist/i);
    expect(payload.errors?.category).toMatch(/does not exist/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 400 Bad Request on invalid filter, pagination, or sorting parameters", async () => {
    const request = new Request(
      "http://localhost:3000/api/events/search?minPrice=200&maxPrice=50&startDate=2026-12-30T00:00:00.000Z&endDate=2026-12-20T00:00:00.000Z&page=-1&sortBy=passwordHash&sortOrder=random",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Validation failed.");
    expect(payload.errors).toMatchObject({
      page: expect.any(String),
      maxPrice: expect.any(String),
      endDate: expect.any(String),
      sortBy: expect.any(String),
      sortOrder: expect.any(String),
    });
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking internal error details on database error", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://admin:secret@internal:27017 timeout"),
    );

    const request = new Request(
      "http://localhost:3000/api/events/search?name=Summit",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(500);
    expect(payload.error).toBe("Unable to search events at this time.");
    expect(payload.error).not.toContain("secret");
  });
});
