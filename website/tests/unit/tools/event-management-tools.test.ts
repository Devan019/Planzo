import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTool } from "@/tools/executor";
import { GroqAdapter } from "@/tools/groq-adapter";
import { createToolRegistry } from "@/tools/registry";
import type { AdminContext, AdminTool } from "@/tools/types";

const {
  mockConnectToDatabase,
  mockEventFind,
  mockEventCountDocuments,
  mockEventFindById,
  mockEventFindByIdAndUpdate,
  mockEventFindOneAndUpdate,
  mockEventFindByIdAndDelete,
  mockCategoryFind,
  mockCategoryFindById,
  mockBookingExists,
  mockTicketExists,
  mockBookingAggregate,
  mockCancelEventAndActiveBookings,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockEventFind: vi.fn(),
  mockEventCountDocuments: vi.fn(),
  mockEventFindById: vi.fn(),
  mockEventFindByIdAndUpdate: vi.fn(),
  mockEventFindOneAndUpdate: vi.fn(),
  mockEventFindByIdAndDelete: vi.fn(),
  mockCategoryFind: vi.fn(),
  mockCategoryFindById: vi.fn(),
  mockBookingExists: vi.fn(),
  mockTicketExists: vi.fn(),
  mockBookingAggregate: vi.fn(),
  mockCancelEventAndActiveBookings: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    find: mockEventFind,
    countDocuments: mockEventCountDocuments,
    findById: mockEventFindById,
    findByIdAndUpdate: mockEventFindByIdAndUpdate,
    findOneAndUpdate: mockEventFindOneAndUpdate,
    findByIdAndDelete: mockEventFindByIdAndDelete,
  },
}));

vi.mock("@/models/event-category", () => ({
  EventCategory: {
    find: mockCategoryFind,
    findById: mockCategoryFindById,
  },
}));

vi.mock("@/models/booking", () => ({
  Booking: {
    exists: mockBookingExists,
    aggregate: mockBookingAggregate,
  },
}));

vi.mock("@/models/ticket", () => ({
  Ticket: {
    exists: mockTicketExists,
  },
}));

vi.mock("@/lib/events/cancellation-service", () => ({
  cancelEventAndActiveBookings: mockCancelEventAndActiveBookings,
}));

const ADMIN_CONTEXT: AdminContext = {
  adminId: "6758c0010000000000000900",
  adminEmail: "admin@planzo.test",
  adminRole: "admin",
  requestContext: { requestId: "req-mgmt-1", source: "ai-task-agent" },
};

const EVENT_ID = "6758c0010000000000000101";
const CATEGORY_ID = "6758c0010000000000000001";

function createSampleEventDoc(overrides: Record<string, unknown> = {}) {
  return {
    _id: { toString: () => EVENT_ID },
    organizerId: { toString: () => ADMIN_CONTEXT.adminId },
    categoryId: { toString: () => CATEGORY_ID },
    title: "Planzo AI Conference",
    description: "Deep dive into agent tooling.",
    eventCode: "EVT-2026-CONF01",
    eventType: "ONLINE",
    status: "PUBLISHED",
    visibility: "PUBLIC",
    totalSpots: 100,
    availableSpots: 70,
    amount: 499,
    currency: "INR",
    startDate: new Date("2026-12-28T09:00:00.000Z"),
    endDate: new Date("2026-12-28T17:00:00.000Z"),
    registrationStartDate: new Date("2026-12-10T00:00:00.000Z"),
    registrationEndDate: new Date("2026-12-27T23:59:59.000Z"),
    onlineMeetingUrl: "https://meet.planzo.test/ai-conf",
    ...overrides,
  };
}

async function loadTool<T = AdminTool<unknown, unknown>>(
  relativePath: string,
  exportName: string,
): Promise<T> {
  const mod = (await import(relativePath)) as Record<string, unknown>;
  const tool = mod[exportName];
  if (!tool) {
    throw new Error(`Expected export '${exportName}' in ${relativePath}`);
  }
  return tool as T;
}

