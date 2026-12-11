import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockFind,
  mockPopulate,
  mockSort,
  mockSkip,
  mockLimit,
  mockLean,
  mockCountDocuments,
  mockCategoryFind,
  mockCategorySelect,
  mockCategoryLean,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFind: vi.fn(),
  mockPopulate: vi.fn(),
  mockSort: vi.fn(),
  mockSkip: vi.fn(),
  mockLimit: vi.fn(),
  mockLean: vi.fn(),
  mockCountDocuments: vi.fn(),
  mockCategoryFind: vi.fn(),
  mockCategorySelect: vi.fn(),
  mockCategoryLean: vi.fn(),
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

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    find: mockCategoryFind,
  },
}));

import { GET } from "@/app/api/events/search/route";

interface SearchEventsResponse {
  events?: Array<{
    id: string;
    title: string;
    amount: number;
    status: string;
    visibility: string;
    eventType: string;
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
    mockPopulate.mockReset();
    mockSort.mockReset();
    mockSkip.mockReset();
    mockLimit.mockReset();
    mockLean.mockReset();
    mockCountDocuments.mockReset();
    mockCategoryFind.mockReset();
    mockCategorySelect.mockReset();
    mockCategoryLean.mockReset();

    mockConnectToDatabase.mockResolvedValue({});
    mockLean.mockResolvedValue([]);
    mockLimit.mockReturnValue({ lean: mockLean });
    mockSkip.mockReturnValue({ limit: mockLimit });
    mockSort.mockReturnValue({ skip: mockSkip });
    mockPopulate.mockReturnValue({ sort: mockSort });
    mockFind.mockReturnValue({ populate: mockPopulate });
    mockCountDocuments.mockResolvedValue(0);

    mockCategoryLean.mockResolvedValue([]);
    mockCategorySelect.mockReturnValue({ lean: mockCategoryLean });
    mockCategoryFind.mockReturnValue({ select: mockCategorySelect });
  });

  it("filters by name, category name, eventType, venue, date range, price range, pagination, and sorting", async () => {
    mockCategoryLean.mockResolvedValue([{ _id: "6758c0010000000000000001" }]);
    mockLean.mockResolvedValue([
      {
        _id: { toString: () => "evt_match" },
        organizerId: { toString: () => "org_1" },
        categoryId: {
          _id: { toString: () => "6758c0010000000000000001" },
          name: "Technology",
          isActive: true,
        },
        title: "Planzo AI Summit",
        description: "Conference on AI systems.",
        eventType: "HYBRID",
        status: "PUBLISHED",
        visibility: "PUBLIC",
        totalSpots: 100,
        availableSpots: 75,
        amount: 50,
        currency: "INR",
        eventCode: "AI-2026",
        startDate: new Date("2026-12-25T09:00:00.000Z"),
        endDate: new Date("2026-12-25T17:00:00.000Z"),
        registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
        registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
        venueName: "Tech Hub",
        city: "Bengaluru",
      },
    ]);
    mockCountDocuments.mockResolvedValue(1);

    const request = new Request(
      "http://localhost:3000/api/events/search?name=Summit&category=Technology&eventType=HYBRID&venue=Bengaluru&startDate=2026-12-20T00:00:00.000Z&endDate=2026-12-30T23:59:59.000Z&minPrice=10&maxPrice=100&page=1&limit=5&sortBy=amount&sortOrder=desc",
    );
    const response = await GET(request);
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(200);
    expect(mockFind).toHaveBeenCalledWith({
      status: "PUBLISHED",
      visibility: "PUBLIC",
      title: { $regex: "Summit", $options: "i" },
      categoryId: { $in: ["6758c0010000000000000001"] },
      eventType: "HYBRID",
      $or: [
        { venueName: { $regex: "Bengaluru", $options: "i" } },
        { venueAddress: { $regex: "Bengaluru", $options: "i" } },
        { city: { $regex: "Bengaluru", $options: "i" } },
        { state: { $regex: "Bengaluru", $options: "i" } },
        { country: { $regex: "Bengaluru", $options: "i" } },
      ],
      startDate: { $gte: new Date("2026-12-20T00:00:00.000Z") },
      endDate: { $lte: new Date("2026-12-30T23:59:59.000Z") },
      amount: { $gte: 10, $lte: 100 },
    });
    expect(mockSort).toHaveBeenCalledWith({ amount: -1 });
    expect(payload.events).toHaveLength(1);
    expect(payload.events?.[0]).toMatchObject({
      id: "evt_match",
      eventType: "HYBRID",
      visibility: "PUBLIC",
    });
  });

  it("supports filtering directly by category ObjectId", async () => {
    const catId = "6758c0010000000000000001";
    const response = await GET(
      new Request(`http://localhost:3000/api/events/search?category=${catId}`),
    );

    expect(response.status).toBe(200);
    expect(mockCategoryFind).not.toHaveBeenCalled();
    const appliedFilter = mockFind.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(appliedFilter.categoryId).toBe(catId);
  });

  it("escapes regex injection characters in name and venue parameters", async () => {
    const response = await GET(
      new Request(
        "http://localhost:3000/api/events/search?name=" +
          encodeURIComponent(".*+?") +
          "&venue=" +
          encodeURIComponent("[Main]"),
      ),
    );

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      title?: { $regex: string };
      $or?: Array<{ venueName?: { $regex: string } }>;
    };
    expect(appliedFilter.title?.$regex).toBe("\\.\\*\\+\\?");
    expect(appliedFilter.$or?.[0]?.venueName?.$regex).toBe("\\[Main\\]");
  });

  it("never allows past startDate queries to bypass the upcoming events restriction", async () => {
    const beforeCall = Date.now();
    const response = await GET(
      new Request(
        "http://localhost:3000/api/events/search?startDate=2020-01-01T00:00:00.000Z",
      ),
    );

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      startDate?: { $gte: Date };
    };
    expect(appliedFilter.startDate?.$gte.getTime()).toBeGreaterThanOrEqual(
      beforeCall,
    );
  });

  it("returns 400 Bad Request on invalid filter, eventType, pagination, or sorting parameters", async () => {
    const response = await GET(
      new Request(
        "http://localhost:3000/api/events/search?eventType=INVALID&minPrice=200&maxPrice=50&startDate=2026-12-30T00:00:00.000Z&endDate=2026-12-20T00:00:00.000Z&page=-1&sortBy=passwordHash&sortOrder=random",
      ),
    );
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(400);
    expect(payload.errors).toMatchObject({
      eventType: expect.any(String),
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

    const response = await GET(
      new Request("http://localhost:3000/api/events/search?name=Summit"),
    );
    const payload = (await response.json()) as SearchEventsResponse;

    expect(response.status).toBe(500);
    expect(payload.error).toBe("Unable to search events at this time.");
    expect(payload.error).not.toContain("secret");
  });
});
