import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockStartSession,
  mockBookingFindById,
  mockBookingFindOneAndUpdate,
  mockTicketUpdateMany,
  mockEventFindById,
  mockEventFindByIdAndUpdate,
  mockEventFindOneAndUpdate,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockStartSession: vi.fn(),
  mockBookingFindById: vi.fn(),
  mockBookingFindOneAndUpdate: vi.fn(),
  mockTicketUpdateMany: vi.fn(),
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

vi.mock("@/models/booking", () => ({
  BOOKING_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Booking: {
    findById: mockBookingFindById,
    findOneAndUpdate: mockBookingFindOneAndUpdate,
  },
}));

vi.mock("@/models/ticket", () => ({
  TICKET_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Ticket: {
    updateMany: mockTicketUpdateMany,
  },
}));

vi.mock("@/models/event", () => ({
  Event: {
    findById: mockEventFindById,
    findByIdAndUpdate: mockEventFindByIdAndUpdate,
    findOneAndUpdate: mockEventFindOneAndUpdate,
  },
}));

import { POST } from "@/app/api/bookings/[id]/cancel/route";

const BOOKING_ID = "6758c0020000000000000001";
const CANCELLED_BOOKING_ID = "6758c0020000000000000002";
const EXPIRED_BOOKING_ID = "6758c0020000000000000003";
const STARTED_EVENT_BOOKING_ID = "6758c0020000000000000004";
const MISSING_BOOKING_ID = "6758c0020000000000000404";

const OWNER_USER_ID = "6758c0010000000000000101";
const OTHER_USER_ID = "6758c0010000000000000102";

const UPCOMING_EVENT_ID = "6758c0010000000000000010";
const STARTED_EVENT_ID = "6758c0010000000000000011";

interface StoredEvent {
  _id: { toString(): string };
  title: string;
  totalSpots: number;
  availableSpots: number;
  startDate: Date;
  endDate: Date;
  status: string;
}

interface StoredBooking {
  _id: { toString(): string };
  userId: { toString(): string };
  eventId: { toString(): string };
  totalTickets: number;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}

interface StoredTicket {
  _id: { toString(): string };
  bookingId: { toString(): string };
  eventId: { toString(): string };
  userId: { toString(): string };
  ticketCode: string;
  status: string;
}

interface CancelResponseBody {
  booking?: {
    id: string;
    userId: string;
    eventId: string;
    totalTickets: number;
    status: string;
  };
  event?: {
    id: string;
    availableSpots: number;
    totalSpots: number;
  };
  message?: string;
  error?: string;
  errors?: Record<string, string>;
}

interface SessionMock {
  __recordUndo: (fn: () => void) => void;
  inTransaction: () => boolean;
  startTransaction: () => void;
  commitTransaction: () => Promise<void>;
  abortTransaction: () => Promise<void>;
  endSession: () => Promise<void>;
  withTransaction: <T>(fn: () => Promise<T>) => Promise<T>;
}