describe("Event Management Admin Tools (RED)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
    mockCategoryFindById.mockResolvedValue({
      _id: { toString: () => CATEGORY_ID },
      name: "Technology",
      isActive: true,
    });
    mockBookingExists.mockResolvedValue(null);
    mockTicketExists.mockResolvedValue(null);
  });

  describe("1. find_events tool", () => {
    const loadFindEvents = () =>
      loadTool("../../../src/tools/events/find-events.tool", "findEventsTool");

    it("searches events by partial title, category, status, and eventType and returns structured details", async () => {
      const findEventsTool = await loadFindEvents();
      const registry = createToolRegistry().register(findEventsTool);

      const sampleDoc = createSampleEventDoc();
      const leanMock = vi.fn().mockResolvedValue([sampleDoc]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
      const populateMock = vi.fn().mockReturnValue({ sort: sortMock });
      mockEventFind.mockReturnValue({
        populate: populateMock,
        sort: sortMock,
      });
      mockEventCountDocuments.mockResolvedValue(1);

      const result = await executeTool<{
        events: Array<Record<string, unknown>>;
        pagination: { total: number; page: number; limit: number };
      }>({
        registry,
        toolName: "find_events",
        args: {
          title: "AI Conf",
          category: CATEGORY_ID,
          status: "PUBLISHED",
          eventType: "ONLINE",
        },
        context: ADMIN_CONTEXT,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(mockConnectToDatabase).toHaveBeenCalledTimes(1);
      expect(mockEventFind).toHaveBeenCalledWith(
        expect.objectContaining({
          categoryId: CATEGORY_ID,
          status: "PUBLISHED",
          eventType: "ONLINE",
          title: expect.objectContaining({ $options: "i" }),
        }),
      );
      expect(result.data.events).toHaveLength(1);
      expect(result.data.events[0]).toMatchObject({
        id: EVENT_ID,
        title: "Planzo AI Conference",
        eventCode: "EVT-2026-CONF01",
        status: "PUBLISHED",
        eventType: "ONLINE",
      });
      expect(result.data.pagination.total).toBe(1);
    });

    it("handles empty search results cleanly and rejects invalid filters or unauthorized context", async () => {
      const findEventsTool = await loadFindEvents();
      const registry = createToolRegistry().register(findEventsTool);

      const leanMock = vi.fn().mockResolvedValue([]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
      const populateMock = vi.fn().mockReturnValue({ sort: sortMock });
      mockEventFind.mockReturnValue({
        populate: populateMock,
        sort: sortMock,
      });
      mockEventCountDocuments.mockResolvedValue(0);

      const emptyRes = await executeTool<{ events: unknown[] }>({
        registry,
        toolName: "find_events",
        args: { title: "NoSuchEventXYZ" },
        context: ADMIN_CONTEXT,
      });
      expect(emptyRes.ok).toBe(true);
      if (emptyRes.ok) {
        expect(emptyRes.data.events).toEqual([]);
      }

      const invalidFilterRes = await executeTool({
        registry,
        toolName: "find_events",
        args: { status: "UNKNOWN_STATUS", limit: -5 },
        context: ADMIN_CONTEXT,
      });
      expect(invalidFilterRes.ok).toBe(false);
      if (!invalidFilterRes.ok) {
        expect(invalidFilterRes.error.code).toBe("INVALID_ARGUMENTS");
      }

      const unauthRes = await executeTool({
        registry,
        toolName: "find_events",
        args: { title: "Summit" },
        context: { adminId: ADMIN_CONTEXT.adminId, adminRole: "user" },
      });
      expect(unauthRes.ok).toBe(false);
      if (!unauthRes.ok) {
        expect(unauthRes.error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("2. update_event tool", () => {
    const loadUpdateEvent = () =>
      loadTool("../../../src/tools/events/update-event.tool", "updateEventTool");

    it("updates specific fields on an existing event using partial input and Zod validation", async () => {
      const updateEventTool = await loadUpdateEvent();
      const registry = createToolRegistry().register(updateEventTool);

      const existing = createSampleEventDoc({ status: "DRAFT" });
      mockEventFindById.mockResolvedValueOnce(existing);
      mockEventFindByIdAndUpdate.mockResolvedValueOnce({
        ...existing,
        title: "Planzo AI Conference — Revised",
        amount: 799,
      });

      const result = await executeTool<Record<string, unknown>>({
        registry,
        toolName: "update_event",
        args: {
          eventId: EVENT_ID,
          title: "Planzo AI Conference — Revised",
          amount: 799,
        },
        context: ADMIN_CONTEXT,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(mockEventFindByIdAndUpdate).toHaveBeenCalledTimes(1);
      expect(result.data).toMatchObject({
        id: EVENT_ID,
        title: "Planzo AI Conference — Revised",
        amount: 799,
      });
    });

    it("rejects invalid event IDs, non-existent events, protected field injection, and non-admin callers", async () => {
      const updateEventTool = await loadUpdateEvent();
      const registry = createToolRegistry().register(updateEventTool);

      const invalidIdRes = await executeTool({
        registry,
        toolName: "update_event",
        args: { eventId: "bad-id", title: "Updated" },
        context: ADMIN_CONTEXT,
      });
      expect(invalidIdRes.ok).toBe(false);
      if (!invalidIdRes.ok) {
        expect(invalidIdRes.error.code).toBe("INVALID_ARGUMENTS");
      }

      mockEventFindById.mockResolvedValueOnce(null);
      const missingRes = await executeTool({
        registry,
        toolName: "update_event",
        args: { eventId: EVENT_ID, title: "Updated" },
        context: ADMIN_CONTEXT,
      });
      expect(missingRes.ok).toBe(false);

      for (const protectedField of [
        "organizerId",
        "eventCode",
        "availableSpots",
        "currency",
        "createdAt",
        "updatedAt",
      ]) {
        const spoofRes = await executeTool({
          registry,
          toolName: "update_event",
          args: {
            eventId: EVENT_ID,
            title: "Updated",
            [protectedField]: "spoofed-value",
          },
          context: ADMIN_CONTEXT,
        });
        expect(spoofRes.ok).toBe(false);
        if (!spoofRes.ok) {
          expect(spoofRes.error.code).toBe("INVALID_ARGUMENTS");
        }
      }

      const forbiddenRes = await executeTool({
        registry,
        toolName: "update_event",
        args: { eventId: EVENT_ID, title: "Updated" },
        context: { adminId: "6758c0010000000000000111", adminRole: "user" },
      });
      expect(forbiddenRes.ok).toBe(false);
      if (!forbiddenRes.ok) {
        expect(forbiddenRes.error.code).toBe("FORBIDDEN");
      }
      expect(mockEventFindByIdAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("3. delete_event tool", () => {
    const loadDeleteEvent = () =>
      loadTool("../../../src/tools/events/delete-event.tool", "deleteEventTool");

    it("requires explicit confirmation flag/approval and deletes an event with no bookings", async () => {
      const deleteEventTool = await loadDeleteEvent();
      const registry = createToolRegistry().register(deleteEventTool);

      // Without explicit confirmation it must refuse to delete
      const unconfirmed = await executeTool({
        registry,
        toolName: "delete_event",
        args: { eventId: EVENT_ID, confirmed: false },
        context: ADMIN_CONTEXT,
      });
      expect(unconfirmed.ok).toBe(false);
      expect(mockEventFindByIdAndDelete).not.toHaveBeenCalled();

      const existing = createSampleEventDoc({ status: "DRAFT" });
      mockEventFindById.mockResolvedValueOnce(existing);
      mockEventFindByIdAndDelete.mockResolvedValueOnce(existing);

      const deleted = await executeTool<{ action: string }>({
        registry,
        toolName: "delete_event",
        args: { eventId: EVENT_ID, confirmed: true },
        context: ADMIN_CONTEXT,
      });
      expect(deleted.ok).toBe(true);
      if (deleted.ok) {
        expect(deleted.data.action).toBe("DELETED");
      }
      expect(mockEventFindByIdAndDelete).toHaveBeenCalledWith(EVENT_ID);
    });

    it("cancels safely instead of hard-deleting when bookings exist and rejects missing/duplicate deletions", async () => {
      const deleteEventTool = await loadDeleteEvent();
      const registry = createToolRegistry().register(deleteEventTool);

      const existing = createSampleEventDoc({ status: "PUBLISHED" });
      mockEventFindById.mockResolvedValueOnce(existing);
      mockBookingExists.mockResolvedValueOnce({ _id: "booking_1" });
      mockCancelEventAndActiveBookings.mockResolvedValueOnce({
        event: { ...existing, status: "CANCELLED" },
        alreadyCancelled: false,
        cancelledBookingsCount: 2,
        cancelledTicketsCount: 3,
        restoredSeatsCount: 3,
      });

      const cancelledRes = await executeTool<{
        action: string;
        cancelledBookingsCount: number;
      }>({
        registry,
        toolName: "delete_event",
        args: { eventId: EVENT_ID, confirmed: true },
        context: ADMIN_CONTEXT,
      });
      expect(cancelledRes.ok).toBe(true);
      if (cancelledRes.ok) {
        expect(cancelledRes.data.action).toBe("CANCELLED");
        expect(cancelledRes.data.cancelledBookingsCount).toBe(2);
      }
      expect(mockEventFindByIdAndDelete).not.toHaveBeenCalled();

      // Rejects duplicate deletion when event is already missing or already cancelled
      mockEventFindById.mockResolvedValueOnce(null);
      const notFound = await executeTool({
        registry,
        toolName: "delete_event",
        args: { eventId: EVENT_ID, confirmed: true },
        context: ADMIN_CONTEXT,
      });
      expect(notFound.ok).toBe(false);

      mockEventFindById.mockResolvedValueOnce(
        createSampleEventDoc({ status: "CANCELLED" }),
      );
      mockBookingExists.mockResolvedValueOnce({ _id: "booking_1" });
      mockCancelEventAndActiveBookings.mockResolvedValueOnce({
        event: createSampleEventDoc({ status: "CANCELLED" }),
        alreadyCancelled: true,
        cancelledBookingsCount: 0,
        cancelledTicketsCount: 0,
        restoredSeatsCount: 0,
      });
      const duplicateCancel = await executeTool({
        registry,
        toolName: "delete_event",
        args: { eventId: EVENT_ID, confirmed: true },
        context: ADMIN_CONTEXT,
      });
      expect(duplicateCancel.ok).toBe(false);
      if (!duplicateCancel.ok) {
        expect(duplicateCancel.error.code).toBe("CONFLICT");
      }
    });
  });

  describe("4. manage_event_capacity tool", () => {
    const loadManageCapacity = () =>
      loadTool(
        "../../../src/tools/events/manage-event-capacity.tool",
        "manageEventCapacityTool",
      );

    it("views total, booked, and available spots and updates capacity safely when valid", async () => {
      const manageEventCapacityTool = await loadManageCapacity();
      const registry = createToolRegistry().register(manageEventCapacityTool);

      // 100 total - 70 available = 30 booked
      const existing = createSampleEventDoc({
        totalSpots: 100,
        availableSpots: 70,
      });
      mockEventFindById.mockResolvedValueOnce(existing);

      const viewRes = await executeTool<{
        totalSpots: number;
        bookedSpots: number;
        availableSpots: number;
      }>({
        registry,
        toolName: "manage_event_capacity",
        args: { eventId: EVENT_ID, action: "VIEW" },
        context: ADMIN_CONTEXT,
      });
      expect(viewRes.ok).toBe(true);
      if (viewRes.ok) {
        expect(viewRes.data).toMatchObject({
          totalSpots: 100,
          bookedSpots: 30,
          availableSpots: 70,
        });
      }

      mockEventFindById.mockResolvedValueOnce(existing);
      mockEventFindOneAndUpdate.mockResolvedValueOnce({
        ...existing,
        totalSpots: 150,
        availableSpots: 120,
      });

      const updateRes = await executeTool<{
        totalSpots: number;
        bookedSpots: number;
        availableSpots: number;
      }>({
        registry,
        toolName: "manage_event_capacity",
        args: { eventId: EVENT_ID, action: "UPDATE", totalSpots: 150 },
        context: ADMIN_CONTEXT,
      });
      expect(updateRes.ok).toBe(true);
      if (updateRes.ok) {
        expect(updateRes.data).toMatchObject({
          totalSpots: 150,
          bookedSpots: 30,
          availableSpots: 120,
        });
      }
    });

    it("prevents reducing capacity below existing bookings and rejects invalid or negative capacity values", async () => {
      const manageEventCapacityTool = await loadManageCapacity();
      const registry = createToolRegistry().register(manageEventCapacityTool);

      // 30 booked (100 - 70), trying to lower totalSpots to 20 must fail
      mockEventFindById.mockResolvedValueOnce(
        createSampleEventDoc({ totalSpots: 100, availableSpots: 70 }),
      );
      const belowBookedRes = await executeTool({
        registry,
        toolName: "manage_event_capacity",
        args: { eventId: EVENT_ID, action: "UPDATE", totalSpots: 20 },
        context: ADMIN_CONTEXT,
      });
      expect(belowBookedRes.ok).toBe(false);
      expect(mockEventFindOneAndUpdate).not.toHaveBeenCalled();

      for (const badSpots of [0, -10, 12.5]) {
        const invalidRes = await executeTool({
          registry,
          toolName: "manage_event_capacity",
          args: { eventId: EVENT_ID, action: "UPDATE", totalSpots: badSpots },
          context: ADMIN_CONTEXT,
        });
        expect(invalidRes.ok).toBe(false);
        if (!invalidRes.ok) {
          expect(invalidRes.error.code).toBe("INVALID_ARGUMENTS");
        }
      }
    });
  });

  describe("5. manage_event_availability tool", () => {
    const loadManageAvailability = () =>
      loadTool(
        "../../../src/tools/events/manage-event-availability.tool",
        "manageEventAvailabilityTool",
      );

    it("opens and closes event registration while validating registration dates and capacity", async () => {
      const manageEventAvailabilityTool = await loadManageAvailability();
      const registry = createToolRegistry().register(
        manageEventAvailabilityTool,
      );

      const draftEvent = createSampleEventDoc({
        status: "DRAFT",
        availableSpots: 50,
      });
      mockEventFindById.mockResolvedValueOnce(draftEvent);
      mockEventFindByIdAndUpdate.mockResolvedValueOnce({
        ...draftEvent,
        status: "PUBLISHED",
      });

      const openRes = await executeTool<{ registrationOpen: boolean; status: string }>({
        registry,
        toolName: "manage_event_availability",
        args: { eventId: EVENT_ID, action: "OPEN" },
        context: ADMIN_CONTEXT,
      });
      expect(openRes.ok).toBe(true);
      if (openRes.ok) {
        expect(openRes.data.registrationOpen).toBe(true);
        expect(openRes.data.status).toBe("PUBLISHED");
      }

      mockEventFindById.mockResolvedValueOnce(
        createSampleEventDoc({ status: "PUBLISHED" }),
      );
      mockEventFindByIdAndUpdate.mockResolvedValueOnce({
        ...draftEvent,
        status: "DRAFT",
      });

      const closeRes = await executeTool<{ registrationOpen: boolean; status: string }>({
        registry,
        toolName: "manage_event_availability",
        args: { eventId: EVENT_ID, action: "CLOSE" },
        context: ADMIN_CONTEXT,
      });
      expect(closeRes.ok).toBe(true);
      if (closeRes.ok) {
        expect(closeRes.data.registrationOpen).toBe(false);
      }
    });

    it("rejects opening registration for cancelled, completed, exhausted-capacity, or invalid-date events", async () => {
      const manageEventAvailabilityTool = await loadManageAvailability();
      const registry = createToolRegistry().register(
        manageEventAvailabilityTool,
      );

      for (const blockedStatus of ["CANCELLED", "COMPLETED"]) {
        mockEventFindById.mockResolvedValueOnce(
          createSampleEventDoc({ status: blockedStatus }),
        );
        const res = await executeTool({
          registry,
          toolName: "manage_event_availability",
          args: { eventId: EVENT_ID, action: "OPEN" },
          context: ADMIN_CONTEXT,
        });
        expect(res.ok).toBe(false);
      }

      // Sold-out event cannot open booking
      mockEventFindById.mockResolvedValueOnce(
        createSampleEventDoc({ status: "DRAFT", availableSpots: 0 }),
      );
      const exhaustedRes = await executeTool({
        registry,
        toolName: "manage_event_availability",
        args: { eventId: EVENT_ID, action: "OPEN" },
        context: ADMIN_CONTEXT,
      });
      expect(exhaustedRes.ok).toBe(false);

      // Invalid registration window (registrationEndDate after startDate)
      const invalidDatesRes = await executeTool({
        registry,
        toolName: "manage_event_availability",
        args: {
          eventId: EVENT_ID,
          action: "OPEN",
          registrationStartDate: "2026-12-30T00:00:00.000Z",
          registrationEndDate: "2026-12-29T00:00:00.000Z",
        },
        context: ADMIN_CONTEXT,
      });
      expect(invalidDatesRes.ok).toBe(false);
      expect(mockEventFindByIdAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe("LLM preview safety for management tools", () => {
    it("never executes delete_event or other management tools automatically via GroqAdapter", async () => {
      const deleteEventTool = await loadTool(
        "../../../src/tools/events/delete-event.tool",
        "deleteEventTool",
      );
      const executeSpy = vi.fn();
      const spiedDelete = { ...deleteEventTool, execute: executeSpy };
      const registry = createToolRegistry().register(spiedDelete);

      const mockCreate = vi.fn().mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_del_1",
                  type: "function",
                  function: {
                    name: "delete_event",
                    arguments: JSON.stringify({
                      eventId: EVENT_ID,
                      confirmed: true,
                    }),
                  },
                },
              ],
            },
          },
        ],
      });

      const adapter = new GroqAdapter({
        registry,
        client: { chat: { completions: { create: mockCreate } } },
      });

      const promptRes = await adapter.sendAdminPrompt({
        prompt: `Delete event ${EVENT_ID}`,
      });
      expect(promptRes.ok).toBe(true);
      expect(executeSpy).not.toHaveBeenCalled();
    });
  });
});
