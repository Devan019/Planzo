import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindById,
  mockFindByIdAndDelete,
  mockBookingCountDocuments,
  mockCancelEventAndActiveBookings,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindById: vi.fn(),
  mockFindByIdAndDelete: vi.fn(),
  mockBookingCountDocuments: vi.fn(),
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
    findByIdAndDelete: mockFindByIdAndDelete,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {},
}));

import mongoose from "mongoose";
import { DELETE } from "@/app/api/events/[id]/route";

const EVENT_ID = "6758c0010000000000000010";
const BOOKED_EVENT_ID = "6758c0010000000000000015";
const MISSING_EVENT_ID = "6758c0010000000000000404";

interface StoredEventRecord {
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

function makeEventRecord(id: string): StoredEventRecord {
  return {
    _id: { toString: () => id },
    organizerId: { toString: () => "507f1f77bcf86cd799439011" },
    categoryId: { toString: () => "6758c0010000000000000001" },
    title: "Planzo Winter Summit",
    description: "Full-day developer conference.",
    eventCode: `CODE-${id.slice(-4).toUpperCase()}`,
    eventType: "ONLINE",
    status: "DRAFT",
    visibility: "PUBLIC",
    totalSpots: 100,
    availableSpots: 100,
    amount: 75,
    currency: "INR",
    startDate: new Date("2026-12-25T09:00:00.000Z"),
    endDate: new Date("2026-12-25T17:00:00.000Z"),
    registrationStartDate: new Date("2026-12-12T00:00:00.000Z"),
    registrationEndDate: new Date("2026-12-24T23:59:59.000Z"),
  };
}

function createDeleteRequest(eventId: string): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}`, {
    method: "DELETE",
  });
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

describe("DELETE /api/events/:id", () => {
  let eventsStore: Map<string, StoredEventRecord>;

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindById.mockReset();
    mockFindByIdAndDelete.mockReset();
    mockBookingCountDocuments.mockReset();
    mockCancelEventAndActiveBookings.mockReset();

    eventsStore = new Map<string, StoredEventRecord>([
      [EVENT_ID, makeEventRecord(EVENT_ID)],
      [BOOKED_EVENT_ID, makeEventRecord(BOOKED_EVENT_ID)],
    ]);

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
    mockBookingCountDocuments.mockResolvedValue(0);

    mockFindById.mockImplementation(
      async (id: string) => eventsStore.get(id) ?? null,
    );
    mockFindByIdAndDelete.mockImplementation(async (id: string) => {
      const existing = eventsStore.get(id) ?? null;
      if (existing) {
        eventsStore.delete(id);
      }
      return existing;
    });
  });

  it("allows an admin to hard-delete an existing event without bookings", async () => {
    const response = await DELETE(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as { action?: string };
    expect(response.status).toBe(200);
    expect(payload.action).toBe("DELETED");
    expect(eventsStore.has(EVENT_ID)).toBe(false);
    expect(mockCancelEventAndActiveBookings).not.toHaveBeenCalled();
  });

  it("soft-cancels the event and automatically cancels active bookings/tickets while preserving booking history when bookings exist", async () => {
    const originalModels = mongoose.models;
    Object.defineProperty(mongoose, "models", {
      value: {
        ...originalModels,
        Booking: { countDocuments: mockBookingCountDocuments },
      },
      configurable: true,
    });
    mockBookingCountDocuments.mockResolvedValueOnce(3);
    const bookedEvent = eventsStore.get(BOOKED_EVENT_ID)!;
    const cancelledDoc = { ...bookedEvent, status: "CANCELLED" };
    mockCancelEventAndActiveBookings.mockResolvedValueOnce({
      event: cancelledDoc,
      alreadyCancelled: false,
      cancelledBookingsCount: 2,
      cancelledTicketsCount: 4,
      restoredSeatsCount: 4,
    });

    try {
      const response = await DELETE(
        createDeleteRequest(BOOKED_EVENT_ID),
        createContext(BOOKED_EVENT_ID),
      );
      const payload = (await response.json()) as {
        action?: string;
        cancelledBookingsCount?: number;
        cancelledTicketsCount?: number;
        event?: { status?: string };
        message?: string;
      };

      expect(response.status).toBe(200);
      expect(payload.action).toBe("CANCELLED");
      expect(payload.cancelledBookingsCount).toBe(2);
      expect(payload.cancelledTicketsCount).toBe(4);
      expect(payload.event?.status).toBe("CANCELLED");
      expect(payload.message).toMatch(/cancelled/i);
      expect(eventsStore.has(BOOKED_EVENT_ID)).toBe(true);
      expect(mockFindByIdAndDelete).not.toHaveBeenCalled();
      expect(mockCancelEventAndActiveBookings).toHaveBeenCalledWith(
        BOOKED_EVENT_ID,
      );
    } finally {
      Object.defineProperty(mongoose, "models", {
        value: originalModels,
        configurable: true,
      });
    }
  });

  it("returns 401 Unauthorized and 403 Forbidden appropriately", async () => {
    mockAuth.mockResolvedValueOnce(null);
    expect(
      (await DELETE(createDeleteRequest(EVENT_ID), createContext(EVENT_ID)))
        .status,
    ).toBe(401);

    mockAuth.mockResolvedValueOnce({
      user: { id: "u1", name: "User", email: "u@test.com", role: "user" },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    expect(
      (await DELETE(createDeleteRequest(EVENT_ID), createContext(EVENT_ID)))
        .status,
    ).toBe(403);
  });

  it("returns 404 for non-existent event and 400 for invalid IDs", async () => {
    expect(
      (
        await DELETE(
          createDeleteRequest(MISSING_EVENT_ID),
          createContext(MISSING_EVENT_ID),
        )
      ).status,
    ).toBe(404);

    expect(
      (
        await DELETE(
          createDeleteRequest("not-an-id"),
          createContext("not-an-id"),
        )
      ).status,
    ).toBe(400);
  });

  it("returns 500 without leaking credentials on database failures", async () => {
    mockConnectToDatabase.mockRejectedValueOnce(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const res = await DELETE(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const payload = (await res.json()) as { error?: string };

    expect(res.status).toBe(500);
    expect(payload.error).not.toContain("topsecret");
  });
});
