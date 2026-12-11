import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockStartSession,
  mockEventFindById,
  mockEventFindOneAndUpdate,
  mockBookingCreate,
  mockTicketCreate,
  mockTicketInsertMany,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockStartSession: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
  mockBookingCreate: vi.fn(),
  mockTicketCreate: vi.fn(),
  mockTicketInsertMany: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("mongoose", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mongoose")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      startSession: mockStartSession,
    },
    startSession: mockStartSession,
  };
});

vi.mock("@/models/event", () => ({
  EVENT_STATUSES: ["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"],
  Event: {
    findById: mockEventFindById,
    findOneAndUpdate: mockEventFindOneAndUpdate,
  },
}));

vi.mock("@/models/booking", () => ({
  Booking: {
    create: mockBookingCreate,
  },
}));

vi.mock("@/models/ticket", () => ({
  Ticket: {
    create: mockTicketCreate,
    insertMany: mockTicketInsertMany,
  },
}));

import { POST } from "@/app/api/events/[id]/book/route";

const EVENT_ID = "6758c0010000000000000010";
const MISSING_EVENT_ID = "6758c0010000000000000404";
const USER_ID = "6758c0010000000000000101";
const SECOND_USER_ID = "6758c0010000000000000102";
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
  save: () => Promise<StoredEvent>;
}

interface StoredBooking {
  _id: { toString(): string };
  userId: { toString(): string } | string;
  eventId: { toString(): string } | string;
  ticketsCount?: number;
  quantity?: number;
  totalAmount?: number;
  status?: string;
}

interface StoredTicket {
  _id: { toString(): string };
  bookingId: { toString(): string } | string;
  eventId: { toString(): string } | string;
  userId: { toString(): string } | string;
  ticketCode: string;
  status?: string;
}

interface BookResponseBody {
  booking?: {
    id: string;
    userId: string;
    eventId: string;
    quantity?: number;
    ticketsCount?: number;
    totalAmount?: number;
    status?: string;
  };
  tickets?: Array<{
    id: string;
    bookingId: string;
    eventId: string;
    userId: string;
    ticketCode: string;
  }>;
  event?: {
    id: string;
    availableSpots: number;
    totalSpots: number;
  };
  error?: string;
  errors?: Record<string, string>;
}

function createBookRequest(eventId: string, body: unknown): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function buildAttendees(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    name: `Attendee ${index + 1}`,
    email: `attendee${index + 1}@planzo.in`,
    contactNo: `987654321${index}`,
  }));
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function makeObjectIdHex(index: number): string {
  return `6758c002000000000000${String(index).padStart(4, "0")}`;
}

