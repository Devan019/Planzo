import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindById,
  mockFindByIdAndDelete,
  mockFindOneAndDelete,
  mockDeleteOne,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindById: vi.fn(),
  mockFindByIdAndDelete: vi.fn(),
  mockFindOneAndDelete: vi.fn(),
  mockDeleteOne: vi.fn(),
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
    findOneAndDelete: mockFindOneAndDelete,
    deleteOne: mockDeleteOne,
  },
}));

import * as eventIdRoute from "@/app/api/events/[id]/route";

type DeleteHandler = (
  request: Request,
  context: { params: Promise<{ id: string }> },
) => Promise<Response>;

const DELETE = (eventIdRoute as { DELETE?: DeleteHandler }).DELETE;

const EVENT_ID = "6758c0010000000000000010";
const PARTIALLY_BOOKED_EVENT_ID = "6758c0010000000000000015";
const UNRELATED_EVENT_ID = "6758c0010000000000000020";
const MISSING_EVENT_ID = "6758c0010000000000000404";

interface StoredEventRecord {
  _id: { toString(): string };
  organizerId: { toString(): string };
  title: string;
  description: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  eventCode: string;
  status: string;
  startDate: Date;
  endDate: Date;
  createdAt: Date;
  updatedAt: Date;
  deleteOne: () => Promise<{ deletedCount: number }>;
}

interface DeleteEventResponseBody {
  event?: { id: string };
  message?: string;
  deleted?: boolean;
  error?: string;
  errors?: Record<string, string>;
}

function createDeleteRequest(eventId: string): Request {
  return new Request(`http://localhost:3000/api/events/${eventId}`, {
    method: "DELETE",
  });
}

