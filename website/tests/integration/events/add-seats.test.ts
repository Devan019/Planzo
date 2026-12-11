import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockEventFindById,
  mockEventFindByIdAndUpdate,
  mockEventFindOneAndUpdate,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindByIdAndUpdate: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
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
    findById: mockEventFindById,
    findByIdAndUpdate: mockEventFindByIdAndUpdate,
    findOneAndUpdate: mockEventFindOneAndUpdate,
  },
}));

import { POST } from "@/app/api/events/[id]/add-seats/route";

const EVENT_ID = "6758c0010000000000000010";
const MISSING_EVENT_ID = "6758c0010000000000000404";
const ORGANIZER_ID = "507f1f77bcf86cd799439011";
const CATEGORY_ID = "6758c0010000000000000001";

interface StoredEvent {
  _id: { toString(): string };
  organizerId: { toString(): string };
  categoryId: { toString(): string };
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
  createdAt: Date;
  updatedAt: Date;
  save: () => Promise<StoredEvent>;
}

interface StoredBooking {
  id: string;
  userId: string;
  eventId: string;
  totalTickets: number;
  totalAmount: number;
  status: string;
}

interface StoredTicket {
  id: string;
  bookingId: string;
  eventId: string;
  userId: string;
  ticketCode: string;
  status: string;
}

interface AddSeatsResponseBody {
  event?: {
    id: string;
    totalSpots: number;
    availableSpots: number;
  };
  message?: string;
  error?: string;
  errors?: Record<string, string>;
}

