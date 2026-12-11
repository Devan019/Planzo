import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockAuth, mockConnectToDatabase, mockFindById, mockPopulate, mockLean } =
  vi.hoisted(() => ({
    mockAuth: vi.fn(),
    mockConnectToDatabase: vi.fn(),
    mockFindById: vi.fn(),
    mockPopulate: vi.fn(),
    mockLean: vi.fn(),
  }));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    findById: mockFindById,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {},
}));

import { GET } from "@/app/api/events/[id]/route";

const EVENT_ID = "6758c0010000000000000010";
const CATEGORY_ID = "6758c0010000000000000001";

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("GET /api/events/:id", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindById.mockReset();
    mockPopulate.mockReset();
    mockLean.mockReset();

    mockConnectToDatabase.mockResolvedValue({});
    mockPopulate.mockReturnValue({ lean: mockLean });
    mockFindById.mockReturnValue({ populate: mockPopulate });
  });

  it("returns 200 for a PUBLISHED PUBLIC event even without authentication", async () => {
    mockAuth.mockResolvedValue(null);
    mockLean.mockResolvedValue({
      _id: { toString: () => EVENT_ID },
      organizerId: { toString: () => "org_1" },
      categoryId: {
        _id: { toString: () => CATEGORY_ID },
        name: "Technology",
        isActive: true,
      },
      title: "Public Summit",
      description: "Open to everyone.",
      eventCode: "PUB-2026",
      eventType: "ONLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 100,
      availableSpots: 80,
      amount: 0,
      currency: "INR",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
      onlineMeetingUrl: "https://meet.planzo.test/pub",
    });

    const response = await GET(
      new Request(`http://localhost:3000/api/events/${EVENT_ID}`),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as { event?: { id: string; title: string } };

    expect(response.status).toBe(200);
    expect(payload.event).toMatchObject({
      id: EVENT_ID,
      title: "Public Summit",
    });
  });

  it("protects PRIVATE or DRAFT events (401 unauthenticated, 403 non-admin, 200 admin)", async () => {
    mockLean.mockResolvedValue({
      _id: { toString: () => EVENT_ID },
      organizerId: { toString: () => "org_1" },
      categoryId: CATEGORY_ID,
      title: "Private Draft Event",
      description: "Admin only.",
      eventCode: "PRIV-2026",
      eventType: "ONLINE",
      status: "PUBLISHED",
      visibility: "PRIVATE",
      totalSpots: 50,
      availableSpots: 50,
      amount: 100,
      currency: "INR",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
      onlineMeetingUrl: "https://meet.planzo.test/priv",
    });

    mockAuth.mockResolvedValueOnce(null);
    const unauthRes = await GET(
      new Request(`http://localhost:3000/api/events/${EVENT_ID}`),
      createContext(EVENT_ID),
    );
    expect(unauthRes.status).toBe(401);

    mockAuth.mockResolvedValueOnce({
      user: { id: "user_1", name: "User", email: "u@test.com", role: "user" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const forbiddenRes = await GET(
      new Request(`http://localhost:3000/api/events/${EVENT_ID}`),
      createContext(EVENT_ID),
    );
    expect(forbiddenRes.status).toBe(403);

    mockAuth.mockResolvedValueOnce({
      user: { id: "admin_1", name: "Admin", email: "a@test.com", role: "admin" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const adminRes = await GET(
      new Request(`http://localhost:3000/api/events/${EVENT_ID}`),
      createContext(EVENT_ID),
    );
    expect(adminRes.status).toBe(200);
  });

  it("returns 400 on invalid ID and 404 when event does not exist", async () => {
    const invalidRes = await GET(
      new Request("http://localhost:3000/api/events/not-valid"),
      createContext("not-valid"),
    );
    expect(invalidRes.status).toBe(400);

    mockLean.mockResolvedValueOnce(null);
    const missingRes = await GET(
      new Request(`http://localhost:3000/api/events/${EVENT_ID}`),
      createContext(EVENT_ID),
    );
    expect(missingRes.status).toBe(404);
  });
});
