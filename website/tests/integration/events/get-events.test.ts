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
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockFind: vi.fn(),
  mockPopulate: vi.fn(),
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

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    find: vi.fn(),
  },
}));

import { GET } from "@/app/api/events/route";

interface EventsListResponse {
  events?: Array<{
    id: string;
    organizerId: string;
    categoryId: string;
    category?: { id: string; name: string; isActive: boolean };
    title: string;
    eventType: string;
    status: string;
    visibility: string;
    currency: string;
    startDate: string;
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

describe("GET /api/events", () => {
  beforeEach(() => {
    mockConnectToDatabase.mockReset();
    mockFind.mockReset();
    mockPopulate.mockReset();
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
    mockPopulate.mockReturnValue({ sort: mockSort });
    mockFind.mockReturnValue({ populate: mockPopulate });
    mockCountDocuments.mockResolvedValue(0);
  });

  it("retrieves upcoming PUBLISHED PUBLIC events sorted by startDate ascending with populated category and pagination", async () => {
    const upcomingEvents = [
      {
        _id: { toString: () => "evt_1" },
        organizerId: { toString: () => "org_1" },
        categoryId: {
          _id: { toString: () => "cat_1" },
          name: "Workshop",
          isActive: true,
        },
        title: "Morning Workshop",
        description: "First upcoming event.",
        eventType: "OFFLINE",
        status: "PUBLISHED",
        visibility: "PUBLIC",
        totalSpots: 50,
        availableSpots: 30,
        amount: 250,
        currency: "INR",
        eventCode: "MORN-1",
        startDate: new Date("2026-12-20T09:00:00.000Z"),
        endDate: new Date("2026-12-20T12:00:00.000Z"),
        registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
        registrationEndDate: new Date("2026-12-19T23:59:59.000Z"),
        venueName: "Hall A",
        city: "Mumbai",
      },
    ];

    mockLean.mockResolvedValue(upcomingEvents);
    mockCountDocuments.mockResolvedValue(12);

    const request = new Request(
      "http://localhost:3000/api/events?page=2&limit=2",
    );
    const response = await GET(request);
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      status?: string;
      visibility?: string;
      startDate?: { $gte?: Date };
    };
    expect(appliedFilter.status).toBe("PUBLISHED");
    expect(appliedFilter.visibility).toBe("PUBLIC");
    expect(appliedFilter.startDate?.$gte).toBeInstanceOf(Date);

    expect(mockPopulate).toHaveBeenCalledWith("categoryId", "name isActive");
    expect(mockSort).toHaveBeenCalledWith({ startDate: 1 });
    expect(mockSkip).toHaveBeenCalledWith(2);
    expect(mockLimit).toHaveBeenCalledWith(2);

    expect(payload.events).toHaveLength(1);
    expect(payload.events?.[0]).toMatchObject({
      id: "evt_1",
      categoryId: "cat_1",
      category: { id: "cat_1", name: "Workshop", isActive: true },
      status: "PUBLISHED",
      visibility: "PUBLIC",
      currency: "INR",
    });
    expect(payload.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 12,
      totalPages: 6,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });

  it("allows unauthenticated public discovery and returns empty list cleanly", async () => {
    const response = await GET(new Request("http://localhost:3000/api/events"));
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(200);
    expect(payload.events).toEqual([]);
    expect(payload.pagination?.total).toBe(0);
  });

  it("returns 400 Bad Request for invalid page or limit parameters", async () => {
    const response = await GET(
      new Request("http://localhost:3000/api/events?page=0&limit=500"),
    );
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(400);
    expect(payload.errors?.page).toBeDefined();
    expect(payload.errors?.limit).toBeDefined();
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking database credentials on query failure", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://user:secret@internal-host:27017 failed"),
    );

    const response = await GET(new Request("http://localhost:3000/api/events"));
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(500);
    expect(payload.error).toBe("Unable to retrieve events at this time.");
    expect(payload.error).not.toContain("secret");
  });
});
