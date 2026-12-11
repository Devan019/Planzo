import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockConnectToDatabase,
  mockSupportsMongoTransactions,
  mockStartSession,
  mockEventFindById,
  mockEventFindOneAndUpdate,
  mockBookingFind,
  mockBookingUpdateMany,
  mockTicketFind,
  mockTicketUpdateMany,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockSupportsMongoTransactions: vi.fn(),
  mockStartSession: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
  mockBookingFind: vi.fn(),
  mockBookingUpdateMany: vi.fn(),
  mockTicketFind: vi.fn(),
  mockTicketUpdateMany: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/lib/db/transactions", () => ({
  supportsMongoTransactions: mockSupportsMongoTransactions,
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
  Event: {
    findById: mockEventFindById,
    findOneAndUpdate: mockEventFindOneAndUpdate,
  },
}));

vi.mock("@/models/booking", () => ({
  Booking: {
    find: mockBookingFind,
    updateMany: mockBookingUpdateMany,
  },
}));

vi.mock("@/models/ticket", () => ({
  Ticket: {
    find: mockTicketFind,
    updateMany: mockTicketUpdateMany,
  },
}));

import { cancelEventAndActiveBookings } from "@/lib/events/cancellation-service";

const EVENT_ID = "6758c0010000000000000010";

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
}

interface StoredBooking {
  _id: { toString(): string };
  eventId: string;
  userId: string;
  totalTickets: number;
  totalAmount: number;
  status: string;
}

interface StoredTicket {
  _id: { toString(): string };
  bookingId: string;
  eventId: string;
  userId: string;
  ticketCode: string;
  status: string;
}

function matchesStatusFilter(status: string, expected: unknown): boolean {
  if (typeof expected === "string") return status === expected;
  if (typeof expected === "object" && expected !== null) {
    if ("$in" in expected && Array.isArray((expected as { $in: unknown[] }).$in)) {
      return (expected as { $in: unknown[] }).$in.includes(status);
    }
    if ("$ne" in expected) {
      return status !== (expected as { $ne: unknown }).$ne;
    }
  }
  return true;
}

