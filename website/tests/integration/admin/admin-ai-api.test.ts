import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";

const { mockAuth, mockSendAdminPrompt, mockExecuteTool } = vi.hoisted(() => ({
  mockAuth: vi.fn(),
  mockSendAdminPrompt: vi.fn(),
  mockExecuteTool: vi.fn(),
}));

vi.mock("@/auth", () => ({
  auth: mockAuth,
}));

vi.mock("@/tools/groq-adapter", () => ({
  DEFAULT_GROQ_MODEL: "openai/gpt-oss-20b",
  GroqAdapter: class MockGroqAdapter {
    sendAdminPrompt = mockSendAdminPrompt;
    toGroqTools = vi.fn(() => []);
  },
}));

vi.mock("@/tools/executor", () => ({
  executeTool: mockExecuteTool,
}));

const ADMIN_ID = "6758c0010000000000000900";
const OTHER_ADMIN_ID = "6758c0010000000000000901";
const CATEGORY_ID = "6758c0010000000000000001";

const VALID_CREATE_EVENT_ARGS = {
  categoryId: CATEGORY_ID,
  title: "Planzo AI Summit",
  description: "Admin-created conference via AI tool preview.",
  eventType: "ONLINE",
  totalSpots: 100,
  amount: 499,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/ai-summit",
};

interface RouteModule {
  POST?: (request: Request) => Promise<Response>;
}

async function loadChatRoute(): Promise<RouteModule> {
  const routePath: string = "../../../src/app/api/admin/ai/chat/route";
  return (await import(routePath)) as RouteModule;
}

async function loadConfirmRoute(): Promise<RouteModule> {
  const routePath: string = "../../../src/app/api/admin/ai/confirm/route";
  return (await import(routePath)) as RouteModule;
}

