import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockStartSession,
  mockEventFindById,
  mockEventFindOneAndUpdate,
  mockBookingFindById,
  mockBookingFindOneAndUpdate,
  mockBookingCreate,
  mockTicketCreate,
  mockTicketInsertMany,
  mockTicketUpdateMany,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockStartSession: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
  mockBookingFindById: vi.fn(),
  mockBookingFindOneAndUpdate: vi.fn(),
  mockBookingCreate: vi.fn(),
  mockTicketCreate: vi.fn(),
  mockTicketInsertMany: vi.fn(),
  mockTicketUpdateMany: vi.fn(),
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
  BOOKING_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Booking: {
    findById: mockBookingFindById,
    findOneAndUpdate: mockBookingFindOneAndUpdate,
    create: mockBookingCreate,
  },
}));

vi.mock("@/models/ticket", () => ({
  TICKET_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Ticket: {
    create: mockTicketCreate,
    insertMany: mockTicketInsertMany,
    updateMany: mockTicketUpdateMany,
  },
}));

import { POST as CANCEL_POST } from "@/app/api/bookings/[id]/cancel/route";
import { POST as BOOK_POST } from "@/app/api/events/[id]/book/route";

const EVENT_ID = "6758c0010000000000000010";
const USER_ID = "6758c0010000000000000101";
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
}

interface StoredBooking {
  _id: { toString(): string };
  userId: { toString(): string } | string;
  eventId: { toString(): string } | string;
  totalTickets: number;
  totalAmount: number;
  currency: string;
  status: string;
}

interface StoredTicket {
  _id: { toString(): string };
  bookingId: { toString(): string } | string;
  eventId: { toString(): string } | string;
  userId: { toString(): string } | string;
  ticketCode: string;
  status: string;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeContactNo?: string;
}

interface BookResponseBody {
  booking?: {
    id: string;
    userId: string;
    eventId: string;
    totalTickets: number;
    totalAmount: number;
    status: string;
  };
  tickets?: Array<{
    id: string;
    bookingId: string;
    eventId: string;
    userId: string;
    ticketCode: string;
    status: string;
    attendeeName?: string;
    attendeeEmail?: string;
    attendeeContactNo?: string;
  }>;
  event?: {
    id: string;
    availableSpots: number;
    totalSpots: number;
  };
  error?: string;
  errors?: Record<string, string>;
}

const TWO_ATTENDEES = [
  {
    name: "John Doe",
    email: "john@example.com",
    contactNo: "9876543210",
  },
  {
    name: "Jane Doe",
    email: "jane@example.com",
    contactNo: "9876543211",
  },
];