function createCancelRequest(bookingId: string): Request {
  return new Request(
    `http://localhost:3000/api/bookings/${bookingId}/cancel`,
    {
      method: "POST",
    },
  );
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function matchesStatusCondition(actual: string, expected: unknown): boolean {
  if (typeof expected === "string") {
    return actual === expected;
  }
  if (typeof expected === "object" && expected !== null) {
    if (
      "$in" in expected &&
      Array.isArray((expected as { $in: unknown[] }).$in)
    ) {
      return (expected as { $in: unknown[] }).$in.includes(actual);
    }
    if (
      "$nin" in expected &&
      Array.isArray((expected as { $nin: unknown[] }).$nin)
    ) {
      return !(expected as { $nin: unknown[] }).$nin.includes(actual);
    }
    if ("$ne" in expected) {
      return actual !== (expected as { $ne: unknown }).$ne;
    }
  }
  return true;
}

describe("POST /api/bookings/:id/cancel", () => {
  let eventsStore: Map<string, StoredEvent>;
  let bookingsStore: Map<string, StoredBooking>;
  let ticketsStore: Map<string, StoredTicket>;

  function createSessionMock(): SessionMock {
    const undoActions: Array<() => void> = [];
    let active = false;

    const session: SessionMock = {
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
    mockBookingFindById.mockReset();
    mockBookingFindOneAndUpdate.mockReset();
    mockTicketUpdateMany.mockReset();
    mockEventFindById.mockReset();
    mockEventFindByIdAndUpdate.mockReset();
    mockEventFindOneAndUpdate.mockReset();

    eventsStore = new Map<string, StoredEvent>([
      [
        UPCOMING_EVENT_ID,
        {
          _id: { toString: () => UPCOMING_EVENT_ID },
          title: "Planzo Upcoming Conference",
          totalSpots: 100,
          availableSpots: 40,
          startDate: new Date(Date.now() + 7 * 86_400_000),
          endDate: new Date(Date.now() + 8 * 86_400_000),
          status: "PUBLISHED",
        },
      ],
      [
        STARTED_EVENT_ID,
        {
          _id: { toString: () => STARTED_EVENT_ID },
          title: "Already Started Workshop",
          totalSpots: 50,
          availableSpots: 10,
          startDate: new Date(Date.now() - 3_600_000),
          endDate: new Date(Date.now() + 3_600_000),
          status: "PUBLISHED",
        },
      ],
    ]);

    bookingsStore = new Map<string, StoredBooking>([
      [
        BOOKING_ID,
        {
          _id: { toString: () => BOOKING_ID },
          userId: { toString: () => OWNER_USER_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          totalTickets: 3,
          totalAmount: 1500,
          currency: "INR",
          status: "CONFIRMED",
          createdAt: new Date("2026-12-11T01:00:00.000Z"),
          updatedAt: new Date("2026-12-11T01:00:00.000Z"),
        },
      ],
      [
        CANCELLED_BOOKING_ID,
        {
          _id: { toString: () => CANCELLED_BOOKING_ID },
          userId: { toString: () => OWNER_USER_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          totalTickets: 2,
          totalAmount: 1000,
          currency: "INR",
          status: "CANCELLED",
          createdAt: new Date("2026-12-11T01:00:00.000Z"),
          updatedAt: new Date("2026-12-11T01:00:00.000Z"),
        },
      ],
      [
        EXPIRED_BOOKING_ID,
        {
          _id: { toString: () => EXPIRED_BOOKING_ID },
          userId: { toString: () => OWNER_USER_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          totalTickets: 2,
          totalAmount: 1000,
          currency: "INR",
          status: "EXPIRED",
          createdAt: new Date("2026-12-11T01:00:00.000Z"),
          updatedAt: new Date("2026-12-11T01:00:00.000Z"),
        },
      ],
      [
        STARTED_EVENT_BOOKING_ID,
        {
          _id: { toString: () => STARTED_EVENT_BOOKING_ID },
          userId: { toString: () => OWNER_USER_ID },
          eventId: { toString: () => STARTED_EVENT_ID },
          totalTickets: 2,
          totalAmount: 1000,
          currency: "INR",
          status: "PENDING",
          createdAt: new Date("2026-12-11T01:00:00.000Z"),
          updatedAt: new Date("2026-12-11T01:00:00.000Z"),
        },
      ],
    ]);

    ticketsStore = new Map<string, StoredTicket>([
      [
        "tkt_1",
        {
          _id: { toString: () => "tkt_1" },
          bookingId: { toString: () => BOOKING_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          userId: { toString: () => OWNER_USER_ID },
          ticketCode: "TKT-2026-CAN00001",
          status: "CONFIRMED",
        },
      ],
      [
        "tkt_2",
        {
          _id: { toString: () => "tkt_2" },
          bookingId: { toString: () => BOOKING_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          userId: { toString: () => OWNER_USER_ID },
          ticketCode: "TKT-2026-CAN00002",
          status: "CONFIRMED",
        },
      ],
      [
        "tkt_3",
        {
          _id: { toString: () => "tkt_3" },
          bookingId: { toString: () => BOOKING_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          userId: { toString: () => OWNER_USER_ID },
          ticketCode: "TKT-2026-CAN00003",
          status: "CONFIRMED",
        },
      ],
      [
        "tkt_expired",
        {
          _id: { toString: () => "tkt_expired" },
          bookingId: { toString: () => EXPIRED_BOOKING_ID },
          eventId: { toString: () => UPCOMING_EVENT_ID },
          userId: { toString: () => OWNER_USER_ID },
          ticketCode: "TKT-2026-EXP00001",
          status: "EXPIRED",
        },
      ],
      [
        "tkt_started",
        {
          _id: { toString: () => "tkt_started" },
          bookingId: { toString: () => STARTED_EVENT_BOOKING_ID },
          eventId: { toString: () => STARTED_EVENT_ID },
          userId: { toString: () => OWNER_USER_ID },
          ticketCode: "TKT-2026-STR00001",
          status: "PENDING",
        },
      ],
    ]);

    mockAuth.mockResolvedValue({
      user: {
        id: OWNER_USER_ID,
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

    mockBookingFindById.mockImplementation((id: string) => {
      const resolveDoc = async () => bookingsStore.get(id) ?? null;
      const promise = resolveDoc();
      return Object.assign(promise, {
        session: () => resolveDoc(),
      });
    });

    mockBookingFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
        options?: { session?: SessionMock },
      ) => {
        const targetId =
          typeof filter._id === "string"
            ? filter._id
            : String(filter._id ?? "");
        const existing = bookingsStore.get(targetId);
        if (!existing) return null;

        if (
          filter.userId !== undefined &&
          existing.userId.toString() !== String(filter.userId)
        ) {
          return null;
        }

        if (
          filter.status !== undefined &&
          !matchesStatusCondition(existing.status, filter.status)
        ) {
          return null;
        }

        const prevStatus = existing.status;
        const set = (update.$set ?? update) as Record<string, unknown>;
        if (typeof set.status === "string") {
          existing.status = set.status;
        }
        existing.updatedAt = new Date();

        options?.session?.__recordUndo?.(() => {
          existing.status = prevStatus;
        });

        return existing;
      },
    );

    mockTicketUpdateMany.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
        options?: { session?: SessionMock },
      ) => {
        const targetBookingId =
          typeof filter.bookingId === "string"
            ? filter.bookingId
            : String(filter.bookingId ?? "");
        const set = (update.$set ?? update) as Record<string, unknown>;
        const nextStatus =
          typeof set.status === "string" ? set.status : undefined;

        const changed: Array<{ ticket: StoredTicket; prevStatus: string }> = [];
        for (const ticket of ticketsStore.values()) {
          if (ticket.bookingId.toString() === targetBookingId) {
            if (nextStatus) {
              changed.push({ ticket, prevStatus: ticket.status });
              ticket.status = nextStatus;
            }
          }
        }

        options?.session?.__recordUndo?.(() => {
          for (const item of changed) {
            item.ticket.status = item.prevStatus;
          }
        });

        return { modifiedCount: changed.length };
      },
    );

    mockEventFindById.mockImplementation((id: string) => {
      const resolveDoc = async () => eventsStore.get(id) ?? null;
      const promise = resolveDoc();
      return Object.assign(promise, {
        session: () => resolveDoc(),
      });
    });

    const applyEventUpdate = async (
      id: string,
      update: Record<string, unknown>,
      options?: { session?: SessionMock },
    ): Promise<StoredEvent | null> => {
      const existing = eventsStore.get(id);
      if (!existing) return null;

      const prevSpots = existing.availableSpots;
      const inc = (update.$inc ?? {}) as Record<string, number>;
      if (typeof inc.availableSpots === "number") {
        existing.availableSpots += inc.availableSpots;
      }

      options?.session?.__recordUndo?.(() => {
        existing.availableSpots = prevSpots;
      });

      return existing;
    };

    mockEventFindByIdAndUpdate.mockImplementation(
      async (
        id: string,
        update: Record<string, unknown>,
        options?: { session?: SessionMock },
      ) => applyEventUpdate(id, update, options),
    );

    mockEventFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
        options?: { session?: SessionMock },
      ) => {
        const id =
          typeof filter._id === "string"
            ? filter._id
            : String(filter._id ?? "");
        return applyEventUpdate(id, update, options);
      },
    );
  });

  it("1, 2, 3, 4 & 5. Successfully cancels owner's booking, marks booking and tickets CANCELLED, restores available seats, and returns 200 OK", async () => {
    const response = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );
    const payload = (await response.json()) as CancelResponseBody;

    expect(response.status).toBe(200);
    expect(payload.booking?.status).toBe("CANCELLED");

    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CANCELLED");
    for (const id of ["tkt_1", "tkt_2", "tkt_3"]) {
      expect(ticketsStore.get(id)?.status).toBe("CANCELLED");
    }
    // 40 + 3 = 43 availableSpots
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(43);
  });

  it("6. Returns 401 Unauthorized when user is unauthenticated without modifying state", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );

    expect(response.status).toBe(401);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CONFIRMED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("7 & 12. Returns 403 Forbidden when another user attempts to cancel someone else's booking without modifying state", async () => {
    mockAuth.mockResolvedValueOnce({
      user: {
        id: OTHER_USER_ID,
        name: "Other User",
        email: "other@planzo.in",
        role: "user",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });

    const response = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );

    expect(response.status).toBe(403);
    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CONFIRMED");
    expect(ticketsStore.get("tkt_1")?.status).toBe("CONFIRMED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("8. Returns 404 Not Found when booking does not exist and 400 on invalid booking ID", async () => {
    const missingRes = await POST(
      createCancelRequest(MISSING_BOOKING_ID),
      createContext(MISSING_BOOKING_ID),
    );
    expect(missingRes.status).toBe(404);

    const invalidRes = await POST(
      createCancelRequest("not-an-object-id"),
      createContext("not-an-object-id"),
    );
    expect(invalidRes.status).toBe(400);
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("9 & 12. Rejects cancellation if the event has already started without modifying booking, tickets, or seats", async () => {
    const response = await POST(
      createCancelRequest(STARTED_EVENT_BOOKING_ID),
      createContext(STARTED_EVENT_BOOKING_ID),
    );

    expect(response.status).toBe(400);
    expect(bookingsStore.get(STARTED_EVENT_BOOKING_ID)?.status).toBe("PENDING");
    expect(ticketsStore.get("tkt_started")?.status).toBe("PENDING");
    expect(eventsStore.get(STARTED_EVENT_ID)?.availableSpots).toBe(10);
  });

  it("10 & 12. Rejects cancellation if booking is already CANCELLED without returning seats again", async () => {
    const response = await POST(
      createCancelRequest(CANCELLED_BOOKING_ID),
      createContext(CANCELLED_BOOKING_ID),
    );

    expect([400, 409]).toContain(response.status);
    expect(bookingsStore.get(CANCELLED_BOOKING_ID)?.status).toBe("CANCELLED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("11 & 12. Rejects cancellation of EXPIRED bookings without modifying booking, tickets, or seats", async () => {
    const response = await POST(
      createCancelRequest(EXPIRED_BOOKING_ID),
      createContext(EXPIRED_BOOKING_ID),
    );

    expect([400, 409]).toContain(response.status);
    expect(bookingsStore.get(EXPIRED_BOOKING_ID)?.status).toBe("EXPIRED");
    expect(ticketsStore.get("tkt_expired")?.status).toBe("EXPIRED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("13. Rolls back all database changes in transaction if any cancellation operation fails", async () => {
    mockTicketUpdateMany.mockRejectedValueOnce(
      new Error("Simulated ticket update failure"),
    );

    const ticketFailRes = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );

    expect(ticketFailRes.status).toBe(500);
    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CONFIRMED");
    expect(ticketsStore.get("tkt_1")?.status).toBe("CONFIRMED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);

    mockEventFindOneAndUpdate.mockRejectedValueOnce(
      new Error("Simulated seat restore failure"),
    );
    mockEventFindByIdAndUpdate.mockRejectedValueOnce(
      new Error("Simulated seat restore failure"),
    );

    const eventFailRes = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );

    expect(eventFailRes.status).toBe(500);
    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CONFIRMED");
    expect(ticketsStore.get("tkt_1")?.status).toBe("CONFIRMED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });

  it("14. Prevents seats from being returned twice under concurrent cancellation requests", async () => {
    const [resA, resB] = await Promise.all([
      POST(createCancelRequest(BOOKING_ID), createContext(BOOKING_ID)),
      POST(createCancelRequest(BOOKING_ID), createContext(BOOKING_ID)),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(200);
    expect([400, 409]).toContain(statuses[1]);

    // Seats (3) must be returned ONCE: 40 + 3 = 43 (never 46)
    expect(bookingsStore.get(BOOKING_ID)?.status).toBe("CANCELLED");
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(43);
  });

  it("15. Prevents duplicate cancellation when the associated event is already CANCELLED or COMPLETED", async () => {
    const targetEvent = eventsStore.get(UPCOMING_EVENT_ID)!;
    targetEvent.status = "CANCELLED";

    const cancelledEventRes = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );
    expect(cancelledEventRes.status).toBe(409);
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);

    targetEvent.status = "COMPLETED";
    const completedEventRes = await POST(
      createCancelRequest(BOOKING_ID),
      createContext(BOOKING_ID),
    );
    expect(completedEventRes.status).toBe(400);
    expect(eventsStore.get(UPCOMING_EVENT_ID)?.availableSpots).toBe(40);
  });
});