function createContext(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

function requireDeleteHandler(): DeleteHandler {
  if (typeof DELETE !== "function") {
    throw new Error(
      "DELETE handler is not exported from @/app/api/events/[id]/route.",
    );
  }
  return DELETE;
}

describe("DELETE /api/events/:id", () => {
  let eventsStore: Map<string, StoredEventRecord>;

  function makeEventRecord(
    id: string,
    overrides: Partial<Omit<StoredEventRecord, "_id" | "deleteOne">> = {},
  ): StoredEventRecord {
    return {
      _id: { toString: () => id },
      organizerId: { toString: () => "507f1f77bcf86cd799439011" },
      title: "Planzo Winter Summit",
      description: "Full-day developer conference.",
      totalSpots: 100,
      availableSpots: 100,
      amount: 75,
      eventCode: `CODE-${id.slice(-4).toUpperCase()}`,
      status: "DRAFT",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
      createdAt: new Date("2026-12-10T12:00:00.000Z"),
      updatedAt: new Date("2026-12-10T12:00:00.000Z"),
      deleteOne: async () => {
        const existed = eventsStore.delete(id);
        return { deletedCount: existed ? 1 : 0 };
      },
      ...overrides,
    };
  }

  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindById.mockReset();
    mockFindByIdAndDelete.mockReset();
    mockFindOneAndDelete.mockReset();
    mockDeleteOne.mockReset();

    eventsStore = new Map<string, StoredEventRecord>([
      [EVENT_ID, makeEventRecord(EVENT_ID)],
      [
        PARTIALLY_BOOKED_EVENT_ID,
        makeEventRecord(PARTIALLY_BOOKED_EVENT_ID, {
          title: "Partially Reserved Workshop",
          totalSpots: 100,
          availableSpots: 60,
          status: "PUBLISHED",
        }),
      ],
      [
        UNRELATED_EVENT_ID,
        makeEventRecord(UNRELATED_EVENT_ID, {
          organizerId: { toString: () => "507f1f77bcf86cd799439099" },
          title: "Unrelated Spring Meetup",
          totalSpots: 50,
          availableSpots: 45,
          status: "PUBLISHED",
        }),
      ],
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
    mockFindOneAndDelete.mockImplementation(
      async (filter: Record<string, unknown>) => {
        const id = typeof filter._id === "string" ? filter._id : "";
        const existing = eventsStore.get(id) ?? null;
        if (existing) {
          eventsStore.delete(id);
        }
        return existing;
      },
    );
    mockDeleteOne.mockImplementation(
      async (filter: Record<string, unknown>) => {
        const id = typeof filter._id === "string" ? filter._id : "";
        const existed = eventsStore.delete(id);
        return { deletedCount: existed ? 1 : 0 };
      },
    );
  });

  it("allows an admin to delete an existing event and removes it from the database", async () => {
    const handler = requireDeleteHandler();

    const response = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );

    expect([200, 204]).toContain(response.status);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(eventsStore.has(EVENT_ID)).toBe(false);

    if (response.status === 200) {
      const payload = (await response.json()) as DeleteEventResponseBody;
      expect(payload.error).toBeUndefined();
    }
  });

  it("returns 401 Unauthorized for unauthenticated requests without touching the database", async () => {
    const handler = requireDeleteHandler();
    mockAuth.mockResolvedValue(null);

    const response = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as DeleteEventResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockFindById).not.toHaveBeenCalled();
    expect(mockFindByIdAndDelete).not.toHaveBeenCalled();
    expect(mockDeleteOne).not.toHaveBeenCalled();
    expect(eventsStore.has(EVENT_ID)).toBe(true);
  });

  it("returns 403 Forbidden for non-admin users without touching the database", async () => {
    const handler = requireDeleteHandler();

    for (const role of ["user", "organizer"]) {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_001",
          name: "Non Admin",
          email: "user@planzo.test",
          role,
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      const response = await handler(
        createDeleteRequest(EVENT_ID),
        createContext(EVENT_ID),
      );
      const payload = (await response.json()) as DeleteEventResponseBody;

      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/admin|forbidden/i);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(eventsStore.has(EVENT_ID)).toBe(true);
    }
  });

  it("returns 404 Not Found when deleting a non-existent event", async () => {
    const handler = requireDeleteHandler();

    const response = await handler(
      createDeleteRequest(MISSING_EVENT_ID),
      createContext(MISSING_EVENT_ID),
    );
    const payload = (await response.json()) as DeleteEventResponseBody;

    expect(response.status).toBe(404);
    expect(payload.error).toMatch(/not found/i);
    expect(eventsStore.size).toBe(3);
  });

  it("returns 404 Not Found when deleting the same event a second time", async () => {
    const handler = requireDeleteHandler();

    const firstResponse = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    expect([200, 204]).toContain(firstResponse.status);
    expect(eventsStore.has(EVENT_ID)).toBe(false);

    const secondResponse = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const secondPayload =
      (await secondResponse.json()) as DeleteEventResponseBody;

    expect(secondResponse.status).toBe(404);
    expect(secondPayload.error).toMatch(/not found/i);
  });

  it("returns 400 Bad Request for invalid event IDs", async () => {
    const handler = requireDeleteHandler();

    for (const invalidId of ["not-an-object-id", "123", "   "]) {
      const response = await handler(
        createDeleteRequest(invalidId),
        createContext(invalidId),
      );
      const payload = (await response.json()) as DeleteEventResponseBody;

      expect(response.status).toBe(400);
      expect(payload.error).toBeDefined();
    }

    expect(eventsStore.size).toBe(3);
  });

  it("deletes an event with reserved spots cleanly under existing Event schema (no Booking/Registration model exists)", async () => {
    const handler = requireDeleteHandler();

    const response = await handler(
      createDeleteRequest(PARTIALLY_BOOKED_EVENT_ID),
      createContext(PARTIALLY_BOOKED_EVENT_ID),
    );

    expect([200, 204]).toContain(response.status);
    expect(eventsStore.has(PARTIALLY_BOOKED_EVENT_ID)).toBe(false);
  });

  it("leaves unrelated events and their data completely unchanged", async () => {
    const handler = requireDeleteHandler();
    const unrelatedSnapshot = {
      ...eventsStore.get(UNRELATED_EVENT_ID),
    };

    const response = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );

    expect([200, 204]).toContain(response.status);
    expect(eventsStore.has(EVENT_ID)).toBe(false);

    const remainingUnrelated = eventsStore.get(UNRELATED_EVENT_ID);
    expect(remainingUnrelated).toBeDefined();
    expect(remainingUnrelated?.title).toBe(unrelatedSnapshot.title);
    expect(remainingUnrelated?.totalSpots).toBe(unrelatedSnapshot.totalSpots);
    expect(remainingUnrelated?.availableSpots).toBe(
      unrelatedSnapshot.availableSpots,
    );
    expect(remainingUnrelated?.status).toBe(unrelatedSnapshot.status);
    expect(remainingUnrelated?.organizerId.toString()).toBe(
      "507f1f77bcf86cd799439099",
    );
  });

  it("handles database connection failures, CastError, and deletion errors without leaking internals", async () => {
    const handler = requireDeleteHandler();

    mockConnectToDatabase.mockRejectedValueOnce(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const dbConnResponse = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const dbConnPayload =
      (await dbConnResponse.json()) as DeleteEventResponseBody;

    expect(dbConnResponse.status).toBe(500);
    expect(dbConnPayload.error).toBeDefined();
    expect(dbConnPayload.error).not.toContain("topsecret");
    expect(dbConnPayload.error).not.toContain("mongodb://");
    expect(eventsStore.has(EVENT_ID)).toBe(true);

    const dbDeleteError = new Error("Write conflict on primary node");
    mockFindByIdAndDelete.mockRejectedValueOnce(dbDeleteError);
    mockFindOneAndDelete.mockRejectedValueOnce(dbDeleteError);
    mockDeleteOne.mockRejectedValueOnce(dbDeleteError);
    const targetRecord = eventsStore.get(EVENT_ID);
    if (targetRecord) {
      targetRecord.deleteOne = async () => {
        throw dbDeleteError;
      };
    }

    const deleteFailureResponse = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    const deleteFailurePayload =
      (await deleteFailureResponse.json()) as DeleteEventResponseBody;

    expect(deleteFailureResponse.status).toBe(500);
    expect(deleteFailurePayload.error).toBeDefined();
    expect(deleteFailurePayload.error).not.toContain("Write conflict");

    const castError = Object.assign(new Error("Cast to ObjectId failed"), {
      name: "CastError",
      path: "_id",
    });
    mockFindById.mockRejectedValueOnce(castError);
    mockFindByIdAndDelete.mockRejectedValueOnce(castError);

    const castResponse = await handler(
      createDeleteRequest(EVENT_ID),
      createContext(EVENT_ID),
    );
    expect([400, 404, 500]).toContain(castResponse.status);
  });
});
