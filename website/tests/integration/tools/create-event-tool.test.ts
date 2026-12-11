import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";

const {
  mockAuth,
  mockConnectToDatabase,
  mockEventFindOne,
  mockEventCreate,
  mockCategoryFindById,
} = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockConnectToDatabase: vi.fn(),
  mockEventFindOne: vi.fn(),
  mockEventCreate: vi.fn(),
  mockCategoryFindById: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    findOne: mockEventFindOne,
    create: mockEventCreate,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    findById: mockCategoryFindById,
  },
}));

import { POST } from "@/app/api/events/route";
import { executeTool } from "@/tools/executor";
import type { AdminContext } from "@/tools/types";

const CATEGORY_ID = "6758c0010000000000000001";
const ADMIN_ID = "6758c0010000000000000900";

const SERVER_ADMIN_CONTEXT: AdminContext = {
  adminId: ADMIN_ID,
  adminEmail: "admin@planzo.test",
  adminRole: "admin",
  requestContext: { requestId: "req-tool-001", source: "ai-assistant" },
};

const VALID_OFFLINE_ARGS = {
  categoryId: CATEGORY_ID,
  title: "Planzo Offline Workshop",
  description: "Full-day hands-on engineering workshop.",
  eventType: "OFFLINE",
  totalSpots: 60,
  amount: 499,
  startDate: "2026-12-26T09:00:00.000Z",
  endDate: "2026-12-26T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-25T23:59:59.000Z",
  venueName: "Planzo Auditorium",
  venueAddress: "100 Feet Road",
  city: "Bengaluru",
  state: "Karnataka",
  country: "India",
  postalCode: "560038",
};

describe("create_event tool execution & existing POST /api/events compatibility (integration)", () => {
  beforeEach(() => {
    mockAuth.mockReset();
    mockConnectToDatabase.mockReset();
    mockEventFindOne.mockReset();
    mockEventCreate.mockReset();
    mockCategoryFindById.mockReset();

    mockAuth.mockResolvedValue({
      user: {
        id: ADMIN_ID,
        name: "Admin User",
        email: "admin@planzo.test",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });
    mockConnectToDatabase.mockResolvedValue({});
    mockCategoryFindById.mockResolvedValue({
      _id: { toString: () => CATEGORY_ID },
      name: "Workshops",
      isActive: true,
    });
    mockEventFindOne.mockResolvedValue(null);
    mockEventCreate.mockImplementation(async (doc: Record<string, unknown>) => ({
      _id: { toString: () => "6758c0010000000000000555" },
      ...doc,
      createdAt: new Date("2026-12-11T12:00:00.000Z"),
      updatedAt: new Date("2026-12-11T12:00:00.000Z"),
    }));
  });

  it("executes create_event end-to-end through the registry, service, and Event model", async () => {
    const result = await executeTool({
      toolName: "create_event",
      args: VALID_OFFLINE_ARGS,
      context: SERVER_ADMIN_CONTEXT,
    });

    expect(result.ok).toBe(true);
    if (!result.ok) return;

    expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
    expect(mockCategoryFindById).toHaveBeenCalledWith(CATEGORY_ID);
    expect(mockEventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        organizerId: ADMIN_ID,
        categoryId: CATEGORY_ID,
        eventCode: expect.stringMatching(/^EVT-2026-[A-Z0-9]{6}$/),
        eventType: "OFFLINE",
        status: "DRAFT",
        visibility: "PUBLIC",
        totalSpots: 60,
        availableSpots: 60,
        amount: 499,
        currency: DEFAULT_CURRENCY,
      }),
    );
    expect(result.data).toMatchObject({
      id: "6758c0010000000000000555",
      organizerId: ADMIN_ID,
      status: "DRAFT",
      visibility: "PUBLIC",
      availableSpots: 60,
      currency: DEFAULT_CURRENCY,
      venueName: "Planzo Auditorium",
      city: "Bengaluru",
      category: { id: CATEGORY_ID, name: "Workshops", isActive: true },
    });
  });

  it("rejects inactive or missing categories with INVALID_ARGUMENTS without creating an Event", async () => {
    mockCategoryFindById.mockResolvedValueOnce(null);
    const missingCat = await executeTool({
      toolName: "create_event",
      args: VALID_OFFLINE_ARGS,
      context: SERVER_ADMIN_CONTEXT,
    });
    expect(missingCat.ok).toBe(false);
    if (!missingCat.ok) {
      expect(missingCat.error.code).toBe("INVALID_ARGUMENTS");
      expect(missingCat.error.fieldErrors?.categoryId).toMatch(/does not exist/i);
    }

    mockCategoryFindById.mockResolvedValueOnce({
      _id: { toString: () => CATEGORY_ID },
      name: "Archived",
      isActive: false,
    });
    const inactiveCat = await executeTool({
      toolName: "create_event",
      args: VALID_OFFLINE_ARGS,
      context: SERVER_ADMIN_CONTEXT,
    });
    expect(inactiveCat.ok).toBe(false);
    if (!inactiveCat.ok) {
      expect(inactiveCat.error.code).toBe("INVALID_ARGUMENTS");
      expect(inactiveCat.error.fieldErrors?.categoryId).toMatch(/inactive/i);
    }

    expect(mockEventCreate).not.toHaveBeenCalled();
  });

  it("retries eventCode collisions safely and propagates exhausted 11000 duplicates as CONFLICT", async () => {
    mockEventCreate
      .mockRejectedValueOnce(
        Object.assign(new Error("E11000 duplicate key"), { code: 11000 }),
      )
      .mockImplementationOnce(async (doc: Record<string, unknown>) => ({
        _id: { toString: () => "6758c0010000000000000556" },
        ...doc,
      }));

    const recovered = await executeTool({
      toolName: "create_event",
      args: VALID_OFFLINE_ARGS,
      context: SERVER_ADMIN_CONTEXT,
    });
    expect(recovered.ok).toBe(true);
    expect(mockEventCreate).toHaveBeenCalledTimes(2);

    mockEventCreate.mockRejectedValue(
      Object.assign(new Error("E11000 duplicate key"), { code: 11000 }),
    );
    const conflict = await executeTool({
      toolName: "create_event",
      args: VALID_OFFLINE_ARGS,
      context: SERVER_ADMIN_CONTEXT,
    });
    expect(conflict.ok).toBe(false);
    if (!conflict.ok) {
      expect(conflict.error.code).toBe("CONFLICT");
    }
  });

  it("preserves existing POST /api/events behavior and reuses shared event creation persistence", async () => {
    const response = await POST(
      new Request("http://localhost:3000/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...VALID_OFFLINE_ARGS,
          visibility: "PRIVATE",
          currency: "INR",
        }),
      }),
    );

    expect(response.status).toBe(201);
    const payload = (await response.json()) as {
      event?: Record<string, unknown>;
    };
    expect(payload.event).toMatchObject({
      organizerId: ADMIN_ID,
      status: "DRAFT",
      visibility: "PRIVATE",
      availableSpots: 60,
      currency: DEFAULT_CURRENCY,
    });
    expect(mockEventCreate).toHaveBeenCalledTimes(1);
  });
});
