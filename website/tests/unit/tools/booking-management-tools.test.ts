import { beforeEach, describe, expect, it, vi } from "vitest";
import { executeTool } from "@/tools/executor";
import { GroqAdapter } from "@/tools/groq-adapter";
import { createToolRegistry } from "@/tools/registry";
import type { AdminContext, AdminTool } from "@/tools/types";

const {
  mockConnectToDatabase,
  mockEventFindById,
  mockBookingFind,
  mockTicketFind,
  mockTicketCountDocuments,
} = vi.hoisted(() => ({
  mockConnectToDatabase: vi.fn(),
  mockEventFindById: vi.fn(),
  mockBookingFind: vi.fn(),
  mockTicketFind: vi.fn(),
  mockTicketCountDocuments: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  connectToDatabase: mockConnectToDatabase,
}));

vi.mock("@/models/event", () => ({
  Event: {
    findById: mockEventFindById,
  },
}));

vi.mock("@/models/booking", () => ({
  Booking: {
    find: mockBookingFind,
  },
}));

vi.mock("@/models/ticket", () => ({
  Ticket: {
    find: mockTicketFind,
    countDocuments: mockTicketCountDocuments,
  },
}));

const ADMIN_CONTEXT: AdminContext = {
  adminId: "6758c0010000000000000900",
  adminEmail: "admin@planzo.test",
  adminRole: "admin",
  requestContext: { requestId: "req-booking-1", source: "ai-task-agent" },
};

const EVENT_ID = "6758c0010000000000000201";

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

