import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";

const {
  mockAuth,
  mockConnectToDatabase,
  mockEventFindOne,
  mockEventCreate,
  mockCategoryFindById,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockEventFindOne: vi.fn(),
  mockEventCreate: vi.fn(),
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
    findOne: mockEventFindOne,
    create: mockEventCreate,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    findById: mockCategoryFindById,
  },
}));

import { POST } from "@/app/api/events/route";

const CATEGORY_ID = "6758c0010000000000000001";
const ADMIN_ID = "6758c0010000000000000900";

const BASE_ONLINE_PAYLOAD = {
  categoryId: CATEGORY_ID,
  title: "AI Engineering Online Conference",
  description: "Deep dive into tool calling and validation.",
  eventType: "ONLINE",
  totalSpots: 120,
  amount: 0,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/ai-conf",
};

const BASE_OFFLINE_PAYLOAD = {
  categoryId: CATEGORY_ID,
  title: "AI Builders Offline Summit",
  description: "Full-day in-person workshop.",
  eventType: "OFFLINE",
  totalSpots: 80,
  amount: 999,
  startDate: "2026-12-26T09:00:00.000Z",
  endDate: "2026-12-26T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-25T23:59:59.000Z",
  venueName: "Planzo Convention Center",
  venueAddress: "123 MG Road",
  city: "Bengaluru",
  state: "Karnataka",
  country: "India",
  postalCode: "560001",
};

const BASE_HYBRID_PAYLOAD = {
  ...BASE_OFFLINE_PAYLOAD,
  eventType: "HYBRID",
  onlineMeetingUrl: "https://meet.planzo.test/hybrid-conf",
};

function createJsonRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/events — AI Admin Assistant event creation contract (integration)", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockEventFindOne.mockReset();
    mockEventCreate.mockReset();
    mockCategoryFindById.mockReset();

    mockAuth.mockResolvedValue({
      user: {
        id: ADMIN_ID,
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
    mockEventFindOne.mockResolvedValue(null);
    mockEventCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "6758c0010000000000000777" },
      ...doc,
      createdAt: new Date("2026-12-11T10:00:00.000Z"),
      updatedAt: new Date("2026-12-11T10:00:00.000Z"),
    }));
  });

  it("initializes backend-derived fields and prevents client/LLM overrides of organizerId, eventCode, status, visibility, currency, and timestamps", async () => {
    const response = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        organizerId: "spoofed-organizer-id",
        eventCode: "LLM-SPOOFED-999",
        status: "PUBLISHED",
        visibility: "PRIVATE",
        currency: "USD",
        createdAt: "2020-01-01T00:00:00.000Z",
        updatedAt: "2020-01-01T00:00:00.000Z",
      }),
    );

    expect(response.status).toBe(201);
    expect(mockEventCreate).toHaveBeenCalledTimes(1);

    const createPayload = mockEventCreate.mock.calls[0]?.[0] as Record<
      string,
      unknown
    >;
    expect(createPayload).toMatchObject({
      organizerId: ADMIN_ID,
      eventCode: expect.stringMatching(/^EVT-2026-[A-Z0-9]{6}$/),
      status: "DRAFT",
      visibility: "PUBLIC",
      totalSpots: 120,
      availableSpots: 120,
      amount: 0,
      currency: DEFAULT_CURRENCY,
    });
    expect(createPayload.eventCode).not.toBe("LLM-SPOOFED-999");

    const payload = (await response.json()) as {
      event?: Record<string, unknown>;
    };
    expect(payload.event?.createdAt).toBe("2026-12-11T10:00:00.000Z");
    expect(payload.event?.updatedAt).toBe("2026-12-11T10:00:00.000Z");
  });

  it("creates HYBRID events with both venue fields and onlineMeetingUrl, and rejects HYBRID events missing onlineMeetingUrl", async () => {
    const validHybridRes = await POST(createJsonRequest(BASE_HYBRID_PAYLOAD));
    expect(validHybridRes.status).toBe(201);

    const invalidHybridPayload = { ...BASE_HYBRID_PAYLOAD } as Record<
      string,
      unknown
    >;
    delete invalidHybridPayload.onlineMeetingUrl;

    const invalidHybridRes = await POST(createJsonRequest(invalidHybridPayload));
    expect(invalidHybridRes.status).toBe(400);
    const errorPayload = (await invalidHybridRes.json()) as {
      errors?: Record<string, string>;
    };
    expect(errorPayload.errors?.onlineMeetingUrl).toBeDefined();
  });

  it("rejects availableSpots when supplied directly by admin/LLM", async () => {
    const response = await POST(
      createJsonRequest({
        ...BASE_OFFLINE_PAYLOAD,
        availableSpots: 10,
      }),
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as {
      errors?: Record<string, string>;
    };
    expect(payload.errors?.availableSpots).toBeDefined();
    expect(mockEventCreate).not.toHaveBeenCalled();
  });

  it("rejects registration dates that extend past the event start or end dates", async () => {
    const response = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        startDate: "2026-12-20T09:00:00.000Z",
        endDate: "2026-12-20T17:00:00.000Z",
        registrationStartDate: "2026-12-21T00:00:00.000Z",
        registrationEndDate: "2026-12-22T00:00:00.000Z",
      }),
    );

    expect(response.status).toBe(400);
    const payload = (await response.json()) as {
      errors?: Record<string, string>;
    };
    expect(
      payload.errors?.registrationEndDate ??
        payload.errors?.registrationStartDate,
    ).toBeDefined();
    expect(mockEventCreate).not.toHaveBeenCalled();
  });

  it("preserves optional bannerImage, termsAndConditions, and cancellationPolicy when provided and allows omitting them", async () => {
    const minimalRes = await POST(createJsonRequest(BASE_OFFLINE_PAYLOAD));
    expect(minimalRes.status).toBe(201);

    const fullRes = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        bannerImage: "https://cdn.planzo.test/banners/ai.png",
        termsAndConditions: "Adhere to code of conduct.",
        cancellationPolicy: "Full refund before Dec 20.",
      }),
    );
    expect(fullRes.status).toBe(201);
    const fullBody = (await fullRes.json()) as {
      event?: Record<string, unknown>;
    };
    expect(fullBody.event).toMatchObject({
      bannerImage: "https://cdn.planzo.test/banners/ai.png",
      termsAndConditions: "Adhere to code of conduct.",
      cancellationPolicy: "Full refund before Dec 20.",
    });
  });

  it("rejects fractional totalSpots and negative amount while accepting free events with amount = 0", async () => {
    const fractionalRes = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        totalSpots: 25.5,
      }),
    );
    expect(fractionalRes.status).toBe(400);

    const negativeRes = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        amount: -50,
      }),
    );
    expect(negativeRes.status).toBe(400);

    const freeRes = await POST(
      createJsonRequest({
        ...BASE_ONLINE_PAYLOAD,
        amount: 0,
      }),
    );
    expect(freeRes.status).toBe(201);
  });
});
