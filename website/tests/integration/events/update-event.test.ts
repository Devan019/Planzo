import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindById,
  mockFindOne,
  mockFindByIdAndUpdate,
  mockFindOneAndUpdate,
  mockSave,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindById: vi.fn(),
  mockFindOne: vi.fn(),
  mockFindByIdAndUpdate: vi.fn(),
  mockFindOneAndUpdate: vi.fn(),
  mockSave: vi.fn(),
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
    findByIdAndUpdate: mockFindByIdAndUpdate,
    findOneAndUpdate: mockFindOneAndUpdate,
  },
}));

import { PUT } from "@/app/api/events/[id]/route";

const EVENT_ID = "6758c0010000000000000010";
const OTHER_EVENT_ID = "6758c0010000000000000099";
const ORIGINAL_ORGANIZER_ID = "507f1f77bcf86cd799439011";
const NEW_ORGANIZER_ID = "507f1f77bcf86cd799439022";

interface StoredEventRecord {
  _id: { toString(): string };
  organizerId: { toString(): string } | string;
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
  save: () => Promise<StoredEventRecord>;
}

interface UpdateEventResponseBody {
  event?: {
    id: string;
    organizerId: string;
    title: string;
    description: string;
    totalSpots: number;
    availableSpots: number;
    amount: number;
    eventCode: string;
    status: string;
    startDate: string;
    endDate: string;
    createdAt?: string;
    updatedAt?: string;
  };
  error?: string;
  errors?: Record<string, string>;
}