function createBookRequest(eventId: string, body: unknown): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}/book`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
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

function makeObjectIdHex(index: number): string {
  return `6758c009000000000000${String(index).padStart(4, "0")}`;
}

describe("POST /api/events/:id/book with attendee details", () => {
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
    };

    return session;
  }

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockStartSession.mockReset();
    mockEventFindById.mockReset();
    mockEventFindOneAndUpdate.mockReset();
    mockBookingFindById.mockReset();
    mockBookingFindOneAndUpdate.mockReset();
    mockBookingCreate.mockReset();
    mockTicketCreate.mockReset();
    mockTicketInsertMany.mockReset();
    mockTicketUpdateMany.mockReset();

    idCounter = 1;
    eventsStore = new Map([
      [
        EVENT_ID,
        {
          _id: { toString: () => EVENT_ID },
          organizerId: { toString: () => ORGANIZER_ID },
          categoryId: { toString: () => CATEGORY_ID },
          title: "Planzo AI Conference",
          description: "Conference with named ticket attendees.",
          eventCode: "EVT-2026-ATT001",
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
        },
      ],
    ]);
    bookingsStore = new Map();
    ticketsStore = new Map();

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
      return Object.assign(resolveDoc(), { session: () => resolveDoc() });
    });

    mockEventFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
        options?: { session?: { __recordUndo?: (fn: () => void) => void } },
      ) => {
        const targetId = String(filter._id ?? "");
        const existing = eventsStore.get(targetId);
        if (!existing) return null;

        const spotsCond = filter.availableSpots as
          | { $gte?: number }
          | undefined;
        if (
          spotsCond &&
          typeof spotsCond.$gte === "number" &&
          existing.availableSpots < spotsCond.$gte
        ) {
          return null;
        }

        const prev = existing.availableSpots;
        const inc = (update.$inc ?? {}) as Record<string, number>;
        if (typeof inc.availableSpots === "number") {
          existing.availableSpots += inc.availableSpots;
        }
        options?.session?.__recordUndo?.(() => {
          existing.availableSpots = prev;
        });

        return existing;
      },
    );

    mockBookingFindById.mockImplementation(
      async (id: string) => bookingsStore.get(id) ?? null,
    );

    mockBookingFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const existing = bookingsStore.get(String(filter._id ?? ""));
        if (!existing) return null;
        const set = (update.$set ?? update) as Record<string, unknown>;
        if (typeof set.status === "string") {
          existing.status = set.status;
        }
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
    mockTicketUpdateMany.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: Record<string, unknown>,
      ) => {
        const bookingId = String(filter.bookingId ?? "");
        const set = (update.$set ?? update) as Record<string, unknown>;
        let count = 0;
        for (const ticket of ticketsStore.values()) {
          if (ticket.bookingId.toString() === bookingId && typeof set.status === "string") {
            ticket.status = set.status;
            count += 1;
          }
        }
        return { modifiedCount: count };
      },
    );
  });

  it("1, 8, 9, 10 & 12. Books tickets with per-ticket attendee details, stores them on Ticket records, and returns them in response", async () => {
    const response = await BOOK_POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: [
          {
            name: "  John Doe  ",
            email: "  JOHN@EXAMPLE.COM ",
            contactNo: " 9876543210 ",
          },
          {
            name: "Jane Doe",
            email: "jane@example.com",
            contactNo: "+91 9876543211",
          },
        ],
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as BookResponseBody;

    expect(response.status).toBe(201);
    expect(payload.booking?.totalTickets).toBe(2);
    expect(payload.tickets).toHaveLength(2);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(8);

    expect(payload.tickets?.[0]).toMatchObject({
      attendeeName: "John Doe",
      attendeeEmail: "john@example.com",
      attendeeContactNo: "9876543210",
    });
    expect(payload.tickets?.[1]).toMatchObject({
      attendeeName: "Jane Doe",
      attendeeEmail: "jane@example.com",
      attendeeContactNo: "+91 9876543211",
    });

    const storedTickets = Array.from(ticketsStore.values());
    expect(storedTickets).toHaveLength(2);
    expect(storedTickets[0]).toMatchObject({
      attendeeName: "John Doe",
      attendeeEmail: "john@example.com",
      attendeeContactNo: "9876543210",
    });
    expect(storedTickets[1]).toMatchObject({
      attendeeName: "Jane Doe",
      attendeeEmail: "jane@example.com",
      attendeeContactNo: "+91 9876543211",
    });
  });

  it("2, 3, 4 & 11. Rejects missing attendees or mismatched attendee count without creating bookings, tickets, or changing seats", async () => {
    const invalidBodies = [
      { tickets: 2 },
      { tickets: 2, attendees: null },
      { tickets: 2, attendees: [] },
      { tickets: 2, attendees: [TWO_ATTENDEES[0]] },
      {
        tickets: 1,
        attendees: TWO_ATTENDEES,
      },
    ];

    for (const body of invalidBodies) {
      const response = await BOOK_POST(
        createBookRequest(EVENT_ID, body),
        createContext(EVENT_ID),
      );
      const payload = (await response.json()) as BookResponseBody;
      expect(response.status).toBe(400);
      expect(payload.error).toBeDefined();
    }

    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);
  });

  it("5, 6, 7 & 11. Rejects missing attendee fields, invalid emails, and invalid contact numbers without mutating database state", async () => {
    const invalidAttendeePayloads = [
      {
        tickets: 1,
        attendees: [{ name: "   ", email: "a@b.com", contactNo: "9876543210" }],
      },
      {
        tickets: 1,
        attendees: [{ name: "John", email: "", contactNo: "9876543210" }],
      },
      {
        tickets: 1,
        attendees: [{ name: "John", email: "john@example.com", contactNo: "" }],
      },
      {
        tickets: 1,
        attendees: [
          { name: "John", email: "not-an-email", contactNo: "9876543210" },
        ],
      },
      {
        tickets: 1,
        attendees: [
          { name: "John", email: "john@", contactNo: "9876543210" },
        ],
      },
      {
        tickets: 1,
        attendees: [
          { name: "John", email: "john@example.com", contactNo: "123" },
        ],
      },
      {
        tickets: 1,
        attendees: [
          { name: "John", email: "john@example.com", contactNo: "abcdefghij" },
        ],
      },
    ];

    for (const body of invalidAttendeePayloads) {
      const response = await BOOK_POST(
        createBookRequest(EVENT_ID, body),
        createContext(EVENT_ID),
      );
      expect(response.status).toBe(400);
    }

    expect(bookingsStore.size).toBe(0);
    expect(ticketsStore.size).toBe(0);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);
  });

  it("13. Preserves booking and cancellation compatibility while retaining attendee details on cancelled tickets", async () => {
    const bookRes = await BOOK_POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: TWO_ATTENDEES,
      }),
      createContext(EVENT_ID),
    );
    const bookPayload = (await bookRes.json()) as BookResponseBody;

    expect(bookRes.status).toBe(201);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(8);

    const bookingId = bookPayload.booking?.id ?? "";
    const cancelRes = await CANCEL_POST(
      createCancelRequest(bookingId),
      createContext(bookingId),
    );
    expect(cancelRes.status).toBe(200);
    expect(eventsStore.get(EVENT_ID)?.availableSpots).toBe(10);

    const storedTickets = Array.from(ticketsStore.values());
    expect(storedTickets).toHaveLength(2);
    expect(storedTickets.every((t) => t.status === "CANCELLED")).toBe(true);
    expect(storedTickets[0].attendeeName).toBe("John Doe");
    expect(storedTickets[1].attendeeName).toBe("Jane Doe");
  });
});
