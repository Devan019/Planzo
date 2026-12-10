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

import { GET } from "@/app/api/events/route";

interface EventsListResponse {
  events?: Array<{
    id: string;
    organizerId: string;
    title: string;
    description: string;
    totalSpots: number;
    availableSpots: number;
    amount: number;
    eventCode: string;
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

describe("GET /api/events", () => {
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

  it("retrieves upcoming PUBLISHED events sorted by startDate ascending with pagination metadata", async () => {
    const upcomingEvents = [
      {
        _id: { toString: () => "evt_1" },
        organizerId: { toString: () => "org_1" },
        title: "Morning Workshop",
        description: "First upcoming event.",
        totalSpots: 50,
        availableSpots: 30,
        amount: 25,
        eventCode: "MORN-1",
        status: "PUBLISHED",
        startDate: new Date("2026-12-20T09:00:00.000Z"),
        endDate: new Date("2026-12-20T12:00:00.000Z"),
      },
      {
        _id: { toString: () => "evt_2" },
        organizerId: { toString: () => "org_2" },
        title: "Evening Keynote",
        description: "Second upcoming event.",
        totalSpots: 200,
        availableSpots: 180,
        amount: 0,
        eventCode: "EVEN-2",
        status: "PUBLISHED",
        startDate: new Date("2026-12-21T18:00:00.000Z"),
        endDate: new Date("2026-12-21T20:00:00.000Z"),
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
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);

    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      status?: string;
      startDate?: { $gte?: Date };
    };
    expect(appliedFilter.status).toBe("PUBLISHED");
    expect(appliedFilter.startDate?.$gte).toBeInstanceOf(Date);

    expect(mockCountDocuments).toHaveBeenCalledWith(appliedFilter);
    expect(mockSort).toHaveBeenCalledWith({ startDate: 1 });
    expect(mockSkip).toHaveBeenCalledWith(2);
    expect(mockLimit).toHaveBeenCalledWith(2);

    expect(payload.events).toHaveLength(2);
    expect(payload.events?.[0]).toMatchObject({
      id: "evt_1",
      organizerId: "org_1",
      status: "PUBLISHED",
      startDate: "2026-12-20T09:00:00.000Z",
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

  it("allows unauthenticated public discovery while filtering out draft, cancelled, completed, and past events", async () => {
    const request = new Request("http://localhost:3000/api/events");
    const response = await GET(request);
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(200);
    const appliedFilter = mockFind.mock.calls[0]?.[0] as {
      status?: unknown;
      startDate?: { $gte?: Date };
    };
    expect(appliedFilter.status).toBe("PUBLISHED");
    expect(appliedFilter.startDate?.$gte).toBeInstanceOf(Date);
    expect(payload.events).toEqual([]);
    expect(payload.pagination).toEqual({
      page: 1,
      limit: 10,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  it("returns 400 Bad Request for invalid page or limit parameters", async () => {
    const request = new Request(
      "http://localhost:3000/api/events?page=0&limit=500",
    );
    const response = await GET(request);
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Validation failed.");
    expect(payload.errors?.page).toBeDefined();
    expect(payload.errors?.limit).toBeDefined();
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking database credentials on query failure", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://user:secret@internal-host:27017 failed"),
    );

    const request = new Request("http://localhost:3000/api/events");
    const response = await GET(request);
    const payload = (await response.json()) as EventsListResponse;

    expect(response.status).toBe(500);
    expect(payload.error).toBe("Unable to retrieve events at this time.");
    expect(payload.error).not.toContain("secret");
  });
});