describe("Booking Management Admin Tools (RED)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockConnectToDatabase.mockResolvedValue({});
    mockEventFindById.mockResolvedValue({
      _id: { toString: () => EVENT_ID },
      title: "Planzo Engineering Summit",
      totalSpots: 100,
      availableSpots: 75,
      status: "PUBLISHED",
    });
  });

  describe("6. get_booking_statistics tool", () => {
    const loadStatsTool = () =>
      loadTool(
        "../../../src/tools/bookings/get-booking-statistics.tool",
        "getBookingStatisticsTool",
      );

    it("calculates total, confirmed, and cancelled bookings alongside available spots accurately", async () => {
      const getBookingStatisticsTool = await loadStatsTool();
      const registry = createToolRegistry().register(getBookingStatisticsTool);

      mockBookingFind.mockReturnValueOnce({
        lean: vi.fn().mockResolvedValue([
          { status: "CONFIRMED", totalTickets: 3, totalAmount: 1500 },
          { status: "CONFIRMED", totalTickets: 2, totalAmount: 1000 },
          { status: "CANCELLED", totalTickets: 4, totalAmount: 2000 },
          { status: "PENDING", totalTickets: 1, totalAmount: 500 },
        ]),
      });

      const result = await executeTool<{
        eventId: string;
        totalBookings: number;
        confirmedBookings: number;
        cancelledBookings: number;
        availableSpots: number;
        totalSpots: number;
      }>({
        registry,
        toolName: "get_booking_statistics",
        args: { eventId: EVENT_ID },
        context: ADMIN_CONTEXT,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.data).toMatchObject({
        eventId: EVENT_ID,
        totalBookings: 4,
        confirmedBookings: 2,
        cancelledBookings: 1,
        availableSpots: 75,
        totalSpots: 100,
      });
    });

    it("handles events with zero bookings and rejects invalid IDs or unauthorized users", async () => {
      const getBookingStatisticsTool = await loadStatsTool();
      const registry = createToolRegistry().register(getBookingStatisticsTool);

      mockBookingFind.mockReturnValueOnce({
        lean: vi.fn().mockResolvedValue([]),
      });

      const emptyStats = await executeTool<{
        totalBookings: number;
        confirmedBookings: number;
        cancelledBookings: number;
        availableSpots: number;
      }>({
        registry,
        toolName: "get_booking_statistics",
        args: { eventId: EVENT_ID },
        context: ADMIN_CONTEXT,
      });

      expect(emptyStats.ok).toBe(true);
      if (emptyStats.ok) {
        expect(emptyStats.data).toMatchObject({
          totalBookings: 0,
          confirmedBookings: 0,
          cancelledBookings: 0,
          availableSpots: 75,
        });
      }

      const invalidIdRes = await executeTool({
        registry,
        toolName: "get_booking_statistics",
        args: { eventId: "invalid-event-id" },
        context: ADMIN_CONTEXT,
      });
      expect(invalidIdRes.ok).toBe(false);
      if (!invalidIdRes.ok) {
        expect(invalidIdRes.error.code).toBe("INVALID_ARGUMENTS");
      }

      const forbiddenRes = await executeTool({
        registry,
        toolName: "get_booking_statistics",
        args: { eventId: EVENT_ID },
        context: { adminId: "user_1", adminRole: "user" },
      });
      expect(forbiddenRes.ok).toBe(false);
      if (!forbiddenRes.ok) {
        expect(forbiddenRes.error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("7. get_event_attendees tool", () => {
    const loadAttendeesTool = () =>
      loadTool(
        "../../../src/tools/bookings/get-event-attendees.tool",
        "getEventAttendeesTool",
      );

    it("retrieves authorized attendee details with pagination and status filtering", async () => {
      const getEventAttendeesTool = await loadAttendeesTool();
      const registry = createToolRegistry().register(getEventAttendeesTool);

      const leanMock = vi.fn().mockResolvedValue([
        {
          _id: { toString: () => "tkt_1" },
          bookingId: { toString: () => "bkg_1" },
          ticketCode: "TKT-2026-0001",
          status: "CONFIRMED",
          attendeeName: "Aarav Sharma",
          attendeeEmail: "aarav@planzo.test",
          attendeeContactNo: "+919876543210",
          passwordHash: "should-never-leak",
        },
      ]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
      mockTicketFind.mockReturnValue({ sort: sortMock });
      mockTicketCountDocuments.mockResolvedValue(1);

      const result = await executeTool<{
        attendees: Array<Record<string, unknown>>;
        pagination: { page: number; limit: number; total: number };
      }>({
        registry,
        toolName: "get_event_attendees",
        args: {
          eventId: EVENT_ID,
          status: "CONFIRMED",
          page: 1,
          limit: 10,
        },
        context: ADMIN_CONTEXT,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(mockTicketFind).toHaveBeenCalledWith(
        expect.objectContaining({
          eventId: EVENT_ID,
          status: "CONFIRMED",
        }),
      );
      expect(result.data.attendees).toHaveLength(1);
      expect(result.data.attendees[0]).toMatchObject({
        ticketCode: "TKT-2026-0001",
        attendeeName: "Aarav Sharma",
        attendeeEmail: "aarav@planzo.test",
        status: "CONFIRMED",
      });
      expect(result.data.attendees[0]).not.toHaveProperty("passwordHash");
      expect(result.data.pagination).toMatchObject({
        page: 1,
        limit: 10,
        total: 1,
      });
    });

    it("handles events without attendees, invalid queries, and prevents LLM auto-execution", async () => {
      const getEventAttendeesTool = await loadAttendeesTool();
      const executeSpy = vi.fn();
      const spiedTool = { ...getEventAttendeesTool, execute: executeSpy };
      const registry = createToolRegistry().register(spiedTool);

      const leanMock = vi.fn().mockResolvedValue([]);
      const limitMock = vi.fn().mockReturnValue({ lean: leanMock });
      const skipMock = vi.fn().mockReturnValue({ limit: limitMock });
      const sortMock = vi.fn().mockReturnValue({ skip: skipMock });
      mockTicketFind.mockReturnValue({ sort: sortMock });
      mockTicketCountDocuments.mockResolvedValue(0);

      const realRegistry = createToolRegistry().register(getEventAttendeesTool);
      const emptyRes = await executeTool<{ attendees: unknown[]; pagination: { total: number } }>({
        registry: realRegistry,
        toolName: "get_event_attendees",
        args: { eventId: EVENT_ID },
        context: ADMIN_CONTEXT,
      });
      expect(emptyRes.ok).toBe(true);
      if (emptyRes.ok) {
        expect(emptyRes.data.attendees).toEqual([]);
        expect(emptyRes.data.pagination.total).toBe(0);
      }

      const invalidPageRes = await executeTool({
        registry: realRegistry,
        toolName: "get_event_attendees",
        args: { eventId: EVENT_ID, page: 0, limit: 500 },
        context: ADMIN_CONTEXT,
      });
      expect(invalidPageRes.ok).toBe(false);
      if (!invalidPageRes.ok) {
        expect(invalidPageRes.error.code).toBe("INVALID_ARGUMENTS");
      }

      // LLM tool call parsing via GroqAdapter never auto-executes get_event_attendees
      const mockCreate = vi.fn().mockResolvedValueOnce({
        choices: [
          {
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  id: "call_att_1",
                  type: "function",
                  function: {
                    name: "get_event_attendees",
                    arguments: JSON.stringify({ eventId: EVENT_ID }),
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
        prompt: "Show attendees for event",
      });
      expect(promptRes.ok).toBe(true);
      expect(executeSpy).not.toHaveBeenCalled();
    });
  });
});
