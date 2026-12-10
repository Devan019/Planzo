import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockAuth,
  mockConnectToDatabase,
  mockFindOne,
  mockCreate,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockFindOne: vi.fn(),
  mockCreate: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    findOne: mockFindOne,
    create: mockCreate,
  },
}));

import { POST } from "@/app/api/events/route";

interface EventResponseBody {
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

const VALID_EVENT_BODY = {
  organizerId: "507f1f77bcf86cd799439011",
  title: "Planzo Winter Summit",
  description: "Full-day developer conference.",
  totalSpots: 120,
  amount: 75,
  eventCode: "winter-2026",
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
};

function createJsonRequest(body: unknown): Request {
  return new Request("http://localhost:3000/api/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("POST /api/events", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockFindOne.mockReset();
    mockCreate.mockReset();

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
  });

  it("returns 401 Unauthorized when user is not authenticated", async () => {
    mockAuth.mockResolvedValue(null);

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(401);
    expect(payload.error).toMatch(/authentication|unauthorized/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 403 Forbidden when authenticated user is not an admin", async () => {
    for (const nonAdminRole of ["user", "organizer"]) {
      mockAuth.mockResolvedValue({
        user: {
          id: "user_001",
          name: "Regular User",
          email: "user@planzo.test",
          role: nonAdminRole,
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      const response = await POST(createJsonRequest(VALID_EVENT_BODY));
      const payload = (await response.json()) as EventResponseBody;

      expect(response.status).toBe(403);
      expect(payload.error).toMatch(/admin|forbidden/i);
      expect(mockConnectToDatabase).not.toHaveBeenCalled();
      expect(mockCreate).not.toHaveBeenCalled();
    }
  });

  it("creates an event as admin with generated id, availableSpots = totalSpots, status = DRAFT, and returns 201", async () => {
    mockFindOne.mockResolvedValue(null);
    const createdAt = new Date("2026-12-11T00:00:00.000Z");
    const updatedAt = new Date("2026-12-11T00:00:00.000Z");

    mockCreate.mockResolvedValue({
      _id: { toString: () => "6758c0010000000000000001" },
      organizerId: { toString: () => "507f1f77bcf86cd799439011" },
      title: "Planzo Winter Summit",
      description: "Full-day developer conference.",
      totalSpots: 120,
      availableSpots: 120,
      amount: 75,
      eventCode: "WINTER-2026",
      status: "DRAFT",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
      createdAt,
      updatedAt,
    });

    const response = await POST(
      createJsonRequest({
        ...VALID_EVENT_BODY,
        id: "spoofed_id",
        availableSpots: 5,
        status: "PUBLISHED",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(201);
    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(mockFindOne).toHaveBeenCalledWith({ eventCode: "WINTER-2026" });
    expect(mockCreate).toHaveBeenCalledWith({
      organizerId: "507f1f77bcf86cd799439011",
      title: "Planzo Winter Summit",
      description: "Full-day developer conference.",
      totalSpots: 120,
      availableSpots: 120,
      amount: 75,
      eventCode: "WINTER-2026",
      status: "DRAFT",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T17:00:00.000Z"),
    });

    expect(payload.event).toEqual({
      id: "6758c0010000000000000001",
      organizerId: "507f1f77bcf86cd799439011",
      title: "Planzo Winter Summit",
      description: "Full-day developer conference.",
      totalSpots: 120,
      availableSpots: 120,
      amount: 75,
      eventCode: "WINTER-2026",
      status: "DRAFT",
      startDate: "2026-12-25T09:00:00.000Z",
      endDate: "2026-12-25T17:00:00.000Z",
      createdAt: "2026-12-11T00:00:00.000Z",
      updatedAt: "2026-12-11T00:00:00.000Z",
    });
  });

  it("supports free events with amount = 0", async () => {
    mockFindOne.mockResolvedValue(null);
    mockCreate.mockResolvedValue({
      _id: { toString: () => "6758c0010000000000000002" },
      organizerId: "507f1f77bcf86cd799439011",
      title: "Free Meetup",
      description: "Open community meetup.",
      totalSpots: 50,
      availableSpots: 50,
      amount: 0,
      eventCode: "FREE-MEETUP",
      status: "DRAFT",
      startDate: new Date("2026-12-25T09:00:00.000Z"),
      endDate: new Date("2026-12-25T11:00:00.000Z"),
    });

    const response = await POST(
      createJsonRequest({
        ...VALID_EVENT_BODY,
        title: "Free Meetup",
        description: "Open community meetup.",
        totalSpots: 50,
        amount: 0,
        eventCode: "free-meetup",
        endDate: "2026-12-25T11:00:00.000Z",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(201);
    expect(payload.event?.amount).toBe(0);
    expect(payload.event?.availableSpots).toBe(50);
    expect(payload.event?.status).toBe("DRAFT");
  });

  it("auto-generates eventCode in EVT-YYYY-XXXXXX format and derives organizerId from session when omitted", async () => {
    mockFindOne.mockResolvedValue(null);
    mockCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "6758c0010000000000000003" },
      ...doc,
    }));

    const response = await POST(
      createJsonRequest({
        title: "Auto Coded Event",
        description: "Created without explicit organizerId or eventCode.",
        totalSpots: 40,
        amount: 25,
        startDate: "2026-12-25T09:00:00.000Z",
        endDate: "2026-12-25T17:00:00.000Z",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(201);
    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizerId: "admin_001",
        eventCode: expect.stringMatching(/^EVT-2026-[A-Z0-9]{6}$/),
        status: "DRAFT",
        availableSpots: 40,
      }),
    );
    expect(payload.event?.eventCode).toMatch(/^EVT-2026-[A-Z0-9]{6}$/);
  });

  it("returns 409 Conflict when eventCode already exists", async () => {
    mockFindOne.mockResolvedValue({
      _id: { toString: () => "existing_event" },
      eventCode: "WINTER-2026",
    });

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(409);
    expect(payload.error).toMatch(/eventCode.*already exists/i);
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 409 Conflict on MongoDB duplicate key error (code 11000)", async () => {
    mockFindOne.mockResolvedValue(null);
    const duplicateError = Object.assign(new Error("E11000 duplicate key"), {
      code: 11000,
    });
    mockCreate.mockRejectedValue(duplicateError);

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(409);
    expect(payload.error).toMatch(/eventCode.*already exists/i);
  });

  it("returns 400 Bad Request on malformed JSON payload", async () => {
    const request = new Request("http://localhost:3000/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{bad-json",
    });

    const response = await POST(request);
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(400);
    expect(payload.error).toMatch(/invalid json/i);
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
  });

  it("returns 400 Bad Request when required fields or domain rules fail", async () => {
    const response = await POST(
      createJsonRequest({
        organizerId: "",
        title: "",
        description: "",
        totalSpots: 0,
        amount: -10,
        eventCode: "",
        startDate: "2026-12-25T17:00:00.000Z",
        endDate: "2026-12-25T09:00:00.000Z",
      }),
    );
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Validation failed.");
    expect(payload.errors).toMatchObject({
      organizerId: expect.any(String),
      title: expect.any(String),
      description: expect.any(String),
      totalSpots: expect.any(String),
      amount: expect.any(String),
      eventCode: expect.any(String),
      endDate: expect.any(String),
    });
    expect(mockConnectToDatabase).not.toHaveBeenCalled();
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it("returns 400 Bad Request on Mongoose ValidationError or CastError", async () => {
    mockFindOne.mockResolvedValue(null);
    const castError = Object.assign(new Error("Cast to ObjectId failed"), {
      name: "CastError",
      path: "organizerId",
    });
    mockCreate.mockRejectedValue(castError);

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(400);
    expect(payload.error).toBe("Validation failed.");
    expect(payload.errors?.organizerId).toMatch(/invalid organizerId/i);
  });

  it("returns 500 without leaking internal error details when database fails", async () => {
    mockConnectToDatabase.mockRejectedValue(
      new Error("mongodb://admin:topsecret@db-internal:27017/planzo failed"),
    );

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(500);
    expect(payload.error).toBeDefined();
    expect(payload.error).not.toContain("topsecret");
    expect(payload.error).not.toContain("mongodb://");
  });

  it("returns 500 when session verification fails unexpectedly", async () => {
    mockAuth.mockRejectedValue(new Error("JWT secret missing"));

    const response = await POST(createJsonRequest(VALID_EVENT_BODY));
    const payload = (await response.json()) as EventResponseBody;

    expect(response.status).toBe(500);
    expect(payload.error).toBeDefined();
    expect(payload.error).not.toContain("JWT secret");
  });
});