function createAddSeatsRequest(eventId: string, body: unknown): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}/add-seats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("POST /api/events/:id/add-seats", () => {
  let eventsStore: Map<string, StoredEvent>;
  let bookingsSnapshot: StoredBooking[];
  let ticketsSnapshot: StoredTicket[];

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockEventFindById.mockReset();
    mockEventFindByIdAndUpdate.mockReset();
    mockEventFindOneAndUpdate.mockReset();

    eventsStore = new Map();
    const initialEvent: StoredEvent = {
      _id: { toString: () => EVENT_ID },
      organizerId: { toString: () => ORGANIZER_ID },
      categoryId: { toString: () => CATEGORY_ID },
      title: "Planzo Winter Summit",
      description: "Flagship engineering conference.",
      eventCode: "EVT-2026-WIN001",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 100,
      availableSpots: 60,
      amount: 500,
      currency: "INR",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
      registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
      registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
      createdAt: new Date("2026-12-10T00:00:00.000Z"),
      updatedAt: new Date("2026-12-10T00:00:00.000Z"),
      save: async () => {
        initialEvent.updatedAt = new Date();
        eventsStore.set(EVENT_ID, initialEvent);
        return initialEvent;
      },
    };
    eventsStore.set(EVENT_ID, initialEvent);

    bookingsSnapshot = [
      {
        id: "booking_001",
        userId: "user_001",
        eventId: EVENT_ID,
        totalTickets: 40,
        totalAmount: 20000,
        status: "PENDING",
      },
    ];
    ticketsSnapshot = [
      {
        id: "ticket_001",
        bookingId: "booking_001",
        eventId: EVENT_ID,
        userId: "user_001",
        ticketCode: "TKT-2026-AAAA1111",
        status: "PENDING",
      },
    ];

    mockAuth.mockResolvedValue({
      user: {
        id: "admin_001",
        name: "Admin User",
        email: "admin@planzo.in",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});

    mockEventFindById.mockImplementation(async (id: string) => {
      const record = eventsStore.get(id);
      if (!record) return null;
      return {
        ...record,
        save: async () => {
          eventsStore.set(id, { ...record, updatedAt: new Date() });
          return eventsStore.get(id)!;
        },
      };
    });

    const applyAtomicUpdate = async (
      id: string,
      update: Record<string, unknown>,
    ): Promise<StoredEvent | null> => {
      const existing = eventsStore.get(id);
      if (!existing) return null;

      const inc = (update.$inc ?? {}) as Record<string, number>;
      if (typeof inc.totalSpots === "number") {
        existing.totalSpots += inc.totalSpots;
      }
      if (typeof inc.availableSpots === "number") {
        existing.availableSpots += inc.availableSpots;
      }

      const set = (update.$set ?? {}) as Record<string, unknown>;
      if (typeof set.totalSpots === "number") {
        existing.totalSpots = set.totalSpots;
      }
      if (typeof set.availableSpots === "number") {
        existing.availableSpots = set.availableSpots;
      }
      existing.updatedAt = new Date();
      return existing;
    };

    mockEventFindByIdAndUpdate.mockImplementation(
      async (id: string, update: Record<string, unknown>) =>
        applyAtomicUpdate(id, update),
    );
    mockEventFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const id =
          typeof filter._id === "string"
            ? filter._id
            : String(filter._id ?? "");
        return applyAtomicUpdate(id, update);
      },
    );
  });

  it("1 & 2. Successfully adds seats to an existing event, increases availableSpots by exact quantity, and returns 200 OK", async () => {
    const response = await POST(
      createAddSeatsRequest(EVENT_ID, { seats: 50 }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as AddSeatsResponseBody;

    expect(response.status).toBe(200);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(payload.event).toBeDefined();
    expect(payload.event?.availableSpots).toBe(110);
    expect(payload.event?.totalSpots).toBe(150);

    const stored = eventsStore.get(EVENT_ID);
    expect(stored?.availableSpots).toBe(110);
    expect(stored?.totalSpots).toBe(150);
  });

  it("3 & 9. Rejects missing, zero, negative, decimal, non-numeric seat values, malformed JSON, and invalid event IDs without changing availableSpots", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { seats: 0 },
      { seats: -10 },
      { seats: 5.5 },
      { seats: "50" },
      { seats: null },
    ];

    for (const body of invalidPayloads) {
      const response = await POST(
        createAddSeatsRequest(EVENT_ID, body),
        createContext(EVENT_ID),
      );
      const payload = (await response.json()) as AddSeatsResponseBody;

      expect(response.status).toBe(400);
      expect(payload.error).toBeDefined();
    }

    const malformedReq = new Request(
      `http://localhost:3000/api/events/${EVENT_ID}/add-seats`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      },
    );
    expect(
      (await POST(malformedReq, createContext(EVENT_ID))).status,
    ).toBe(400);

    expect(
      (
        await POST(
          createAddSeatsRequest("not-an-object-id", { seats: 10 }),
          createContext("not-an-object-id"),
        )
      ).status,
    ).toBe(400);

    const stored = eventsStore.get(EVENT_ID);
    expect(stored?.availableSpots).toBe(60);
    expect(stored?.totalSpots).toBe(100);
  });

  it("4. Returns 404 Not Found when the event does not exist", async () => {
    const response = await POST(
      createAddSeatsRequest(MISSING_EVENT_ID, { seats: 20 }),
      createContext(MISSING_EVENT_ID),
    );
    const payload = (await response.json()) as AddSeatsResponseBody;

    expect(response.status).toBe(404);
    expect(payload.error).toMatch(/not found/i);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(60);
  });

  it("5. Returns 401 Unauthorized when user is unauthenticated without touching the database", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await POST(
      createAddSeatsRequest(EVENT_ID, { seats: 25 }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as AddSeatsResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(60);
  });

  it("6 & 7. Returns 403 Forbidden for non-admin and regular users without modifying seats", async () => {
    for (const nonAdminRole of ["user", "organizer"]) {
      mockAuth.mockResolvedValueOnce({
        user: {
          id: "user_001",
          name: "Regular User",
          email: "user@planzo.in",
          role: nonAdminRole,
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      const response = await POST(
        createAddSeatsRequest(EVENT_ID, { seats: 25 }),
        createContext(EVENT_ID),
      );
      const payload = (await response.json()) as AddSeatsResponseBody;

      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/admin|forbidden/i);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(60);
    }
  });

  it("8. Leaves existing bookings and tickets completely unchanged when adding seats", async () => {
    const beforeBookings = JSON.stringify(bookingsSnapshot);
    const beforeTickets = JSON.stringify(ticketsSnapshot);

    const response = await POST(
      createAddSeatsRequest(EVENT_ID, { seats: 30 }),
      createContext(EVENT_ID),
    );

    expect(response.status).toBe(200);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(90);
    expect(eventsStore.get(EVENT_ID)?.totalSpots).toBe(130);
    expect(JSON.stringify(bookingsSnapshot)).toBe(beforeBookings);
    expect(JSON.stringify(ticketsSnapshot)).toBe(beforeTickets);
  });

  it("10. Handles concurrent seat additions atomically without lost updates", async () => {
    const [resA, resB] = await Promise.all([
      POST(
        createAddSeatsRequest(EVENT_ID, { seats: 25 }),
        createContext(EVENT_ID),
      ),
      POST(
        createAddSeatsRequest(EVENT_ID, { seats: 35 }),
        createContext(EVENT_ID),
      ),
    ]);

    expect(resA.status).toBe(200);
    expect(resB.status).toBe(200);

    // 60 + 25 + 35 = 120 availableSpots; 100 + 25 + 35 = 160 totalSpots (40 booked preserved)
    const stored = eventsStore.get(EVENT_ID);
    expect(stored?.availableSpots).toBe(120);
    expect(stored?.totalSpots).toBe(160);
  });

  it("11. Rejects adding seats to CANCELLED or COMPLETED events without modifying spots", async () => {
    const target = eventsStore.get(EVENT_ID)!;
    target.status = "CANCELLED";

    const cancelledRes = await POST(
      createAddSeatsRequest(EVENT_ID, { seats: 10 }),
      createContext(EVENT_ID),
    );
    expect(cancelledRes.status).toBe(400);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(60);

    target.status = "COMPLETED";
    const completedRes = await POST(
      createAddSeatsRequest(EVENT_ID, { seats: 10 }),
      createContext(EVENT_ID),
    );
    expect(completedRes.status).toBe(400);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(60);
  });
});
