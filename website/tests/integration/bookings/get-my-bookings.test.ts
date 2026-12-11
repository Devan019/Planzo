import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockBookingFind,
  mockTicketFind,
  mockEventFind,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockBookingFind: vi.fn(),
  mockTicketFind: vi.fn(),
  mockEventFind: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/booking", () => ({
  BOOKING_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Booking: {
    find: mockBookingFind,
  },
}));

vi.mock("@/models/ticket", () => ({
  TICKET_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Ticket: {
    find: mockTicketFind,
  },
}));

vi.mock("@/models/event", () => ({
  Event: {
    find: mockEventFind,
  },
}));

import { GET } from "@/app/api/bookings/me/route";

const USER_ONE_ID = "6758c0010000000000000101";
const USER_TWO_ID = "6758c0010000000000000102";
const USER_NO_BOOKINGS_ID = "6758c0010000000000000103";

const EVENT_ONE_ID = "6758c0010000000000000010";
const EVENT_TWO_ID = "6758c0010000000000000011";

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
  venueName?: string;
  city?: string;
  onlineMeetingUrl?: string;
}

interface StoredBooking {
  _id: { toString(): string };
  userId: { toString(): string };
  eventId: { toString(): string } | StoredEvent;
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
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeContactNo?: string;
  createdAt: Date;
  updatedAt: Date;
}

interface MyBookingsResponseBody {
  bookings?: Array<{
    id: string;
    userId: string;
    eventId: string;
    totalTickets: number;
    totalAmount: number;
    currency: string;
    status: string;
    createdAt: string;
    event?: {
      id: string;
      title: string;
      eventCode: string;
      eventType: string;
      startDate: string;
      endDate: string;
    } | null;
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
  }>;
  error?: string;
}

function matchesIdFilter(
  value: { toString(): string } | string,
  filterVal: unknown,
): boolean {
  const str = typeof value === "string" ? value : value.toString();
  if (typeof filterVal === "string") {
    return str === filterVal;
  }
  if (
    typeof filterVal === "object" &&
    filterVal !== null &&
    "$in" in filterVal &&
    Array.isArray((filterVal as { $in: unknown[] }).$in)
  ) {
    const allowed = (filterVal as { $in: unknown[] }).$in.map((v) =>
      typeof v === "string" ? v : String(v),
    );
    return allowed.includes(str);
  }
  if (filterVal && typeof (filterVal as { toString?: () => string }).toString === "function") {
    return str === (filterVal as { toString(): string }).toString();
  }
  return false;
}

function makeChainableQuery<T extends object>(
  getItems: () => T[],
  populateFn?: (items: T[], path: string) => T[],
) {
  let items = getItems();

  const chain = {
    populate: (path: string) => {
      if (populateFn) {
        items = populateFn(items, path);
      }
      return chain;
    },
    sort: (sortSpec: Record<string, 1 | -1>) => {
      const entries = Object.entries(sortSpec);
      if (entries.length > 0) {
        const [field, dir] = entries[0];
        items = [...items].sort((a, b) => {
          const av = (a as Record<string, unknown>)[field];
          const bv = (b as Record<string, unknown>)[field];
          const at = av instanceof Date ? av.getTime() : Number(av ?? 0);
          const bt = bv instanceof Date ? bv.getTime() : Number(bv ?? 0);
          return (at - bt) * dir;
        });
      }
      return chain;
    },
    lean: () => Promise.resolve(items),
    then: (
      onFulfilled?: (val: T[]) => unknown,
      onRejected?: (err: unknown) => unknown,
    ) => Promise.resolve(items).then(onFulfilled, onRejected),
  };

  return chain;
}

