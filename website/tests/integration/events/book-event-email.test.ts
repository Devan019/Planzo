import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {v4 as uuidv4} from "uuid";

const {
  mockAuth,
  mockConnectToDatabase,
  mockSupportsMongoTransactions,
  mockStartSession,
  mockEventFindById,
  mockEventFindOneAndUpdate,
  mockBookingCreate,
  mockTicketInsertMany,
  mockResendSend,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockSupportsMongoTransactions: vi.fn(),
  mockStartSession: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
  mockBookingCreate: vi.fn(),
  mockTicketInsertMany: vi.fn(),
  mockResendSend: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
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
  EVENT_STATUSES: ["DRAFT", "PUBLISHED", "CANCELLED", "COMPLETED"],
  Event: {
    findById: mockEventFindById,
    findOneAndUpdate: mockEventFindOneAndUpdate,
  },
}));

vi.mock("@/models/booking", () => ({
  BOOKING_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Booking: {
    create: mockBookingCreate,
    findOne: vi.fn().mockResolvedValue(null),
  },
}));

vi.mock("@/models/ticket", () => ({
  TICKET_STATUSES: ["PENDING", "CONFIRMED", "CANCELLED", "EXPIRED"],
  Ticket: {
    insertMany: mockTicketInsertMany,
  },
}));

vi.mock("resend", () => ({
  Resend: class MockResend {
    emails = {
      send: mockResendSend,
    };
  },
}));

import { POST } from "@/app/api/events/[id]/book/route";
import { clearSentEmailDeduplicationCache } from "@/lib/email/resend";

const EVENT_ID = "6758c0010000000000000010";
const USER_ID = "6758c0010000000000000101";

interface StoredEvent {
  _id: { toString(): string };
  title: string;
  eventCode: string;
  eventType: string;
  status: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  currency: string;
  startDate: Date;
  endDate: Date;
  venueName?: string;
  city?: string;
  onlineMeetingUrl?: string;
}

function makeObjectIdHex(seed: number): string {
  return `6758c009${seed.toString(16).padStart(16, "0")}`;
}

