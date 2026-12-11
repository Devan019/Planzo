import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindById,
  mockFindOne,
  mockSave,
  mockCategoryFindById,
  mockCancelEventAndActiveBookings,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindById: vi.fn(),
  mockFindOne: vi.fn(),
  mockSave: vi.fn(),
  mockCategoryFindById: vi.fn(),
  mockCancelEventAndActiveBookings: vi.fn(),
}));

vi.mock("@/lib/events/cancellation-service", () => ({
  cancelEventAndActiveBookings: mockCancelEventAndActiveBookings,
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  EVENT_STATUSES: ["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"],
  Event: {
    findById: mockFindById,
    findOne: mockFindOne,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    findById: mockCategoryFindById,
  },
}));

import { PUT } from "@/app/api/events/[id]/route";

const EVENT_ID = "6758c0010000000000000010";
const OTHER_EVENT_ID = "6758c0010000000000000099";
const ORIGINAL_ORGANIZER_ID = "507f1f77bcf86cd799439011";
const NEW_ORGANIZER_ID = "507f1f77bcf86cd799439022";
const CATEGORY_ID = "6758c0010000000000000001";
const NEW_CATEGORY_ID = "6758c0010000000000000002";

interface StoredEventRecord {
  _id: { toString(): string };
  organizerId: { toString(): string } | string;
  categoryId: { toString(): string } | string;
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
  startDate: Date;
  endDate: Date;
  registrationStartDate: Date;
  registrationEndDate: Date;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
  createdAt: Date;
  updatedAt: Date;
  save: () => Promise<StoredEventRecord>;
}

interface UpdateEventResponseBody {
  event?: {
    id: string;
    organizerId: string;
    categoryId: string;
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
  };
  error?: string;
  errors?: Record<string, string>;
}

function createStoredEvent(
  overrides: Partial<Omit<StoredEventRecord, "save">> = {},
): StoredEventRecord {
  return {
    _id: { toString: () => EVENT_ID },
    organizerId: { toString: () => ORIGINAL_ORGANIZER_ID },
    categoryId: { toString: () => CATEGORY_ID },
    title: "Planzo Winter Summit",
    description: "Full-day developer conference.",
    eventCode: "WINTER-2026",
    eventType: "OFFLINE",
    status: "DRAFT",
    visibility: "PUBLIC",
    totalSpots: 100,
    availableSpots: 60,
    amount: 750,
    currency: "INR",
    startDate: new Date("2026-12-25T09:00:00.000Z"),
    endDate: new Date("2026-12-25T17:00:00.000Z"),
    registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
    registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
    venueName: "Planzo Hall",
    venueAddress: "123 MG Road",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    postalCode: "560001",
    createdAt: new Date("2026-12-10T12:00:00.000Z"),
    updatedAt: new Date("2026-12-10T12:00:00.000Z"),
    save: mockSave,
    ...overrides,
  };
}

