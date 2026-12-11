import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
  mockCategoryFindById,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindOne: vi.fn(),
  mockCreate: vi.fn(),
  mockCategoryFindById: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    findOne: mockFindOne,
    create: mockCreate,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    findById: mockCategoryFindById,
  },
}));

import { POST } from "@/app/api/events/route";

const CATEGORY_ID = "6758c0010000000000000001";

interface EventResponseBody {
  event?: {
    id: string;
    organizerId: string;
    categoryId: string;
    category?: { id: string; name: string; isActive: boolean };
    title: string;
    description: string;
    eventCode: string;
    eventType: string;
    status: string;
    visibility: string;
    totalSpots: number;
    availableSpots: number;
    amount: number;
    currency: string;
    startDate: string;
    endDate: string;
    registrationStartDate: string;
    registrationEndDate: string;
    venueName?: string;
    onlineMeetingUrl?: string;
  };
  error?: string;
  errors?: Record<string, string>;
}

const VALID_OFFLINE_EVENT_BODY = {
  categoryId: CATEGORY_ID,
  title: "Planzo Winter Summit",
  description: "Full-day developer conference.",
  eventType: "OFFLINE",
  visibility: "PUBLIC",
  totalSpots: 120,
  amount: 750,
  currency: "INR",
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  venueName: "Planzo Convention Hall",
  venueAddress: "123 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  country: "India",
  postalCode: "560001",
};

function createJsonRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/events", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindOne.mockReset();
    mockCreate.mockReset();
    mockCategoryFindById.mockReset();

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
    mockCategoryFindById.mockResolvedValue({
      _id: { toString: () => CATEGORY_ID },
      name: "Technology",
      isActive: true,
    });
  });

  it("returns 401 Unauthorized when user is not authenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const response = await POST(createJsonRequest(VALID_OFFLINE_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 403 Forbidden when authenticated user is not an admin", async () => {
    for (const nonAdminRole of ["user", "organizer"]) {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_001",
          name: "Regular User",
          email: "user@planzo.test",
          role: nonAdminRole,
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      const response = await POST(createJsonRequest(VALID_OFFLINE_EVENT_BODY));
      const payload = (await response.json()) as EventResponseBody;

      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/admin|forbidden/i);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    }
  });

  it("creates an event deriving organizerId strictly from session and auto-generating unique eventCode", async () => {
    mockFindOne.mockResolvedValue(null);
    mockCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "6758c0010000000000000001" },
      ...doc,
      createdAt: new Date("2026-12-11T00:00:00.000Z"),
      updatedAt: new Date("2026-12-11T00:00:00.000Z"),
    }));

    const response = await POST(
      createJsonRequest({
        ...VALID_OFFLINE_EVENT_BODY,
        id: "spoofed_id",
        organizerId: "spoofed_organizer_999",
        availableSpots: 5,
        status: "PUBLISHED",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(201);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizerId: "admin_001",
        categoryId: CATEGORY_ID,
        eventCode: expect.stringMatching(/^EVT-2026-[A-Z0-9]{6}$/),
        eventType: "OFFLINE",
        status: "DRAFT",
        visibility: "PUBLIC",
        totalSpots: 120,
        availableSpots: 120,
        amount: 750,
        currency: "INR",
      }),
    );

    expect(payload.event).toMatchObject({
      id: "6758c0010000000000000001",
      organizerId: "admin_001",
      categoryId: CATEGORY_ID,
      category: { id: CATEGORY_ID, name: "Technology", isActive: true },
      status: "DRAFT",
      visibility: "PUBLIC",
      availableSpots: 120,
      currency: "INR",
      venueName: "Planzo Convention Hall",
    });
  });

  it("creates an ONLINE event with onlineMeetingUrl and free amount = 0", async () => {
    mockFindOne.mockResolvedValue(null);
    mockCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "6758c0010000000000000002" },
      ...doc,
    }));

    const response = await POST(
      createJsonRequest({
        categoryId: CATEGORY_ID,
        title: "Free Online Webinar",
        description: "Open community stream.",
        eventType: "ONLINE",
        visibility: "PRIVATE",
        totalSpots: 50,
        amount: 0,
        startDate: "2026-12-25T09:00:00.000Z",
        endDate: "2026-12-25T11:00:00.000Z",
        registrationStartDate: "2026-12-12T00:00:00.000Z",
        registrationEndDate: "2026-12-24T23:59:59.000Z",
        onlineMeetingUrl: "https://meet.planzo.test/webinar",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(201);
    expect(payload.event?.amount).toBe(0);
    expect(payload.event?.currency).toBe("INR");
    expect(payload.event?.visibility).toBe("PRIVATE");
    expect(payload.event?.onlineMeetingUrl).toBe(
      "https://meet.planzo.test/webinar",
    );
  });

  it("rejects non-existent or inactive categories with 400", async () => {
    mockCategoryFindById.mockResolvedValueOnce(null);
    const missingCatRes = await POST(
      createJsonRequest(VALID_OFFLINE_EVENT_BODY),
    );
    const missingCatPayload = (await missingCatRes.json()) as EventResponseBody;
    expect(missingCatRes.status).toBe(400);
    expect(missingCatPayload.errors?.categoryId).toMatch(/does not exist/i);

    mockCategoryFindById.mockResolvedValueOnce({
      _id: { toString: () => CATEGORY_ID },
      name: "Archived",
      isActive: false,
    });
    const inactiveCatRes = await POST(
      createJsonRequest(VALID_OFFLINE_EVENT_BODY),
    );
    const inactiveCatPayload =
      (await inactiveCatRes.json()) as EventResponseBody;
    expect(inactiveCatRes.status).toBe(400);
    expect(inactiveCatPayload.errors?.categoryId).toMatch(/inactive/i);
  });

  it("returns 409 Conflict when eventCode already exists or MongoDB raises 11000", async () => {
    mockFindOne.mockResolvedValueOnce({
      _id: { toString: () => "existing_event" },
      eventCode: "WINTER-2026",
    });

    const response = await POST(
      createJsonRequest({
        ...VALID_OFFLINE_EVENT_BODY,
        eventCode: "winter-2026",
      }),
    );
    expect(response.status).toBe(409);

    mockFindOne.mockResolvedValue(null);
    mockCreate.mockRejectedValueOnce(
      Object.assign(new Error("E11000 duplicate key"), { code: 11000 }),
    );
    const duplicateKeyRes = await POST(
      createJsonRequest(VALID_OFFLINE_EVENT_BODY),
    );
    expect(duplicateKeyRes.status).toBe(409);
  });

  it("returns 400 Bad Request on malformed JSON, invalid dates, and missing conditional fields", async () => {
    const badJsonReq = new Request("http://localhost:3000/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });
    expect((await POST(badJsonReq)).status).toBe(400);

    const invalidPayloadRes = await POST(
      createJsonRequest({
        categoryId: "invalid-id",
        title: "",
        description: "",
        eventType: "ONLINE",
        totalSpots: 0,
        amount: -10,
        currency: "USD",
        startDate: "2026-12-25T17:00:00.000Z",
        endDate: "2026-12-25T09:00:00.000Z",
        registrationStartDate: "2026-12-20T17:00:00.000Z",
        registrationEndDate: "2026-12-20T09:00:00.000Z",
      }),
    );
    const payload = (await invalidPayloadRes.json()) as EventResponseBody;

    expect(invalidPayloadRes.status).toBe(400);
    expect(payload.errors).toMatchObject({
      categoryId: expect.any(String),
      title: expect.any(String),
      description: expect.any(String),
      totalSpots: expect.any(String),
      amount: expect.any(String),
      currency: expect.stringMatching(/INR/i),
      endDate: expect.any(String),
      registrationEndDate: expect.any(String),
      onlineMeetingUrl: expect.any(String),
    });
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 500 without leaking internal error details when database fails", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const response = await POST(createJsonRequest(VALID_OFFLINE_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(500);
    expect(payload.error).toBeDefined();
    expect(payload.error).not.toContain("topsecret");
    expect(payload.error).not.toContain("mongodb://");
  });
});