function createStoredEvent(
  overrides: Partial<Omit<StoredEventRecord, "save">> = {},
): StoredEventRecord {
  const record: StoredEventRecord = {
    _id: { toString: () => EVENT_ID },
    organizerId: { toString: () => ORIGINAL_ORGANIZER_ID },
    title: "Planzo Winter Summit",
    description: "Full-day developer conference.",
    totalSpots: 100,
    availableSpots: 60,
    amount: 75,
    eventCode: "WINTER-2026",
    status: "DRAFT",
    startDate: new Date("2026-12-25T09:00:00.000Z"),
    endDate: new Date("2026-12-25T17:00:00.000Z"),
    createdAt: new Date("2026-12-10T12:00:00.000Z"),
    updatedAt: new Date("2026-12-10T12:00:00.000Z"),
    save: mockSave,
    ...overrides,
  };

  return record;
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
    mockFindByIdAndUpdate.mockReset();
    mockFindOneAndUpdate.mockReset();
    mockSave.mockReset();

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

    mockSave.mockImplementation(async () => {
      dbRecord.updatedAt = new Date("2026-12-11T01:00:00.000Z");
      return dbRecord;
    });

    const applyUpdate = async (
      id: string,
      update: Record<string, unknown>,
    ): Promise<StoredEventRecord | null> => {
      if (id !== EVENT_ID) {
        return null;
      }

      const fields =
        "$set" in update &&
        typeof update.$set === "object" &&
        update.$set !== null
          ? (update.$set as Record<string, unknown>)
          : update;

      for (const [key, value] of Object.entries(fields)) {
        if (key.startsWith("$")) continue;
        (dbRecord as unknown as Record<string, unknown>)[key] = value;
      }
      dbRecord.updatedAt = new Date("2026-12-11T01:00:00.000Z");
      return dbRecord;
    };

    mockFindByIdAndUpdate.mockImplementation(applyUpdate);
    mockFindOneAndUpdate.mockImplementation(
      async (filter: Record<string, unknown>, update: Record<string, unknown>) => {
        const targetId =
          typeof filter._id === "string" ? filter._id : EVENT_ID;
        return applyUpdate(targetId, update);
      },
    );
  });

  it("allows an admin to update an existing event and persists expected values in the database", async () => {
    const response = await PUT(
      createPutRequest(EVENT_ID, {
        title: "  Planzo Winter Summit Updated  ",
        description: "Updated developer conference agenda.",
        totalSpots: 120,
        amount: 95,
        eventCode: "winter-2026-v2",
        status: "PUBLISHED",
        startDate: "2026-12-26T09:00:00.000Z",
        endDate: "2026-12-26T18:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(200);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(payload.event).toMatchObject({
      id: EVENT_ID,
      organizerId: ORIGINAL_ORGANIZER_ID,
      title: "Planzo Winter Summit Updated",
      description: "Updated developer conference agenda.",
      totalSpots: 120,
      amount: 95,
      eventCode: "WINTER-2026-V2",
      status: "PUBLISHED",
      startDate: "2026-12-26T09:00:00.000Z",
      endDate: "2026-12-26T18:00:00.000Z",
    });

    expect(dbRecord.title).toBe("Planzo Winter Summit Updated");
    expect(dbRecord.description).toBe("Updated developer conference agenda.");
    expect(dbRecord.totalSpots).toBe(120);
    expect(dbRecord.amount).toBe(95);
    expect(dbRecord.eventCode).toBe("WINTER-2026-V2");
    expect(dbRecord.status).toBe("PUBLISHED");
    expect(dbRecord.startDate.toISOString()).toBe("2026-12-26T09:00:00.000Z");
    expect(dbRecord.endDate.toISOString()).toBe("2026-12-26T18:00:00.000Z");
  });

  it("returns 401 Unauthorized for unauthenticated requests without hitting the database", async () => {
    mockAuth.mockResolvedValue(null);

    const response = await PUT(
      createPutRequest(EVENT_ID, { title: "Unauthorized Update" }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockFindById).not.toHaveBeenCalled();
    expect(mockFindByIdAndUpdate).not.toHaveBeenCalled();
    expect(mockSave).not.toHaveBeenCalled();
  });

  it("returns 403 Forbidden for non-admin users without hitting the database", async () => {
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

      const response = await PUT(
        createPutRequest(EVENT_ID, { title: "Forbidden Update" }),
        createContext(EVENT_ID),
      );
      const payload = (await response.json()) as UpdateEventResponseBody;

      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/admin|forbidden/i);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(mockFindById).not.toHaveBeenCalled();
    }
  });

  it("returns 404 Not Found when updating a non-existent event", async () => {
    const missingId = "6758c0010000000000000404";
    const response = await PUT(
      createPutRequest(missingId, { title: "Missing Event" }),
      createContext(missingId),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(404);
    expect(payload.error).toMatch(/not found/i);
    expect(mockSave).not.toHaveBeenCalled();
    expect(mockFindByIdAndUpdate).not.toHaveBeenCalled();
  });

  it("returns 409 Conflict when updating with an eventCode already owned by another event", async () => {
    mockFindOne.mockResolvedValue({
      _id: { toString: () => OTHER_EVENT_ID },
      eventCode: "TAKEN-2026",
    });

    const response = await PUT(
      createPutRequest(EVENT_ID, { eventCode: "taken-2026" }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(409);
    expect(payload.error).toMatch(/eventCode|already exists/i);
    expect(dbRecord.eventCode).toBe("WINTER-2026");
  });

  it("returns 409 Conflict when MongoDB raises duplicate key error (code 11000)", async () => {
    const duplicateKeyError = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
    });
    mockSave.mockRejectedValue(duplicateKeyError);
    mockFindByIdAndUpdate.mockRejectedValue(duplicateKeyError);
    mockFindOneAndUpdate.mockRejectedValue(duplicateKeyError);

    const response = await PUT(
      createPutRequest(EVENT_ID, { eventCode: "RACE-CONFLICT" }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(409);
    expect(payload.error).toMatch(/eventCode|already exists/i);
  });

  it("succeeds when updating an event while keeping its own existing eventCode", async () => {
    mockFindOne.mockImplementation(async (query: Record<string, unknown>) => {
      if (query && "_id" in query) {
        return null;
      }
      return dbRecord;
    });

    const response = await PUT(
      createPutRequest(EVENT_ID, {
        eventCode: "winter-2026",
        title: "Same Code Update",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(200);
    expect(payload.event?.eventCode).toBe("WINTER-2026");
    expect(payload.event?.title).toBe("Same Code Update");
    expect(dbRecord.title).toBe("Same Code Update");
  });

  it("returns 400 validation errors for invalid field values and malformed JSON", async () => {
    const malformedRequest = new Request(
      `http://localhost:3000/api/events/${EVENT_ID}`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: "{invalid-json",
      },
    );
    const malformedResponse = await PUT(
      malformedRequest,
      createContext(EVENT_ID),
    );
    expect(malformedResponse.status).toBe(400);

    const invalidResponse = await PUT(
      createPutRequest(EVENT_ID, {
        title: "   ",
        description: "",
        totalSpots: 0,
        amount: -10,
        status: "ARCHIVED",
      }),
      createContext(EVENT_ID),
    );
    const invalidPayload =
      (await invalidResponse.json()) as UpdateEventResponseBody;

    expect(invalidResponse.status).toBe(400);
    expect(invalidPayload.error).toBeDefined();
    expect(invalidPayload.errors).toBeDefined();
    expect(dbRecord.title).toBe("Planzo Winter Summit");
  });

  it("rejects empty, null, and invalidly typed request fields", async () => {
    const emptyResponse = await PUT(
      createPutRequest(EVENT_ID, {}),
      createContext(EVENT_ID),
    );
    expect(emptyResponse.status).toBe(400);

    const nullFieldsResponse = await PUT(
      createPutRequest(EVENT_ID, {
        title: null,
        amount: null,
        totalSpots: null,
        startDate: null,
      }),
      createContext(EVENT_ID),
    );
    const nullPayload =
      (await nullFieldsResponse.json()) as UpdateEventResponseBody;

    expect(nullFieldsResponse.status).toBe(400);
    expect(nullPayload.errors).toBeDefined();

    const wrongTypeResponse = await PUT(
      createPutRequest(EVENT_ID, {
        totalSpots: "100",
        amount: "free",
        startDate: 12345,
      }),
      createContext(EVENT_ID),
    );
    expect(wrongTypeResponse.status).toBe(400);
  });

  it("enforces totalSpots and availableSpots consistency", async () => {
    // Existing event has totalSpots = 100 and availableSpots = 60 (40 booked).
    const invalidReductionResponse = await PUT(
      createPutRequest(EVENT_ID, { totalSpots: 30 }),
      createContext(EVENT_ID),
    );
    expect(invalidReductionResponse.status).toBe(400);

    const invalidAvailableResponse = await PUT(
      createPutRequest(EVENT_ID, { totalSpots: 80, availableSpots: 90 }),
      createContext(EVENT_ID),
    );
    expect(invalidAvailableResponse.status).toBe(400);

    const negativeAvailableResponse = await PUT(
      createPutRequest(EVENT_ID, { availableSpots: -1 }),
      createContext(EVENT_ID),
    );
    expect(negativeAvailableResponse.status).toBe(400);

    const validIncreaseResponse = await PUT(
      createPutRequest(EVENT_ID, { totalSpots: 150 }),
      createContext(EVENT_ID),
    );
    const validPayload =
      (await validIncreaseResponse.json()) as UpdateEventResponseBody;

    expect(validIncreaseResponse.status).toBe(200);
    expect(validPayload.event?.totalSpots).toBe(150);
    expect(validPayload.event?.availableSpots).toBeGreaterThanOrEqual(0);
    expect(validPayload.event?.availableSpots).toBeLessThanOrEqual(150);
  });

  it("rejects invalid date ranges for both full and partial date updates", async () => {
    const bothInvalid = await PUT(
      createPutRequest(EVENT_ID, {
        startDate: "2026-12-26T18:00:00.000Z",
        endDate: "2026-12-26T09:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    expect(bothInvalid.status).toBe(400);

    // Existing endDate is 2026-12-25T17:00:00.000Z
    const partialStartAfterEnd = await PUT(
      createPutRequest(EVENT_ID, {
        startDate: "2026-12-25T18:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    expect(partialStartAfterEnd.status).toBe(400);

    // Existing startDate is 2026-12-25T09:00:00.000Z
    const partialEndBeforeStart = await PUT(
      createPutRequest(EVENT_ID, {
        endDate: "2026-12-25T08:00:00.000Z",
      }),
      createContext(EVENT_ID),
    );
    expect(partialEndBeforeStart.status).toBe(400);

    expect(dbRecord.startDate.toISOString()).toBe("2026-12-25T09:00:00.000Z");
    expect(dbRecord.endDate.toISOString()).toBe("2026-12-25T17:00:00.000Z");
  });

  it("updates only requested fields without unintentionally modifying other fields", async () => {
    const response = await PUT(
      createPutRequest(EVENT_ID, { title: "Only Title Changed" }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect(response.status).toBe(200);
    expect(payload.event).toMatchObject({
      id: EVENT_ID,
      organizerId: ORIGINAL_ORGANIZER_ID,
      title: "Only Title Changed",
      description: "Full-day developer conference.",
      totalSpots: 100,
      availableSpots: 60,
      amount: 75,
      eventCode: "WINTER-2026",
      status: "DRAFT",
      startDate: "2026-12-25T09:00:00.000Z",
      endDate: "2026-12-25T17:00:00.000Z",
    });
    expect(dbRecord.description).toBe("Full-day developer conference.");
    expect(dbRecord.totalSpots).toBe(100);
    expect(dbRecord.availableSpots).toBe(60);
    expect(dbRecord.amount).toBe(75);
    expect(dbRecord.eventCode).toBe("WINTER-2026");
    expect(dbRecord.status).toBe("DRAFT");
  });

  it("prevents modification of immutable fields such as id and organizerId", async () => {
    const response = await PUT(
      createPutRequest(EVENT_ID, {
        id: "6758c0010000000000000888",
        _id: "6758c0010000000000000888",
        organizerId: NEW_ORGANIZER_ID,
        title: "Title With Immutable Attempt",
      }),
      createContext(EVENT_ID),
    );
    const payload = (await response.json()) as UpdateEventResponseBody;

    expect([200, 400]).toContain(response.status);
    if (response.status === 200) {
      expect(payload.event?.id).toBe(EVENT_ID);
      expect(payload.event?.organizerId).toBe(ORIGINAL_ORGANIZER_ID);
    }
    expect(dbRecord._id.toString()).toBe(EVENT_ID);
    expect(dbRecord.organizerId.toString()).toBe(ORIGINAL_ORGANIZER_ID);
  });

  it("handles database and Mongoose errors properly without leaking internal details", async () => {
    mockConnectToDatabase.mockRejectedValueOnce(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const dbConnResponse = await PUT(
      createPutRequest(EVENT_ID, { title: "DB Down" }),
      createContext(EVENT_ID),
    );
    const dbConnPayload =
      (await dbConnResponse.json()) as UpdateEventResponseBody;

    expect(dbConnResponse.status).toBe(500);
    expect(dbConnPayload.error).toBeDefined();
    expect(dbConnPayload.error).not.toContain("topsecret");
    expect(dbConnPayload.error).not.toContain("mongodb://");

    const castError = Object.assign(new Error("Cast to ObjectId failed"), {
      name: "CastError",
      path: "_id",
    });
    mockFindById.mockRejectedValueOnce(castError);

    const invalidIdResponse = await PUT(
      createPutRequest("not-an-object-id", { title: "Bad ID" }),
      createContext("not-an-object-id"),
    );
    expect([400, 404]).toContain(invalidIdResponse.status);
  });
});