describe("cancelEventAndActiveBookings", () => {
  let eventsStore: Map<string, StoredEvent>;
  let bookingsStore: StoredBooking[];
  let ticketsStore: StoredTicket[];
  let sessionMock: {
    startTransaction: ReturnType<typeof vi.fn>;
    commitTransaction: ReturnType<typeof vi.fn>;
    abortTransaction: ReturnType<typeof vi.fn>;
    endSession: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    eventsStore = new Map([
      [
        EVENT_ID,
        {
          _id: { toString: () => EVENT_ID },
          organizerId: { toString: () => "507f1f77bcf86cd799439011" },
          categoryId: { toString: () => "6758c0010000000000000001" },
          title: "Planzo Summit",
          description: "Annual summit",
          eventCode: "EVT-2026-SUMMIT",
          eventType: "ONLINE",
          status: "PUBLISHED",
          visibility: "PUBLIC",
          totalSpots: 50,
          availableSpots: 44,
          amount: 500,
          currency: "INR",
          startDate: new Date("2026-12-25T09:00:00.000Z"),
          endDate: new Date("2026-12-25T17:00:00.000Z"),
          registrationStartDate: new Date("2026-12-10T00:00:00.000Z"),
          registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
        },
      ],
    ]);

    bookingsStore = [
      {
        _id: { toString: () => "bk_confirmed" },
        eventId: EVENT_ID,
        userId: "user_1",
        totalTickets: 2,
        totalAmount: 1000,
        status: "CONFIRMED",
      },
      {
        _id: { toString: () => "bk_pending" },
        eventId: EVENT_ID,
        userId: "user_2",
        totalTickets: 1,
        totalAmount: 500,
        status: "PENDING",
      },
      {
        _id: { toString: () => "bk_already_cancelled" },
        eventId: EVENT_ID,
        userId: "user_3",
        totalTickets: 2,
        totalAmount: 1000,
        status: "CANCELLED",
      },
      {
        _id: { toString: () => "bk_expired" },
        eventId: EVENT_ID,
        userId: "user_4",
        totalTickets: 1,
        totalAmount: 500,
        status: "EXPIRED",
      },
    ];

    ticketsStore = [
      {
        _id: { toString: () => "tkt_1" },
        bookingId: "bk_confirmed",
        eventId: EVENT_ID,
        userId: "user_1",
        ticketCode: "TKT-1",
        status: "CONFIRMED",
      },
      {
        _id: { toString: () => "tkt_2" },
        bookingId: "bk_confirmed",
        eventId: EVENT_ID,
        userId: "user_1",
        ticketCode: "TKT-2",
        status: "CONFIRMED",
      },
      {
        _id: { toString: () => "tkt_3" },
        bookingId: "bk_pending",
        eventId: EVENT_ID,
        userId: "user_2",
        ticketCode: "TKT-3",
        status: "PENDING",
      },
      {
        _id: { toString: () => "tkt_cancelled" },
        bookingId: "bk_already_cancelled",
        eventId: EVENT_ID,
        userId: "user_3",
        ticketCode: "TKT-4",
        status: "CANCELLED",
      },
      {
        _id: { toString: () => "tkt_expired" },
        bookingId: "bk_expired",
        eventId: EVENT_ID,
        userId: "user_4",
        ticketCode: "TKT-5",
        status: "EXPIRED",
      },
    ];

    const undoActions: Array<() => void> = [];
    let txActive = false;

    sessionMock = {
      startTransaction: vi.fn(() => {
        txActive = true;
      }),
      commitTransaction: vi.fn(async () => {
        undoActions.length = 0;
        txActive = false;
      }),
      abortTransaction: vi.fn(async () => {
        while (undoActions.length > 0) {
          undoActions.pop()?.();
        }
        txActive = false;
      }),
      endSession: vi.fn(async () => {
        txActive = false;
      }),
    };

    mockConnectToDatabase.mockResolvedValue({});
    mockSupportsMongoTransactions.mockResolvedValue(true);
    mockStartSession.mockResolvedValue(sessionMock);

    mockEventFindById.mockImplementation(
      async (id: string) => eventsStore.get(id) ?? null,
    );

    mockEventFindOneAndUpdate.mockImplementation(
      async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const id = String(filter._id ?? "");
        const existing = eventsStore.get(id);
        if (!existing) return null;
        if (filter.status && !matchesStatusFilter(existing.status, filter.status)) {
          return null;
        }
        const prevSnapshot = { ...existing };
        if (txActive) {
          undoActions.push(() => {
            Object.assign(existing, prevSnapshot);
          });
        }
        const setFields = (update.$set ?? {}) as Record<string, unknown>;
        Object.assign(existing, setFields);
        const incFields = (update.$inc ?? {}) as Record<string, number>;
        if (typeof incFields.availableSpots === "number") {
          existing.availableSpots += incFields.availableSpots;
        }
        return existing;
      },
    );

    mockBookingFind.mockImplementation((filter: Record<string, unknown>) => ({
      lean: async () =>
        bookingsStore
          .filter((b) => {
            if (filter.eventId && b.eventId !== String(filter.eventId)) return false;
            if (filter.status && !matchesStatusFilter(b.status, filter.status)) {
              return false;
            }
            return true;
          })
          .map((b) => ({ ...b })),
    }));

    mockTicketFind.mockImplementation((filter: Record<string, unknown>) => ({
      lean: async () =>
        ticketsStore
          .filter((t) => {
            if (filter.eventId && t.eventId !== String(filter.eventId)) return false;
            if (filter.status && !matchesStatusFilter(t.status, filter.status)) {
              return false;
            }
            return true;
          })
          .map((t) => ({ ...t })),
    }));

    mockBookingUpdateMany.mockImplementation(
      async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const setStatus = (update.$set as { status?: string } | undefined)?.status;
        const targetIds = Array.isArray(
          (filter._id as { $in?: unknown[] } | undefined)?.$in,
        )
          ? (filter._id as { $in: unknown[] }).$in.map(String)
          : null;

        let modifiedCount = 0;
        for (const booking of bookingsStore) {
          if (filter.eventId && booking.eventId !== String(filter.eventId)) continue;
          if (targetIds && !targetIds.includes(booking._id.toString())) continue;
          if (filter.status && !matchesStatusFilter(booking.status, filter.status)) {
            continue;
          }
          const prevStatus = booking.status;
          if (txActive) {
            undoActions.push(() => {
              booking.status = prevStatus;
            });
          }
          if (setStatus) booking.status = setStatus;
          modifiedCount += 1;
        }
        return { matchedCount: modifiedCount, modifiedCount };
      },
    );

    mockTicketUpdateMany.mockImplementation(
      async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const setStatus = (update.$set as { status?: string } | undefined)?.status;
        const targetIds = Array.isArray(
          (filter._id as { $in?: unknown[] } | undefined)?.$in,
        )
          ? (filter._id as { $in: unknown[] }).$in.map(String)
          : null;

        let modifiedCount = 0;
        for (const ticket of ticketsStore) {
          if (filter.eventId && ticket.eventId !== String(filter.eventId)) continue;
          if (targetIds && !targetIds.includes(ticket._id.toString())) continue;
          if (filter.status && !matchesStatusFilter(ticket.status, filter.status)) {
            continue;
          }
          const prevStatus = ticket.status;
          if (txActive) {
            undoActions.push(() => {
              ticket.status = prevStatus;
            });
          }
          if (setStatus) ticket.status = setStatus;
          modifiedCount += 1;
        }
        return { matchedCount: modifiedCount, modifiedCount };
      },
    );
  });

  it("cancels only active PENDING/CONFIRMED bookings and tickets, preserves history, avoids touching EXPIRED/CANCELLED records, and restores seats cleanly", async () => {
    const result = await cancelEventAndActiveBookings(EVENT_ID);

    expect(result).not.toBeNull();
    expect(result?.alreadyCancelled).toBe(false);
    expect(result?.cancelledBookingsCount).toBe(2);
    expect(result?.cancelledTicketsCount).toBe(3);

    // Event is marked CANCELLED and only active seats (2 + 1 = 3) are restored: 44 + 3 = 47
    expect(eventsStore.get(EVENT_ID)?.status).toBe("CANCELLED");
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(47);

    // Booking history is preserved (still 4 records)
    expect(bookingsStore).toHaveLength(4);
    expect(bookingsStore.find((b) => b._id.toString() === "bk_confirmed")?.status).toBe("CANCELLED");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_pending")?.status).toBe("CANCELLED");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_already_cancelled")?.status).toBe("CANCELLED");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_expired")?.status).toBe("EXPIRED");

    // Active tickets cancelled, EXPIRED ticket remains EXPIRED
    expect(ticketsStore.find((t) => t._id.toString() === "tkt_1")?.status).toBe("CANCELLED");
    expect(ticketsStore.find((t) => t._id.toString() === "tkt_2")?.status).toBe("CANCELLED");
    expect(ticketsStore.find((t) => t._id.toString() === "tkt_3")?.status).toBe("CANCELLED");
    expect(ticketsStore.find((t) => t._id.toString() === "tkt_expired")?.status).toBe("EXPIRED");
    expect(sessionMock.commitTransaction).toHaveBeenCalledTimes(1);
  });

  it("is idempotent when called on an already cancelled event without double cancellations or double seat restoration", async () => {
    await cancelEventAndActiveBookings(EVENT_ID);
    const secondResult = await cancelEventAndActiveBookings(EVENT_ID);

    expect(secondResult).not.toBeNull();
    expect(secondResult?.alreadyCancelled).toBe(true);
    expect(secondResult?.cancelledBookingsCount).toBe(0);
    expect(secondResult?.cancelledTicketsCount).toBe(0);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(47);
  });

  it("aborts transaction and leaves DB unchanged if ticket cancellation fails under replica set", async () => {
    mockTicketUpdateMany.mockRejectedValueOnce(new Error("Ticket update failed"));

    await expect(cancelEventAndActiveBookings(EVENT_ID)).rejects.toThrow(
      "Ticket update failed",
    );

    expect(sessionMock.abortTransaction).toHaveBeenCalledTimes(1);
    expect(eventsStore.get(EVENT_ID)?.status).toBe("PUBLISHED");
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(44);
    expect(bookingsStore.find((b) => b._id.toString() === "bk_confirmed")?.status).toBe("CONFIRMED");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_pending")?.status).toBe("PENDING");
  });

  it("performs compensating rollback on standalone mongod if ticket update fails after event/booking updates", async () => {
    mockSupportsMongoTransactions.mockResolvedValue(false);
    mockTicketUpdateMany.mockRejectedValueOnce(new Error("Standalone ticket failure"));

    await expect(cancelEventAndActiveBookings(EVENT_ID)).rejects.toThrow(
      "Standalone ticket failure",
    );

    expect(mockStartSession).not.toHaveBeenCalled();
    expect(eventsStore.get(EVENT_ID)?.status).toBe("PUBLISHED");
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(44);
    expect(bookingsStore.find((b) => b._id.toString() === "bk_confirmed")?.status).toBe("CONFIRMED");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_pending")?.status).toBe("PENDING");
    expect(bookingsStore.find((b) => b._id.toString() === "bk_expired")?.status).toBe("EXPIRED");
  });
});