describe("POST /api/events/:id/book", () => {
  let eventsStore: Map<string, StoredEvent>;
  let bookingsStore: Map<string, StoredBooking>;
  let ticketsStore: Map<string, StoredTicket>;
  let idCounter: number;

  function createSessionMock() {
    const undoActions: Array<() => void> = [];
    let active = false;

    const session = {
      __recordUndo: (fn: () => void) => {
        if (active) {
          undoActions.push(fn);
        }
      },
      inTransaction: () => active,
      startTransaction: () => {
        active = true;
      },
      commitTransaction: async () => {
        undoActions.length = 0;
        active = false;
      },
      abortTransaction: async () => {
        while (undoActions.length > 0) {
          const undo = undoActions.pop();
          undo?.();
        }
        active = false;
      },
      endSession: async () => {
        active = false;
      },
      withTransaction: async <T>(fn: () => Promise<T>): Promise<T> => {
        session.startTransaction();
        try {
          const result = await fn();
          await session.commitTransaction();
          return result;
        } catch (err) {
          await session.abortTransaction();
          throw err;
        }
      },
    };

    return session;
  }

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockStartSession.mockReset();
    mockEventFindById.mockReset();
    mockEventFindOneAndUpdate.mockReset();
    mockBookingCreate.mockReset();
    mockTicketCreate.mockReset();
    mockTicketInsertMany.mockReset();

    idCounter = 1;
    eventsStore = new Map();
    bookingsStore = new Map();
    ticketsStore = new Map();

    const initialEvent: StoredEvent = {
      _id: { toString: () => EVENT_ID },
      organizerId: { toString: () => ORGANIZER_ID },
      categoryId: { toString: () => CATEGORY_ID },
      title: "Planzo Tech Conference",
      description: "Flagship engineering conference.",
      eventCode: "EVT-2026-TECH01",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 50,
      availableSpots: 10,
      amount: 500,
      currency: "INR",
      startDate: new Date(Date.now() + 7 * 86_400_000),
      endDate: new Date(Date.now() + 8 * 86_400_000),
      registrationStartDate: new Date(Date.now() - 86_400_000),
      registrationEndDate: new Date(Date.now() + 6 * 86_400_000),
      save: async () => {
        eventsStore.set(EVENT_ID, initialEvent);
        return initialEvent;
      },
    };
    eventsStore.set(EVENT_ID, initialEvent);

    mockAuth.mockResolvedValue({
      user: {
        id: USER_ID,
        name: "Aarav Sharma",
        email: "aarav@planzo.in",
        role: "user",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });

    mockStartSession.mockImplementation(async () => createSessionMock());
    mockConnectToDatabase.mockResolvedValue({
      startSession: mockStartSession,
    });

    mockEventFindById.mockImplementation((id: string) => {
      const resolveDoc = async () => eventsStore.get(id) ?? null;
      const query = resolveDoc();
      return Object.assign(query, {
        session: () => resolveDoc(),
      });
    });

    mockEventFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
        options?: { session?: { __recordUndo?: (fn: () => void) => void } },
      ) => {
        const targetId =
          typeof filter._id === "string"
            ? filter._id
            : String(filter._id ?? "");
        const existing = eventsStore.get(targetId);
        if (!existing) return null;

        if (
          typeof filter.status === "string" &&
          existing.status !== filter.status
        ) {
          return null;
        }

        const spotsCondition = filter.availableSpots as
          | { $gte?: number }
          | undefined;
        if (
          spotsCondition &&
          typeof spotsCondition.$gte === "number" &&
          existing.availableSpots < spotsCondition.$gte
        ) {
          return null;
        }

        const previousAvailableSpots = existing.availableSpots;

        const inc = (update.$inc ?? {}) as Record<string, number>;
        if (typeof inc.availableSpots === "number") {
          const nextSpots = existing.availableSpots + inc.availableSpots;
          if (nextSpots < 0) return null;
          existing.availableSpots = nextSpots;
        }

        const set = (update.$set ?? {}) as Record<string, unknown>;
        if (typeof set.availableSpots === "number") {
          existing.availableSpots = set.availableSpots;
        }

        options?.session?.__recordUndo?.(() => {
          existing.availableSpots = previousAvailableSpots;
        });

        return existing;
      },
    );

    mockBookingCreate.mockImplementation(
      async (
        docsOrDoc: unknown,
        options?: { session?: { __recordUndo?: (fn: () => void) => void } },
      ) => {
        const isArray = Array.isArray(docsOrDoc);
        const list = isArray
          ? (docsOrDoc as Array<Record<string, unknown>>)
          : [docsOrDoc as Record<string, unknown>];

        const createdIds: string[] = [];
        const created = list.map((raw) => {
          const id = makeObjectIdHex(idCounter++);
          createdIds.push(id);
          const doc: StoredBooking = {
            ...(raw as Omit<StoredBooking, "_id">),
            _id: { toString: () => id },
          };
          bookingsStore.set(id, doc);
          return doc;
        });

        options?.session?.__recordUndo?.(() => {
          for (const createdId of createdIds) {
            bookingsStore.delete(createdId);
          }
        });

        return isArray ? created : created[0];
      },
    );

    const insertTickets = async (
      docsOrDoc: unknown,
      options?: { session?: { __recordUndo?: (fn: () => void) => void } },
    ) => {
      const isArray = Array.isArray(docsOrDoc);
      const list = isArray
        ? (docsOrDoc as Array<Record<string, unknown>>)
        : [docsOrDoc as Record<string, unknown>];

      const createdIds: string[] = [];
      const created = list.map((raw) => {
        const id = makeObjectIdHex(idCounter++);
        createdIds.push(id);
        const doc: StoredTicket = {
          ...(raw as Omit<StoredTicket, "_id">),
          _id: { toString: () => id },
        };
        ticketsStore.set(id, doc);
        return doc;
      });

      options?.session?.__recordUndo?.(() => {
        for (const createdId of createdIds) {
          ticketsStore.delete(createdId);
        }
      });

      return isArray ? created : created[0];
    };

    mockTicketCreate.mockImplementation(insertTickets);
    mockTicketInsertMany.mockImplementation(insertTickets);
  });

  it("1 & 2 & 3. Successfully books tickets, returns 201 Created, creates 1 Booking and N Tickets, and decreases availableSpots", async () => {
    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: buildAttendees(2),
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(201);
    expect(payload.booking).toBeDefined();
    expect(payload.tickets).toHaveLength(2);
    expect(bookingsStore.size).toBe(1);
    expect(ticketsStore.size).toBe(2);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(8);
  });

  it("4. Rejects missing, zero, negative, decimal, invalid ticket quantities, malformed JSON, and invalid event IDs", async () => {
    const invalidPayloads: unknown[] = [
      {},
      { tickets: 0 },
      { tickets: -2 },
      { tickets: 1.5 },
      { tickets: "2" },
      { tickets: null },
    ];

    for (const body of invalidPayloads) {
      const res = await POST(
        createBookRequest(EVENT_ID, body),
        createContext(EVENT_ID),
      );
      expect(res.status).toBe(400);
    }

    const malformedReq = new Request(
      `http://localhost:3000/api/events/${EVENT_ID}/book`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      },
    );
    expect((await POST(malformedReq, createContext(EVENT_ID))).status).toBe(
      400,
    );

    expect(
      (
        await POST(
          createBookRequest("invalid-id", {
            tickets: 1,
            attendees: buildAttendees(1),
          }),
          createContext("invalid-id"),
        )
      ).status,
    ).toBe(400);

    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);
  });

  it("5. Returns 404 Not Found when the event does not exist", async () => {
    const response = await POST(
      createBookRequest(MISSING_EVENT_ID, {
        tickets: 2,
        attendees: buildAttendees(2),
      }),
      createContext(MISSING_EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(404);
    expect(payload.error).toMatch(/not found/i);
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
  });

  it("6. Rejects booking when requested tickets exceed available seats", async () => {
    const target = eventsStore.get(EVENT_ID)!;
    target.availableSpots = 2;

    const exceedRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 3,
        attendees: buildAttendees(3),
      }),
      createContext(EVENT_ID),
    );
    expect(exceedRes.status).toBe(409);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(2);
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);

    target.availableSpots = 0;
    const soldOutRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: buildAttendees(1),
      }),
      createContext(EVENT_ID),
    );
    expect(soldOutRes.status).toBe(409);
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
  });

  it("7. Returns 401 Unauthorized for unauthenticated users without touching the database", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: buildAttendees(2),
      }),
      createContext(EVENT_ID),
    );

    expect(response.status).toBe(401);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
  });

  it("8. Generates unique ticket codes for every booked ticket", async () => {
    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 4,
        attendees: buildAttendees(4),
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(201);
    const storedTickets = Array.from(ticketsStore.values());
    expect(storedTickets).toHaveLength(4);

    const codes = storedTickets.map((t) => t.ticketCode);
    expect(codes.every((c) => typeof c === "string" && c.trim().length > 0)).toBe(
      true,
    );
    expect(new Set(codes).size).toBe(4);
    expect(payload.tickets?.map((t) => t.ticketCode)).toEqual(codes);
  });

  it("9. Persists proper Booking and Ticket relationships with User and Event", async () => {
    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: buildAttendees(2),
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(201);
    const [storedBooking] = Array.from(bookingsStore.values());
    expect(storedBooking).toBeDefined();
    expect(storedBooking.userId.toString()).toBe(USER_ID);
    expect(storedBooking.eventId.toString()).toBe(EVENT_ID);

    const storedTickets = Array.from(ticketsStore.values());
    expect(storedTickets).toHaveLength(2);
    for (const ticket of storedTickets) {
      expect(ticket.bookingId.toString()).toBe(storedBooking._id.toString());
      expect(ticket.eventId.toString()).toBe(EVENT_ID);
      expect(ticket.userId.toString()).toBe(USER_ID);
    }

    expect(payload.booking?.userId).toBe(USER_ID);
    expect(payload.booking?.eventId).toBe(EVENT_ID);
  });

  it("10. Rolls back database transaction if booking or ticket creation fails", async () => {
    mockTicketInsertMany.mockRejectedValueOnce(
      new Error("Simulated ticket write failure"),
    );
    mockTicketCreate.mockRejectedValueOnce(
      new Error("Simulated ticket write failure"),
    );

    const ticketFailRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 3,
        attendees: buildAttendees(3),
      }),
      createContext(EVENT_ID),
    );

    expect(ticketFailRes.status).toBe(500);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);

    mockBookingCreate.mockRejectedValueOnce(
      new Error("Simulated booking write failure"),
    );

    const bookingFailRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: buildAttendees(2),
      }),
      createContext(EVENT_ID),
    );

    expect(bookingFailRes.status).toBe(500);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);
    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
  });

  it("11. Prevents overselling under concurrent booking requests", async () => {
    const target = eventsStore.get(EVENT_ID)!;
    target.availableSpots = 3;

    mockAuth
      .mockResolvedValueOnce({
        user: {
          id: USER_ID,
          name: "User One",
          email: "user1@planzo.in",
          role: "user",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      })
      .mockResolvedValueOnce({
        user: {
          id: SECOND_USER_ID,
          name: "User Two",
          email: "user2@planzo.in",
          role: "user",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

    const [resA, resB] = await Promise.all([
      POST(
        createBookRequest(EVENT_ID, {
          tickets: 2,
          attendees: buildAttendees(2),
        }),
        createContext(EVENT_ID),
      ),
      POST(
        createBookRequest(EVENT_ID, {
          tickets: 2,
          attendees: buildAttendees(2),
        }),
        createContext(EVENT_ID),
      ),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(201);
    expect([400, 409]).toContain(statuses[1]);

    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(1);
    expect(bookingsStore.size).toBe(1);
    expect(ticketsStore.size).toBe(2);
  });

  it("12. Preserves ticket price at booking time in totalAmount, sets status to CONFIRMED, ignores client userId, and rejects past/unpublished events", async () => {
    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 3,
        attendees: buildAttendees(3),
        userId: "spoofed_user_999",
        totalAmount: 0,
        status: "PENDING",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(201);
    expect(payload.booking).toMatchObject({
      userId: USER_ID,
      eventId: EVENT_ID,
      totalTickets: 3,
      totalAmount: 1500,
      status: "CONFIRMED",
    });
    expect(
      payload.tickets?.every(
        (t) => (t as { status?: string }).status === "CONFIRMED",
      ),
    ).toBe(true);

    // Past event must be rejected with 400
    const target = eventsStore.get(EVENT_ID)!;
    target.startDate = new Date(Date.now() - 2 * 86_400_000);
    target.endDate = new Date(Date.now() - 86_400_000);
    const pastRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: buildAttendees(1),
      }),
      createContext(EVENT_ID),
    );
    expect(pastRes.status).toBe(400);

    // Non-published event must be rejected with 400
    target.startDate = new Date(Date.now() + 7 * 86_400_000);
    target.endDate = new Date(Date.now() + 8 * 86_400_000);
    target.status = "DRAFT";
    const draftRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: buildAttendees(1),
      }),
      createContext(EVENT_ID),
    );
    expect(draftRes.status).toBe(400);

    target.status = "CANCELLED";
    const cancelledRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: buildAttendees(1),
      }),
      createContext(EVENT_ID),
    );
    const cancelledPayload = (await cancelledRes.json()) as BookResponseBody;
    expect(cancelledRes.status).toBe(400);
    expect(cancelledPayload.error).toMatch(/cancelled/i);

    target.status = "COMPLETED";
    const completedRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: buildAttendees(1),
      }),
      createContext(EVENT_ID),
    );
    const completedPayload = (await completedRes.json()) as BookResponseBody;
    expect(completedRes.status).toBe(400);
    expect(completedPayload.error).toMatch(/completed/i);
  });
});