function createPutRequest(eventId: string, body: unknown): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("PUT /api/events/:id", () => {
  let dbRecord: StoredEventRecord;

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindById.mockReset();
    mockFindOne.mockReset();
    mockSave.mockReset();
    mockCategoryFindById.mockReset();
    mockCancelEventAndActiveBookings.mockReset();

    dbRecord = createStoredEvent();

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
    mockFindOne.mockResolvedValue(null);
    mockFindById.mockImplementation(async (id: string) =>
      id === EVENT_ID ? dbRecord : null,
    );
    mockCategoryFindById.mockResolvedValue({
      _id: { toString: () => NEW_CATEGORY_ID },
      name: "Workshops",
      isActive: true,
    });

    mockSave.mockImplementation(async () => {
      dbRecord.updatedAt = new Date("2026-12-11T01:00:00.000Z");
      return dbRecord;
    });
  });

  it("allows an admin to update an existing event and preserves booked spots when increasing totalSpots", async () => {
    const response = await PUT(
      createPutRequest(EVENT_ID, {
        categoryId: NEW_CATEGORY_ID,
        title: "  Planzo Winter Summit Updated  ",
        description: "Updated developer conference agenda.",
        totalSpots: 120,
        amount: 950,
        currency: "INR",
        visibility: "PRIVATE",
        status: "PUBLISHED",
        startDate: "2026-12-26T09:00:00.000Z",
        endDate: "2026-12-26T18:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(200);
    // Original: totalSpots=100, availableSpots=60 (40 booked).
    // Increasing totalSpots by 20 must set availableSpots to 80, NOT reset to 120!
    expect(payload.event).toMatchObject({
      id: EVENT_ID,
      organizerId: ORIGINAL_ORGANIZER_ID,
      categoryId: NEW_CATEGORY_ID,
      title: "Planzo Winter Summit Updated",
      totalSpots: 120,
      availableSpots: 80,
      amount: 950,
      currency: "INR",
      visibility: "PRIVATE",
      status: "PUBLISHED",
    });
    expect(dbRecord.availableSpots).toBe(80);
  });

  it("rejects non-INR currencies with 400", async () => {
    const res = await PUT(
      createPutRequest(EVENT_ID, { currency: "USD" }),
      createContext(EVENT_ID),
    );
    const payload = (await res.json()) as UpdateEventResponseBody;
    expect(res.status).toBe(400);
    expect(payload.errors?.currency).toMatch(/INR/i);
  });

  it("returns 401 Unauthorized and 403 Forbidden appropriately", async () => {
    mockAuth.mockResolvedValueOnce(null);
    const unauth = await PUT(
      createPutRequest(EVENT_ID, { title: "Unauthorized" }),
      createContext(EVENT_ID),
    );
    expect(unauth.status).toBe(401);

    mockAuth.mockResolvedValueOnce({
      user: { id: "user_001", name: "User", email: "u@test.com", role: "user" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    const forbidden = await PUT(
      createPutRequest(EVENT_ID, { title: "Forbidden" }),
      createContext(EVENT_ID),
    );
    expect(forbidden.status).toBe(403);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 404 Not Found for missing events and 409 Conflict for duplicate eventCode", async () => {
    const missingId = "6758c0010000000000000404";
    const missingRes = await PUT(
      createPutRequest(missingId, { title: "Missing" }),
      createContext(missingId),
    );
    expect(missingRes.status).toBe(404);

    mockFindOne.mockResolvedValueOnce({
      _id: { toString: () => OTHER_EVENT_ID },
      eventCode: "TAKEN-2026",
    });
    const conflictRes = await PUT(
      createPutRequest(EVENT_ID, { eventCode: "taken-2026" }),
      createContext(EVENT_ID),
    );
    expect(conflictRes.status).toBe(409);
  });

  it("enforces conditional venue/online rules when switching eventType", async () => {
    // Switching OFFLINE -> ONLINE without onlineMeetingUrl must fail
    const switchOnlineNoUrl = await PUT(
      createPutRequest(EVENT_ID, { eventType: "ONLINE" }),
      createContext(EVENT_ID),
    );
    const payload = (await switchOnlineNoUrl.json()) as UpdateEventResponseBody;
    expect(switchOnlineNoUrl.status).toBe(400);
    expect(payload.errors?.onlineMeetingUrl).toBeDefined();

    // Switching ONLINE -> HYBRID without venue must fail
    dbRecord = createStoredEvent({
      eventType: "ONLINE",
      onlineMeetingUrl: "https://meet.planzo.test/room",
      venueName: undefined,
      venueAddress: undefined,
      city: undefined,
      state: undefined,
      country: undefined,
      postalCode: undefined,
    });
    const switchHybridNoVenue = await PUT(
      createPutRequest(EVENT_ID, { eventType: "HYBRID" }),
      createContext(EVENT_ID),
    );
    const hybridPayload =
      (await switchHybridNoVenue.json()) as UpdateEventResponseBody;
    expect(switchHybridNoVenue.status).toBe(400);
    expect(hybridPayload.errors?.venueName).toBeDefined();
  });

  it("enforces registration date ordering and event date ordering on partial updates", async () => {
    const invalidEventDate = await PUT(
      createPutRequest(EVENT_ID, { startDate: "2026-12-25T18:00:00.000Z" }),
      createContext(EVENT_ID),
    );
    expect(invalidEventDate.status).toBe(400);

    const invalidRegDate = await PUT(
      createPutRequest(EVENT_ID, {
        registrationEndDate: "2026-12-11T00:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    const regPayload = (await invalidRegDate.json()) as UpdateEventResponseBody;
    expect(invalidRegDate.status).toBe(400);
    expect(regPayload.errors?.registrationEndDate).toBeDefined();
  });

  it("rejects reducing totalSpots below booked spots and prevents modifying immutable fields", async () => {
    const tooSmallSpots = await PUT(
      createPutRequest(EVENT_ID, { totalSpots: 30 }),
      createContext(EVENT_ID),
    );
    expect(tooSmallSpots.status).toBe(400);

    const immutableAttempt = await PUT(
      createPutRequest(EVENT_ID, {
        id: "6758c0010000000000000888",
        organizerId: NEW_ORGANIZER_ID,
        title: "Partial Update Only",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await immutableAttempt.json()) as UpdateEventResponseBody;
    expect(immutableAttempt.status).toBe(200);
    expect(payload.event?.id).toBe(EVENT_ID);
    expect(payload.event?.organizerId).toBe(ORIGINAL_ORGANIZER_ID);
    expect(payload.event?.availableSpots).toBe(60);
  });

  it("handles database errors without leaking credentials", async () => {
    mockConnectToDatabase.mockRejectedValueOnce(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const res = await PUT(
      createPutRequest(EVENT_ID, { title: "DB Down" }),
      createContext(EVENT_ID),
    );
    const payload = (await res.json()) as UpdateEventResponseBody;
    expect(res.status).toBe(500);
    expect(payload.error).not.toContain("topsecret");
  });

  it("transactionally cancels active bookings/tickets when an admin changes status to CANCELLED without duplicating on repeat", async () => {
    const cancelledRecord = createStoredEvent({
      status: "CANCELLED",
      availableSpots: 100,
    });
    mockCancelEventAndActiveBookings.mockResolvedValueOnce({
      event: cancelledRecord,
      alreadyCancelled: false,
      cancelledBookingsCount: 2,
      cancelledTicketsCount: 3,
      restoredSeatsCount: 3,
    });

    const cancelRes = await PUT(
      createPutRequest(EVENT_ID, { status: "CANCELLED" }),
      createContext(EVENT_ID),
    );
    const cancelPayload = (await cancelRes.json()) as UpdateEventResponseBody & {
      cancellationSummary?: {
        cancelledBookingsCount: number;
        cancelledTicketsCount: number;
      };
    };

    expect(cancelRes.status).toBe(200);
    expect(cancelPayload.event?.status).toBe("CANCELLED");
    expect(cancelPayload.cancellationSummary).toEqual({
      cancelledBookingsCount: 2,
      cancelledTicketsCount: 3,
    });
    expect(mockCancelEventAndActiveBookings).toHaveBeenCalledTimes(1);

    // Repeating CANCELLED on an already-cancelled event must not trigger duplicate booking cancellation
    dbRecord = cancelledRecord;
    const repeatRes = await PUT(
      createPutRequest(EVENT_ID, { status: "CANCELLED" }),
      createContext(EVENT_ID),
    );
    expect(repeatRes.status).toBe(200);
    expect(mockCancelEventAndActiveBookings).toHaveBeenCalledTimes(1);
  });
});
