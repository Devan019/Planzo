import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFind,
  mockPopulate,
  mockSort,
  mockSkip,
  mockLimit,
  mockLean,
  mockCountDocuments,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFind: vi.fn(),
  mockPopulate: vi.fn(),
  mockSort: vi.fn(),
  mockSkip: vi.fn(),
  mockLimit: vi.fn(),
  mockLean: vi.fn(),
  mockCountDocuments: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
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
  EventCategory: {},
}));

import { GET } from "@/app/api/events/organize/route";

interface OrganizeEventsResponse {
  events?: Array<{
    id: string;
    organizerId: string;
    categoryId: string;
    title: string;
    eventCode: string;
    status: string;
    visibility: string;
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

describe("GET /api/events/organize", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFind.mockReset();
    mockPopulate.mockReset();
    mockSort.mockReset();
    mockSkip.mockReset();
    mockLimit.mockReset();
    mockLean.mockReset();
    mockCountDocuments.mockReset();

    mockAuth.mockResolvedValue({
      user: {
        id: "admin_001",
        name: "Admin User",
        email: "admin@planzo.test",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});
    mockLean.mockResolvedValue([]);
    mockLimit.mockReturnValue({ lean: mockLean });
    mockSkip.mockReturnValue({ limit: mockLimit });
    mockSort.mockReturnValue({ skip: mockSkip });
    mockPopulate.mockReturnValue({ sort: mockSort });
    mockFind.mockReturnValue({ populate: mockPopulate });
    mockCountDocuments.mockResolvedValue(0);
  });

  it("returns 401 Unauthorized when unauthenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const response = await GET(
      new Request("http://localhost:3000/api/events/organize"),
    );

    expect(response.status).toBe(401);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 403 Forbidden for non-admin users", async () => {
    for (const role of ["user", "organizer"]) {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_1",
          name: "User",
          email: "user@planzo.test",
          role,
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      const response = await GET(
        new Request("http://localhost:3000/api/events/organize"),
      );

      expect(response.status).toBe(403);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
    }
  });

  it("retrieves all events owned by the authenticated organizer across statuses and visibilities", async () => {
    mockLean.mockResolvedValue([
      {
        _id: { toString: () => "evt_org_1" },
        organizerId: { toString: () => "admin_001" },
        categoryId: {
          _id: { toString: () => "cat_1" },
          name: "Technology",
          isActive: true,
        },
        title: "Organizer Draft Event",
        description: "Draft description.",
        eventType: "ONLINE",
        totalSpots: 100,
        availableSpots: 100,
        amount: 50,
        currency: "INR",
        eventCode: "EVT-2026-ORG001",
        status: "DRAFT",
        visibility: "PRIVATE",
        startDate: new Date("2026-12-28T09:00:00.000Z"),
        endDate: new Date("2026-12-28T17:00:00.000Z"),
        registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
        registrationEndDate: new Date("2026-12-27T23:59:59.000Z"),
      },
    ]);
    mockCountDocuments.mockResolvedValue(1);

    const response = await GET(
      new Request("http://localhost:3000/api/events/organize?page=1&limit=10"),
    );
    const payload = (await response.json()) as OrganizeEventsResponse;

    expect(response.status).toBe(200);
    expect(mockFind).toHaveBeenCalledWith({ organizerId: "admin_001" });
    expect(mockSort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(payload.events).toHaveLength(1);
    expect(payload.events?.[0]).toMatchObject({
      id: "evt_org_1",
      organizerId: "admin_001",
      categoryId: "cat_1",
      status: "DRAFT",
      visibility: "PRIVATE",
    });
  });

  it("supports filtering organizer events by status", async () => {
    const response = await GET(
      new Request(
        "http://localhost:3000/api/events/organize?status=PUBLISHED&page=2&limit=5",
      ),
    );

    expect(response.status).toBe(200);
    expect(mockFind).toHaveBeenCalledWith({
      organizerId: "admin_001",
      status: "PUBLISHED",
    });
    expect(mockSkip).toHaveBeenCalledWith(5);
    expect(mockLimit).toHaveBeenCalledWith(5);
  });

  it("returns 400 Bad Request on invalid status or pagination parameters", async () => {
    const response = await GET(
      new Request(
        "http://localhost:3000/api/events/organize?status=ARCHIVED&page=0",
      ),
    );
    const payload = (await response.json()) as OrganizeEventsResponse;

    expect(response.status).toBe(400);
    expect(payload.errors?.status).toBeDefined();
    expect(payload.errors?.page).toBeDefined();
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking internal details when database fails", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://user:secret@host:27017 failed"),
    );

    const response = await GET(
      new Request("http://localhost:3000/api/events/organize"),
    );
    const payload = (await response.json()) as OrganizeEventsResponse;

    expect(response.status).toBe(500);
    expect(payload.error).toBe(
      "Unable to retrieve organizer events at this time.",
    );
  });
});