function createBookRequest(
  eventId: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}/book`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("POST /api/events/:id/book — Resend ticket confirmation emails", () => {
  const originalApiKey = process.env.RESEND_API_KEY;
  let storedEvent: StoredEvent;
  let idCounter: number;

  beforeEach(() => {
    vi.clearAllMocks();
    clearSentEmailDeduplicationCache();
    process.env.RESEND_API_KEY = "re_test_booking_key";
    idCounter = 1;

    storedEvent = {
      _id: { toString: () => EVENT_ID },
      title: "Planzo Tech Conference",
      eventCode: "EVT-2026-TECH01",
      eventType: "HYBRID",
      status: "PUBLISHED",
      totalSpots: 50,
      availableSpots: 10,
      amount: 500,
      currency: "INR",
      startDate: new Date(Date.now() + 7 * 86_400_000),
      endDate: new Date(Date.now() + 8 * 86_400_000),
      venueName: "Indiranagar Hall",
      city: "Bengaluru",
      onlineMeetingUrl: "https://meet.planzo.in/tech-conf",
    };

    mockAuth.mockResolvedValue({
      user: {
        id: USER_ID,
        name: "Aarav Sharma",
        email: "aarav@planzo.in",
        role: "user",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});
    mockSupportsMongoTransactions.mockResolvedValue(true);

    mockStartSession.mockResolvedValue({
      startTransaction: vi.fn(),
      commitTransaction: vi.fn(async () => {}),
      abortTransaction: vi.fn(async () => {}),
      endSession: vi.fn(async () => {}),
    });

    mockEventFindById.mockImplementation(async (id: string) =>
      id === EVENT_ID ? storedEvent : null,
    );

    mockEventFindOneAndUpdate.mockImplementation(
      async (
        filter: Record<string, unknown>,
        update: { $inc?: { availableSpots?: number } },
      ) => {
        if (String(filter._id) !== EVENT_ID) return null;
        if (filter.status && storedEvent.status !== filter.status) return null;
        const requiredSpots =
          (filter.availableSpots as { $gte?: number } | undefined)?.$gte ?? 0;
        if (storedEvent.availableSpots < requiredSpots) return null;
        storedEvent.availableSpots += update.$inc?.availableSpots ?? 0;
        return storedEvent;
      },
    );

    mockBookingCreate.mockImplementation(
      async (docs: Array<Record<string, unknown>>) =>
        docs.map((raw) => ({
          ...raw,
          _id: { toString: () => makeObjectIdHex(idCounter++) },
          createdAt: new Date(),
        })),
    );

    mockTicketInsertMany.mockImplementation(
      async (docs: Array<Record<string, unknown>>) =>
        docs.map((raw) => ({
          ...raw,
          _id: { toString: () => makeObjectIdHex(idCounter++) },
          createdAt: new Date(),
        })),
    );

    mockResendSend.mockResolvedValue({
      data: { id: "msg_booking_ok" },
      error: null,
    });
  });

  afterEach(() => {
    if (originalApiKey === undefined) {
      delete process.env.RESEND_API_KEY;
    } else {
      process.env.RESEND_API_KEY = originalApiKey;
    }
  });

  it("sends a separate confirmation email to each attendee with their own ticket code, name, booking reference, and event details", async () => {
    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 2,
        attendees: [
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
        ],
      }),
      createContext(EVENT_ID),
    );

    const payload = (await response.json()) as {
      booking?: { id: string };
      tickets?: Array<{
        ticketCode: string;
        attendeeName: string;
        attendeeEmail: string;
      }>;
    };

    expect(response.status).toBe(201);
    expect(mockResendSend).toHaveBeenCalledTimes(2);

    const johnTicket = payload.tickets?.find(
      (t) => t.attendeeEmail === "john@example.com",
    );
    const janeTicket = payload.tickets?.find(
      (t) => t.attendeeEmail === "jane@example.com",
    );
    expect(johnTicket).toBeDefined();
    expect(janeTicket).toBeDefined();

    const sentPayloads = mockResendSend.mock.calls.map(
      (call) =>
        call[0] as {
          to?: string;
          subject?: string;
          html?: string;
          text?: string;
        },
    );

    const johnEmail = sentPayloads.find((m) => m.to === "john@example.com");
    const janeEmail = sentPayloads.find((m) => m.to === "jane@example.com");

    expect(johnEmail).toBeDefined();
    expect(`${johnEmail?.html ?? ""} ${johnEmail?.text ?? ""}`).toContain(
      "John Doe",
    );
    expect(`${johnEmail?.html ?? ""} ${johnEmail?.text ?? ""}`).toContain(
      johnTicket!.ticketCode,
    );
    expect(`${johnEmail?.html ?? ""} ${johnEmail?.text ?? ""}`).toContain(
      payload.booking!.id,
    );
    expect(`${johnEmail?.html ?? ""} ${johnEmail?.text ?? ""}`).toContain(
      "Planzo Tech Conference",
    );
    expect(`${johnEmail?.html ?? ""} ${johnEmail?.text ?? ""}`).not.toContain(
      janeTicket!.ticketCode,
    );

    expect(janeEmail).toBeDefined();
    expect(`${janeEmail?.html ?? ""} ${janeEmail?.text ?? ""}`).toContain(
      "Jane Doe",
    );
    expect(`${janeEmail?.html ?? ""} ${janeEmail?.text ?? ""}`).toContain(
      janeTicket!.ticketCode,
    );
    expect(`${janeEmail?.html ?? ""} ${janeEmail?.text ?? ""}`).toContain(
      payload.booking!.id,
    );
    expect(`${janeEmail?.html ?? ""} ${janeEmail?.text ?? ""}`).not.toContain(
      johnTicket!.ticketCode,
    );
  });

  it("does not send confirmation emails when validation fails, seats are exhausted, event is missing, or transaction fails", async () => {
    const badRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: [
          { name: "John Doe", email: "bad-email", contactNo: "9876543210" },
        ],
      }),
      createContext(EVENT_ID),
    );
    expect(badRes.status).toBe(400);

    storedEvent.availableSpots = 0;
    const soldOutRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: [
          {
            name: "John Doe",
            email: "john@example.com",
            contactNo: "9876543210",
          },
        ],
      }),
      createContext(EVENT_ID),
    );
    expect(soldOutRes.status).toBe(409);

    storedEvent.availableSpots = 10;
    mockTicketInsertMany.mockRejectedValueOnce(new Error("DB write failure"));
    const txFailRes = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: [
          {
            name: "John Doe",
            email: "john@example.com",
            contactNo: "9876543210",
          },
        ],
      }),
      createContext(EVENT_ID),
    );
    expect(txFailRes.status).toBe(500);

    expect(mockResendSend).not.toHaveBeenCalled();
  });

  it("keeps the confirmed booking intact and returns 201 even if Resend email delivery fails", async () => {
    mockResendSend.mockRejectedValueOnce(new Error("Resend API error"));

    const response = await POST(
      createBookRequest(EVENT_ID, {
        tickets: 1,
        attendees: [
          {
            name: "John Doe",
            email: "john@example.com",
            contactNo: "9876543210",
          },
        ],
      }),
      createContext(EVENT_ID),
    );

    expect(response.status).toBe(201);
    expect(mockResendSend).toHaveBeenCalledTimes(1);
  });

  it("does not send duplicate emails when booking requests with the same ticket set / idempotency key are retried", async () => {
    
    const idempotencyKey = uuidv4();

    storedEvent.availableSpots = 1;

    const attendeePayload = {
      tickets: 1,
      attendees: [
        {
          name: "John Doe",
          email: "john@example.com",
          contactNo: "9876543210",
        },
      ],
    };

    const [firstRes, secondRes] = await Promise.all([
      POST(
        createBookRequest(EVENT_ID, attendeePayload, {
          "Idempotency-Key": idempotencyKey,
        }),
        createContext(EVENT_ID),
      ),
      POST(
        createBookRequest(EVENT_ID, attendeePayload, {
          "Idempotency-Key": idempotencyKey,
        }),
        createContext(EVENT_ID),
      ),
    ]);

    const statuses = [firstRes.status, secondRes.status].sort((a, b) => a - b);
    expect(statuses[0]).toBe(201);
    expect(mockResendSend).toHaveBeenCalledTimes(1);
  });
});