describe("GET /api/bookings/me", () => {
  let eventsStore: Map<string, StoredEvent>;
  let bookingsStore: StoredBooking[];
  let ticketsStore: StoredTicket[];

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockBookingFind.mockReset();
    mockTicketFind.mockReset();
    mockEventFind.mockReset();

    eventsStore = new Map<string, StoredEvent>([
      [
        EVENT_ONE_ID,
        {
          _id: { toString: () => EVENT_ONE_ID },
          organizerId: { toString: () => "507f1f77bcf86cd799439011" },
          categoryId: { toString: () => "6758c0010000000000000001" },
          title: "India Cloud & AI Summit 2026",
          description: "Flagship AI summit.",
          eventCode: "EVT-2026-CLDAI1",
          eventType: "ONLINE",
          status: "PUBLISHED",
          visibility: "PUBLIC",
          totalSpots: 200,
          availableSpots: 150,
          amount: 1499,
          currency: "INR",
          startDate: new Date("2026-12-25T09:00:00.000Z"),
          endDate: new Date("2026-12-25T17:00:00.000Z"),
          registrationStartDate: new Date("2026-12-10T00:00:00.000Z"),
          registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
          onlineMeetingUrl: "https://meet.planzo.in/cloud-ai",
        },
      ],
      [
        EVENT_TWO_ID,
        {
          _id: { toString: () => EVENT_TWO_ID },
          organizerId: { toString: () => "507f1f77bcf86cd799439011" },
          categoryId: { toString: () => "6758c0010000000000000002" },
          title: "Bengaluru Design Workshop",
          description: "Hands-on studio workshop.",
          eventCode: "EVT-2026-BLRDS2",
          eventType: "OFFLINE",
          status: "PUBLISHED",
          visibility: "PUBLIC",
          totalSpots: 80,
          availableSpots: 20,
          amount: 799,
          currency: "INR",
          startDate: new Date("2026-12-28T09:00:00.000Z"),
          endDate: new Date("2026-12-28T17:00:00.000Z"),
          registrationStartDate: new Date("2026-12-10T00:00:00.000Z"),
          registrationEndDate: new Date("2026-12-27T23:59:59.000Z"),
          venueName: "Indiranagar Studio",
          city: "Bengaluru",
        },
      ],
    ]);

    bookingsStore = [
      {
        _id: { toString: () => "6758c0020000000000000001" },
        userId: { toString: () => USER_ONE_ID },
        eventId: { toString: () => EVENT_ONE_ID },
        totalTickets: 2,
        totalAmount: 2998,
        currency: "INR",
        status: "PENDING",
        createdAt: new Date("2026-12-11T04:00:00.000Z"),
        updatedAt: new Date("2026-12-11T04:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0020000000000000002" },
        userId: { toString: () => USER_ONE_ID },
        eventId: { toString: () => EVENT_TWO_ID },
        totalTickets: 1,
        totalAmount: 799,
        currency: "INR",
        status: "CONFIRMED",
        createdAt: new Date("2026-12-11T03:00:00.000Z"),
        updatedAt: new Date("2026-12-11T03:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0020000000000000003" },
        userId: { toString: () => USER_ONE_ID },
        eventId: { toString: () => EVENT_ONE_ID },
        totalTickets: 1,
        totalAmount: 1499,
        currency: "INR",
        status: "CANCELLED",
        createdAt: new Date("2026-12-11T02:00:00.000Z"),
        updatedAt: new Date("2026-12-11T02:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0020000000000000004" },
        userId: { toString: () => USER_ONE_ID },
        eventId: { toString: () => EVENT_TWO_ID },
        totalTickets: 1,
        totalAmount: 799,
        currency: "INR",
        status: "EXPIRED",
        createdAt: new Date("2026-12-11T01:00:00.000Z"),
        updatedAt: new Date("2026-12-11T01:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0020000000000000099" },
        userId: { toString: () => USER_TWO_ID },
        eventId: { toString: () => EVENT_ONE_ID },
        totalTickets: 3,
        totalAmount: 4497,
        currency: "INR",
        status: "CONFIRMED",
        createdAt: new Date("2026-12-11T05:00:00.000Z"),
        updatedAt: new Date("2026-12-11T05:00:00.000Z"),
      },
    ];

    ticketsStore = [
      {
        _id: { toString: () => "6758c0030000000000000001" },
        bookingId: { toString: () => "6758c0020000000000000001" },
        eventId: { toString: () => EVENT_ONE_ID },
        userId: { toString: () => USER_ONE_ID },
        ticketCode: "TKT-2026-USR1A001",
        status: "PENDING",
        attendeeName: "John Doe",
        attendeeEmail: "john@example.com",
        attendeeContactNo: "9876543210",
        createdAt: new Date("2026-12-11T04:00:00.000Z"),
        updatedAt: new Date("2026-12-11T04:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0030000000000000002" },
        bookingId: { toString: () => "6758c0020000000000000001" },
        eventId: { toString: () => EVENT_ONE_ID },
        userId: { toString: () => USER_ONE_ID },
        ticketCode: "TKT-2026-USR1A002",
        status: "PENDING",
        attendeeName: "Jane Doe",
        attendeeEmail: "jane@example.com",
        attendeeContactNo: "9876543211",
        createdAt: new Date("2026-12-11T04:00:00.000Z"),
        updatedAt: new Date("2026-12-11T04:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0030000000000000003" },
        bookingId: { toString: () => "6758c0020000000000000002" },
        eventId: { toString: () => EVENT_TWO_ID },
        userId: { toString: () => USER_ONE_ID },
        ticketCode: "TKT-2026-USR1B001",
        status: "CONFIRMED",
        createdAt: new Date("2026-12-11T03:00:00.000Z"),
        updatedAt: new Date("2026-12-11T03:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0030000000000000004" },
        bookingId: { toString: () => "6758c0020000000000000003" },
        eventId: { toString: () => EVENT_ONE_ID },
        userId: { toString: () => USER_ONE_ID },
        ticketCode: "TKT-2026-USR1C001",
        status: "CANCELLED",
        createdAt: new Date("2026-12-11T02:00:00.000Z"),
        updatedAt: new Date("2026-12-11T02:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0030000000000000005" },
        bookingId: { toString: () => "6758c0020000000000000004" },
        eventId: { toString: () => EVENT_TWO_ID },
        userId: { toString: () => USER_ONE_ID },
        ticketCode: "TKT-2026-USR1D001",
        status: "EXPIRED",
        createdAt: new Date("2026-12-11T01:00:00.000Z"),
        updatedAt: new Date("2026-12-11T01:00:00.000Z"),
      },
      {
        _id: { toString: () => "6758c0030000000000000099" },
        bookingId: { toString: () => "6758c0020000000000000099" },
        eventId: { toString: () => EVENT_ONE_ID },
        userId: { toString: () => USER_TWO_ID },
        ticketCode: "TKT-2026-USR2A001",
        status: "CONFIRMED",
        createdAt: new Date("2026-12-11T05:00:00.000Z"),
        updatedAt: new Date("2026-12-11T05:00:00.000Z"),
      },
    ];

    mockAuth.mockResolvedValue({
      user: {
        id: USER_ONE_ID,
        name: "Aarav Sharma",
        email: "aarav@planzo.in",
        role: "user",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});

    mockBookingFind.mockImplementation((filter: Record<string, unknown> = {}) =>
      makeChainableQuery(
        () =>
          bookingsStore
            .filter((b) => {
              if (
                filter.userId !== undefined &&
                !matchesIdFilter(b.userId, filter.userId)
              ) {
                return false;
              }
              if (
                filter.status !== undefined &&
                b.status !== filter.status
              ) {
                return false;
              }
              return true;
            })
            .map((b) => ({ ...b })),
        (items, path) => {
          if (path === "eventId") {
            return items.map((item) => {
              const evId =
                typeof item.eventId === "string"
                  ? item.eventId
                  : "_id" in item.eventId
                    ? item.eventId._id.toString()
                    : item.eventId.toString();
              const eventDoc = eventsStore.get(evId);
              return eventDoc ? { ...item, eventId: eventDoc } : item;
            });
          }
          return items;
        },
      ),
    );

    mockTicketFind.mockImplementation((filter: Record<string, unknown> = {}) =>
      makeChainableQuery(() =>
        ticketsStore
          .filter((t) => {
            if (
              filter.bookingId !== undefined &&
              !matchesIdFilter(t.bookingId, filter.bookingId)
            ) {
              return false;
            }
            if (
              filter.userId !== undefined &&
              !matchesIdFilter(t.userId, filter.userId)
            ) {
              return false;
            }
            return true;
          })
          .map((t) => ({ ...t })),
      ),
    );

    mockEventFind.mockImplementation((filter: Record<string, unknown> = {}) =>
      makeChainableQuery(() =>
        Array.from(eventsStore.values()).filter((e) => {
          if (filter._id !== undefined && !matchesIdFilter(e._id, filter._id)) {
            return false;
          }
          return true;
        }),
      ),
    );
  });

  it("1, 2, 3 & 11. Retrieves authenticated user's bookings with 200 OK, required fields, and valid data types", async () => {
    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(Array.isArray(payload.bookings)).toBe(true);
    expect(payload.bookings).toHaveLength(4);

    const firstBooking = payload.bookings?.[0];
    expect(firstBooking).toBeDefined();
    expect(typeof firstBooking?.id).toBe("string");
    expect(firstBooking?.userId).toBe(USER_ONE_ID);
    expect(typeof firstBooking?.eventId).toBe("string");
    expect(typeof firstBooking?.totalTickets).toBe("number");
    expect(typeof firstBooking?.totalAmount).toBe("number");
    expect(typeof firstBooking?.status).toBe("string");
    expect(typeof firstBooking?.createdAt).toBe("string");
    expect(Number.isNaN(Date.parse(firstBooking?.createdAt ?? ""))).toBe(false);
  });

  it("4. Includes associated event information for each booking", async () => {
    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    const cloudBooking = payload.bookings?.find(
      (b) => b.id === "6758c0020000000000000001",
    );
    expect(cloudBooking?.eventId).toBe(EVENT_ONE_ID);
    expect(cloudBooking?.event).toMatchObject({
      id: EVENT_ONE_ID,
      title: "India Cloud & AI Summit 2026",
      eventCode: "EVT-2026-CLDAI1",
      eventType: "ONLINE",
    });
  });

  it("5. Includes associated tickets and their details for each booking", async () => {
    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    const twoTicketBooking = payload.bookings?.find(
      (b) => b.id === "6758c0020000000000000001",
    );
    expect(Array.isArray(twoTicketBooking?.tickets)).toBe(true);
    expect(twoTicketBooking?.tickets).toHaveLength(2);
    expect(twoTicketBooking?.tickets?.map((t) => t.ticketCode)).toEqual(
      expect.arrayContaining(["TKT-2026-USR1A001", "TKT-2026-USR1A002"]),
    );
    for (const ticket of twoTicketBooking?.tickets ?? []) {
      expect(ticket.bookingId).toBe("6758c0020000000000000001");
      expect(ticket.eventId).toBe(EVENT_ONE_ID);
      expect(ticket.userId).toBe(USER_ONE_ID);
      expect(typeof ticket.status).toBe("string");
    }
    expect(twoTicketBooking?.tickets?.[0]).toMatchObject({
      attendeeName: "John Doe",
      attendeeEmail: "john@example.com",
      attendeeContactNo: "9876543210",
    });
    expect(twoTicketBooking?.tickets?.[1]).toMatchObject({
      attendeeName: "Jane Doe",
      attendeeEmail: "jane@example.com",
      attendeeContactNo: "9876543211",
    });
  });

  it("6. Returns an empty bookings array when the authenticated user has no bookings", async () => {
    mockAuth.mockResolvedValueOnce({
      user: {
        id: USER_NO_BOOKINGS_ID,
        name: "Priya Patel",
        email: "priya@planzo.in",
        role: "user",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });

    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    expect(payload.bookings).toEqual([]);
  });

  it("7. Returns 401 Unauthorized when user is not authenticated", async () => {
    mockAuth.mockResolvedValueOnce(null);

    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("8. Ensures users cannot access another user's bookings or tickets", async () => {
    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    const returnedIds = (payload.bookings ?? []).map((b) => b.id);
    expect(returnedIds).not.toContain("6758c0020000000000000099");
    expect(
      (payload.bookings ?? []).every((b) => b.userId === USER_ONE_ID),
    ).toBe(true);

    const allTicketCodes = (payload.bookings ?? []).flatMap((b) =>
      (b.tickets ?? []).map((t) => t.ticketCode),
    );
    expect(allTicketCodes).not.toContain("TKT-2026-USR2A001");
  });

  it("9 & 10. Returns bookings across PENDING, CONFIRMED, CANCELLED, and EXPIRED statuses without excluding cancelled or expired", async () => {
    const response = await GET();
    const payload = (await response.json()) as MyBookingsResponseBody;

    expect(response.status).toBe(200);
    const statuses = (payload.bookings ?? []).map((b) => b.status);
    expect(statuses).toEqual(
      expect.arrayContaining(["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"]),
    );
  });
});