function jsonRequest(url: string, body: unknown): Request {
  return new Request(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("Admin AI API workflow: Prompt -> GroqAdapter -> Preview -> Confirmation -> Execution (RED)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuth.mockResolvedValue({
      user: {
        id: ADMIN_ID,
        name: "Admin User",
        email: "admin@planzo.test",
        role: "admin",
      },
      expires: new Date(Date.now() + 3600_000).toISOString(),
    });

    mockExecuteTool.mockResolvedValue({
      ok: true,
      toolName: "create_event",
      data: {
        id: "6758c0010000000000000777",
        title: VALID_CREATE_EVENT_ARGS.title,
        eventCode: "EVT-2026-AI0001",
        eventType: "ONLINE",
        status: "DRAFT",
        visibility: "PUBLIC",
        organizerId: ADMIN_ID,
        categoryId: CATEGORY_ID,
        totalSpots: 100,
        availableSpots: 100,
        amount: 499,
        currency: DEFAULT_CURRENCY,
        startDate: VALID_CREATE_EVENT_ARGS.startDate,
        endDate: VALID_CREATE_EVENT_ARGS.endDate,
        registrationStartDate: VALID_CREATE_EVENT_ARGS.registrationStartDate,
        registrationEndDate: VALID_CREATE_EVENT_ARGS.registrationEndDate,
        onlineMeetingUrl: VALID_CREATE_EVENT_ARGS.onlineMeetingUrl,
      },
    });
  });

  describe("Authentication and authorization", () => {
    it("rejects unauthenticated and non-admin requests on chat and confirm endpoints", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      const { POST: confirmPOST } = await loadConfirmRoute();
      expect(chatPOST).toBeDefined();
      expect(confirmPOST).toBeDefined();

      mockAuth.mockResolvedValueOnce(null);
      const chatUnauth = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create an event",
        }),
      );
      expect(chatUnauth.status).toBe(401);

      mockAuth.mockResolvedValueOnce(null);
      const confirmUnauth = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: "call_1",
          toolName: "create_event",
          arguments: VALID_CREATE_EVENT_ARGS,
          confirmationToken: "token",
        }),
      );
      expect(confirmUnauth.status).toBe(401);

      for (const nonAdminRole of ["user", "organizer"]) {
        mockAuth.mockResolvedValueOnce({
          user: {
            id: "6758c0010000000000000111",
            name: "Standard User",
            email: "user@planzo.test",
            role: nonAdminRole,
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        });
        const chatForbidden = await chatPOST!(
          jsonRequest("http://localhost:3000/api/admin/ai/chat", {
            prompt: "Create an event",
          }),
        );
        expect(chatForbidden.status).toBe(403);

        mockAuth.mockResolvedValueOnce({
          user: {
            id: "6758c0010000000000000111",
            name: "Standard User",
            email: "user@planzo.test",
            role: nonAdminRole,
          },
          expires: new Date(Date.now() + 3600_000).toISOString(),
        });
        const confirmForbidden = await confirmPOST!(
          jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
            id: "call_1",
            toolName: "create_event",
            arguments: VALID_CREATE_EVENT_ARGS,
            confirmationToken: "token",
          }),
        );
        expect(confirmForbidden.status).toBe(403);
      }

      expect(mockSendAdminPrompt).not.toHaveBeenCalled();
      expect(mockExecuteTool).not.toHaveBeenCalled();
    });
  });

  describe("Prompt -> GroqAdapter -> Tool preview (never executes tools)", () => {
    it("accepts valid admin prompts and returns normal text responses without executing tools", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      expect(chatPOST).toBeDefined();

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: true,
        model: "openai/gpt-oss-20b",
        content: "Which category ID should I assign to the event?",
        toolCalls: [],
      });

      const response = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Help me draft a developer summit.",
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        content: string | null;
        toolCalls: unknown[];
      };
      expect(body.content).toBe(
        "Which category ID should I assign to the event?",
      );
      expect(body.toolCalls).toEqual([]);
      expect(mockSendAdminPrompt).toHaveBeenCalledWith(
        expect.objectContaining({
          prompt: "Help me draft a developer summit.",
        }),
      );
      expect(mockExecuteTool).not.toHaveBeenCalled();
    });

    it("returns single and multiple tool-call previews with confirmation tokens and never executes tools before confirmation", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      expect(chatPOST).toBeDefined();

      const secondArgs = {
        ...VALID_CREATE_EVENT_ARGS,
        title: "Planzo Winter Edition",
        totalSpots: 50,
      };

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: true,
        model: "openai/gpt-oss-20b",
        content: null,
        toolCalls: [
          {
            id: "call_1",
            name: "create_event",
            arguments: VALID_CREATE_EVENT_ARGS,
          },
          {
            id: "call_2",
            name: "create_event",
            arguments: secondArgs,
          },
        ],
      });

      const response = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create two events for December.",
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        toolCalls: Array<{
          id: string;
          name: string;
          arguments: Record<string, unknown>;
          confirmationToken: string;
        }>;
      };
      expect(body.toolCalls).toHaveLength(2);
      expect(body.toolCalls[0]).toMatchObject({
        id: "call_1",
        name: "create_event",
        arguments: VALID_CREATE_EVENT_ARGS,
        confirmationToken: expect.any(String),
      });
      expect(body.toolCalls[1]).toMatchObject({
        id: "call_2",
        name: "create_event",
        arguments: secondArgs,
        confirmationToken: expect.any(String),
      });
      expect(mockExecuteTool).not.toHaveBeenCalled();
    });

    it("rejects empty prompts, unknown tools, invalid arguments, and handles Groq API failures safely", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      expect(chatPOST).toBeDefined();

      const emptyRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", { prompt: "   " }),
      );
      expect(emptyRes.status).toBe(400);

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "UNKNOWN_TOOL",
          message: "Unknown tool 'drop_events'.",
        },
      });
      const unknownToolRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Drop all events",
        }),
      );
      expect(unknownToolRes.status).toBe(400);

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "INVALID_TOOL_CALL",
          message: "Tool call 'create_event' arguments failed validation.",
          fieldErrors: { totalSpots: "Total spots must be greater than 0." },
        },
      });
      const invalidArgsRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create an event with -5 spots",
        }),
      );
      expect(invalidArgsRes.status).toBe(400);

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: false,
        error: {
          code: "GROQ_API_ERROR",
          message: "Unable to complete request with Groq service.",
        },
      });
      const groqErrRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create an event",
        }),
      );
      expect(groqErrRes.status).toBeGreaterThanOrEqual(500);
      expect(mockExecuteTool).not.toHaveBeenCalled();
    });
  });

  describe("Confirmation -> Validation -> Execution -> Replay & tamper protection", () => {
    it("executes a confirmed tool call with server-derived AdminContext and rejects client-supplied context or tampered arguments", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      const { POST: confirmPOST } = await loadConfirmRoute();
      expect(chatPOST).toBeDefined();
      expect(confirmPOST).toBeDefined();

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: true,
        model: "openai/gpt-oss-20b",
        content: null,
        toolCalls: [
          {
            id: "call_confirm_01",
            name: "create_event",
            arguments: VALID_CREATE_EVENT_ARGS,
          },
        ],
      });

      const chatRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create Planzo AI Summit",
        }),
      );
      expect(chatRes.status).toBe(200);
      const chatBody = (await chatRes.json()) as {
        toolCalls: Array<{
          id: string;
          name: string;
          arguments: Record<string, unknown>;
          confirmationToken: string;
        }>;
      };
      const preview = chatBody.toolCalls[0];

      // Attempt client-side tampering with arguments (changing price/spots)
      const tamperedRes = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: preview.id,
          toolName: preview.name,
          arguments: {
            ...preview.arguments,
            amount: 0,
            totalSpots: 9999,
          },
          confirmationToken: preview.confirmationToken,
          context: { adminId: OTHER_ADMIN_ID },
        }),
      );
      expect([400, 403]).toContain(tamperedRes.status);
      expect(mockExecuteTool).not.toHaveBeenCalled();

      // Valid confirmation by the same admin succeeds and passes trusted AdminContext from session
      const validConfirmRes = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: preview.id,
          toolName: preview.name,
          arguments: preview.arguments,
          confirmationToken: preview.confirmationToken,
        }),
      );
      expect(validConfirmRes.status).toBe(200);
      expect(mockExecuteTool).toHaveBeenCalledTimes(1);
      expect(mockExecuteTool).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "create_event",
          args: VALID_CREATE_EVENT_ARGS,
          context: expect.objectContaining({
            adminId: ADMIN_ID,
            adminRole: "admin",
          }),
        }),
      );
    });

    it("prevents duplicate execution when the same confirmation is submitted twice", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      const { POST: confirmPOST } = await loadConfirmRoute();
      expect(chatPOST).toBeDefined();
      expect(confirmPOST).toBeDefined();

      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: true,
        model: "openai/gpt-oss-20b",
        content: null,
        toolCalls: [
          {
            id: "call_replay_01",
            name: "create_event",
            arguments: VALID_CREATE_EVENT_ARGS,
          },
        ],
      });

      const chatRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create Planzo AI Summit",
        }),
      );
      const chatBody = (await chatRes.json()) as {
        toolCalls: Array<{
          id: string;
          name: string;
          arguments: Record<string, unknown>;
          confirmationToken: string;
        }>;
      };
      const preview = chatBody.toolCalls[0];

      const firstConfirm = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: preview.id,
          toolName: preview.name,
          arguments: preview.arguments,
          confirmationToken: preview.confirmationToken,
        }),
      );
      expect(firstConfirm.status).toBe(200);

      const secondConfirm = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: preview.id,
          toolName: preview.name,
          arguments: preview.arguments,
          confirmationToken: preview.confirmationToken,
        }),
      );
      expect(secondConfirm.status).toBe(409);
      expect(mockExecuteTool).toHaveBeenCalledTimes(1);
    });

    it("requires server-side validation on confirm and propagates executeTool errors safely", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      const { POST: confirmPOST } = await loadConfirmRoute();
      expect(chatPOST).toBeDefined();
      expect(confirmPOST).toBeDefined();

      // Reject unknown tool or protected field injection even directly on confirm
      const unknownConfirm = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: "call_bad",
          toolName: "delete_database",
          arguments: {},
          confirmationToken: "forged-token",
        }),
      );
      expect([400, 403]).toContain(unknownConfirm.status);
      expect(mockExecuteTool).not.toHaveBeenCalled();

      // Propagate tool execution failure cleanly
      mockSendAdminPrompt.mockResolvedValueOnce({
        ok: true,
        model: "openai/gpt-oss-20b",
        content: null,
        toolCalls: [
          {
            id: "call_exec_fail_01",
            name: "create_event",
            arguments: VALID_CREATE_EVENT_ARGS,
          },
        ],
      });

      const chatRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Create Planzo AI Summit",
        }),
      );
      const { toolCalls } = (await chatRes.json()) as {
        toolCalls: Array<{
          id: string;
          name: string;
          arguments: Record<string, unknown>;
          confirmationToken: string;
        }>;
      };

      mockExecuteTool.mockResolvedValueOnce({
        ok: false,
        toolName: "create_event",
        error: {
          code: "INVALID_ARGUMENTS",
          message: "Validation failed.",
          fieldErrors: {
            categoryId: "Selected event category does not exist.",
          },
        },
      });

      const failedConfirmRes = await confirmPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/confirm", {
          id: toolCalls[0].id,
          toolName: toolCalls[0].name,
          arguments: toolCalls[0].arguments,
          confirmationToken: toolCalls[0].confirmationToken,
        }),
      );
      expect(failedConfirmRes.status).toBe(400);
      const errBody = (await failedConfirmRes.json()) as {
        error?: string;
        errors?: Record<string, string>;
      };
      expect(errBody.error).toBeDefined();
      expect(errBody.errors?.categoryId).toMatch(/does not exist/i);
    });
  });

  describe("Multi-step tool chaining (lookup IDs first, max 5 tools per prompt)", () => {
    it("chains find_events lookup automatically before proposing a confirmation-gated update_event action", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      expect(chatPOST).toBeDefined();

      const foundEventId = "6758c0010000000000000888";

      // Step 1: Groq calls find_events because user didn't pass an ObjectId
      mockSendAdminPrompt
        .mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: null,
          toolCalls: [
            {
              id: "call_find_1",
              name: "find_events",
              arguments: { title: "Planzo Winter Summit" },
            },
          ],
        })
        // Step 2: After receiving find_events result, Groq proposes update_event
        .mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: "Please confirm updating ticket price to 999 INR.",
          toolCalls: [
            {
              id: "call_update_1",
              name: "update_event",
              arguments: {
                eventId: foundEventId,
                amount: 999,
              },
            },
          ],
        });

      mockExecuteTool.mockResolvedValueOnce({
        ok: true,
        toolName: "find_events",
        data: {
          events: [
            {
              id: foundEventId,
              title: "Planzo Winter Summit",
              eventCode: "EVT-2026-WINTER",
              status: "PUBLISHED",
            },
          ],
          pagination: { total: 1, page: 1, limit: 10 },
        },
      });

      const response = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Update Planzo Winter Summit ticket price to 999 INR.",
        }),
      );

      expect(response.status).toBe(200);
      const body = (await response.json()) as {
        content: string | null;
        executedTools: Array<{ id: string; name: string; ok: boolean }>;
        toolCalls: Array<{
          id: string;
          name: string;
          arguments: Record<string, unknown>;
          confirmationToken: string;
        }>;
      };

      // Only read-only find_events executed automatically; update_event waits for confirmation
      expect(mockExecuteTool).toHaveBeenCalledTimes(1);
      expect(mockExecuteTool).toHaveBeenCalledWith(
        expect.objectContaining({
          toolName: "find_events",
          args: { title: "Planzo Winter Summit" },
          context: expect.objectContaining({
            adminId: ADMIN_ID,
            adminRole: "admin",
          }),
        }),
      );
      expect(body.executedTools).toEqual([
        { id: "call_find_1", name: "find_events", ok: true },
      ]);
      expect(body.toolCalls).toHaveLength(1);
      expect(body.toolCalls[0]).toMatchObject({
        id: "call_update_1",
        name: "update_event",
        arguments: { eventId: foundEventId, amount: 999 },
        confirmationToken: expect.any(String),
      });
    });

    it("chains multiple read-only tools and stops at the maximum of 5 tool calls per prompt", async () => {
      const { POST: chatPOST } = await loadChatRoute();
      expect(chatPOST).toBeDefined();

      const foundEventId = "6758c0010000000000000889";

      mockSendAdminPrompt
        .mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: null,
          toolCalls: [
            {
              id: "call_find_stats_1",
              name: "find_events",
              arguments: { title: "AI Conference" },
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: null,
          toolCalls: [
            {
              id: "call_stats_2",
              name: "get_booking_statistics",
              arguments: { eventId: foundEventId },
            },
          ],
        })
        .mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: "AI Conference has 25 confirmed bookings and 75 spots left.",
          toolCalls: [],
        });

      mockExecuteTool
        .mockResolvedValueOnce({
          ok: true,
          toolName: "find_events",
          data: { events: [{ id: foundEventId, title: "AI Conference" }] },
        })
        .mockResolvedValueOnce({
          ok: true,
          toolName: "get_booking_statistics",
          data: { totalBookings: 25, confirmedBookings: 25, availableSpots: 75 },
        });

      const statsRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Show booking statistics for AI Conference",
        }),
      );
      expect(statsRes.status).toBe(200);
      const statsBody = (await statsRes.json()) as {
        content: string;
        toolCalls: unknown[];
        executedTools: Array<{ name: string }>;
      };
      expect(statsBody.content).toContain("25 confirmed bookings");
      expect(statsBody.toolCalls).toEqual([]);
      expect(statsBody.executedTools.map((t) => t.name)).toEqual([
        "find_events",
        "get_booking_statistics",
      ]);

      // Enforce max 5 tool calls per prompt limit
      vi.clearAllMocks();
      mockAuth.mockResolvedValue({
        user: {
          id: ADMIN_ID,
          name: "Admin User",
          email: "admin@planzo.test",
          role: "admin",
        },
        expires: new Date(Date.now() + 3600_000).toISOString(),
      });

      for (let i = 1; i <= 6; i++) {
        mockSendAdminPrompt.mockResolvedValueOnce({
          ok: true,
          model: "openai/gpt-oss-20b",
          content: null,
          toolCalls: [
            {
              id: `call_loop_${i}`,
              name: "find_events",
              arguments: { title: `Loop ${i}` },
            },
          ],
        });
      }
      mockExecuteTool.mockResolvedValue({
        ok: true,
        toolName: "find_events",
        data: { events: [] },
      });

      const limitRes = await chatPOST!(
        jsonRequest("http://localhost:3000/api/admin/ai/chat", {
          prompt: "Keep searching indefinitely",
        }),
      );
      expect(limitRes.status).toBe(400);
      const limitBody = (await limitRes.json()) as { code?: string };
      expect(limitBody.code).toBe("TOOL_CHAIN_LIMIT_EXCEEDED");
      expect(mockExecuteTool).toHaveBeenCalledTimes(5);
    });
  });
});
