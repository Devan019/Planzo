import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import {
  BACKEND_CONTROLLED_EVENT_FIELDS,
  EventCreateInputSchema,
} from "@/lib/events/event-creation-schema";

const { mockCreateEventForAdmin } = vi.hoisted(() => ({
  mockCreateEventForAdmin: vi.fn(),
}));

vi.mock("@/lib/events/creation-service", () => ({
  createEventForAdmin: mockCreateEventForAdmin,
}));

import { createEventTool } from "@/tools/events/create-event.tool";
import { executeTool } from "@/tools/executor";
import {
  adminToolRegistry,
  createToolRegistry,
  ToolRegistry,
} from "@/tools/registry";
import { type AdminContext, ToolExecutionError } from "@/tools/types";

const CATEGORY_ID = "6758c0010000000000000001";
const ADMIN_ID = "6758c0010000000000000900";

const TRUSTED_CONTEXT: AdminContext = {
  adminId: ADMIN_ID,
  adminEmail: "admin@planzo.test",
  adminRole: "admin",
  requestContext: {
    requestId: "req-123",
    source: "admin-console",
  },
};

const VALID_ONLINE_ARGS = {
  categoryId: CATEGORY_ID,
  title: "Planzo Tool Architecture Summit",
  description: "Hands-on walkthrough for admin tools and validation.",
  eventType: "ONLINE",
  totalSpots: 150,
  amount: 0,
  startDate: "2026-12-25T09:00:00.000Z",
  endDate: "2026-12-25T17:00:00.000Z",
  registrationStartDate: "2026-12-12T00:00:00.000Z",
  registrationEndDate: "2026-12-24T23:59:59.000Z",
  onlineMeetingUrl: "https://meet.planzo.test/tool-summit",
};

describe("create_event admin tool, registry, and executor (unit)", () => {
  beforeEach(() => {
    mockCreateEventForAdmin.mockReset();
    mockCreateEventForAdmin.mockResolvedValue({
      ok: true,
      status: 201,
      event: {
        id: "6758c0010000000000000888",
        organizerId: ADMIN_ID,
        categoryId: CATEGORY_ID,
        category: { id: CATEGORY_ID, name: "Engineering", isActive: true },
        title: VALID_ONLINE_ARGS.title,
        description: VALID_ONLINE_ARGS.description,
        eventCode: "EVT-2026-TOOL01",
        eventType: "ONLINE",
        status: "DRAFT",
        visibility: "PUBLIC",
        totalSpots: 150,
        availableSpots: 150,
        amount: 0,
        currency: DEFAULT_CURRENCY,
        startDate: VALID_ONLINE_ARGS.startDate,
        endDate: VALID_ONLINE_ARGS.endDate,
        registrationStartDate: VALID_ONLINE_ARGS.registrationStartDate,
        registrationEndDate: VALID_ONLINE_ARGS.registrationEndDate,
        onlineMeetingUrl: VALID_ONLINE_ARGS.onlineMeetingUrl,
        createdAt: "2026-12-11T10:00:00.000Z",
        updatedAt: "2026-12-11T10:00:00.000Z",
      },
    });
  });

  describe("tool definition and registry", () => {
    it("defines create_event with EventCreateInputSchema and registers it in adminToolRegistry", () => {
      expect(createEventTool.name).toBe("create_event");
      expect(createEventTool.description.length).toBeGreaterThan(10);
      expect(createEventTool.inputSchema).toBe(EventCreateInputSchema);

      const registered = adminToolRegistry.get("create_event");
      expect(registered).toBe(createEventTool);
      expect(adminToolRegistry.has("create_event")).toBe(true);
      expect(adminToolRegistry.list()).toContain(createEventTool);
    });

    it("rejects duplicate tool registration and blank tool names", () => {
      const registry = new ToolRegistry().register(createEventTool);

      expect(() => registry.register(createEventTool)).toThrowError(
        ToolExecutionError,
      );
      try {
        registry.register(createEventTool);
      } catch (err) {
        expect((err as ToolExecutionError).code).toBe("DUPLICATE_TOOL");
      }

      expect(() =>
        registry.register({
          ...createEventTool,
          name: "   ",
        }),
      ).toThrowError(ToolExecutionError);
    });

    it("creates isolated registries via createToolRegistry and looks up tools safely", () => {
      const emptyRegistry = createToolRegistry();
      expect(emptyRegistry.list()).toEqual([]);
      expect(emptyRegistry.get("create_event")).toBeUndefined();
      expect(emptyRegistry.get("")).toBeUndefined();
    });
  });

  describe("executor validation and execution", () => {
    it("executes create_event with trusted AdminContext and returns a safe DRAFT event summary", async () => {
      const result = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: TRUSTED_CONTEXT,
      });

      expect(result.ok).toBe(true);
      if (!result.ok) return;

      expect(result.toolName).toBe("create_event");
      expect(mockCreateEventForAdmin).toHaveBeenCalledTimes(1);
      expect(mockCreateEventForAdmin).toHaveBeenCalledWith(
        ADMIN_ID,
        expect.objectContaining({
          categoryId: CATEGORY_ID,
          title: VALID_ONLINE_ARGS.title,
          eventType: "ONLINE",
          totalSpots: 150,
          amount: 0,
        }),
      );
      expect(result.data).toMatchObject({
        id: "6758c0010000000000000888",
        organizerId: ADMIN_ID,
        eventCode: "EVT-2026-TOOL01",
        status: "DRAFT",
        visibility: "PUBLIC",
        totalSpots: 150,
        availableSpots: 150,
        currency: DEFAULT_CURRENCY,
      });
      // Summary omits raw/unneeded large policy fields
      expect(result.data).not.toHaveProperty("description");
    });

    it("rejects unknown tools consistently", async () => {
      const result = await executeTool({
        toolName: "delete_all_events",
        args: VALID_ONLINE_ARGS,
        context: TRUSTED_CONTEXT,
      });

      expect(result).toEqual({
        ok: false,
        toolName: "delete_all_events",
        error: {
          code: "UNKNOWN_TOOL",
          message: "Unknown tool 'delete_all_events'.",
        },
      });
      expect(mockCreateEventForAdmin).not.toHaveBeenCalled();
    });

    it("rejects invalid arguments via Zod before invoking tool execution", async () => {
      const result = await executeTool({
        toolName: "create_event",
        args: {
          ...VALID_ONLINE_ARGS,
          categoryId: "invalid-id",
          totalSpots: -5,
        },
        context: TRUSTED_CONTEXT,
      });

      expect(result.ok).toBe(false);
      if (result.ok) return;

      expect(result.error.code).toBe("INVALID_ARGUMENTS");
      expect(result.error.fieldErrors?.categoryId).toBeDefined();
      expect(result.error.fieldErrors?.totalSpots).toBeDefined();
      expect(mockCreateEventForAdmin).not.toHaveBeenCalled();
    });

    it.each(BACKEND_CONTROLLED_EVENT_FIELDS)(
      "rejects protected field '%s' when injected in LLM tool arguments",
      async (protectedField) => {
        const spoofedValues: Record<string, unknown> = {
          organizerId: "6758c0010000000000000111",
          eventCode: "LLM-INJECTED",
          status: "PUBLISHED",
          visibility: "PRIVATE",
          availableSpots: 999,
          currency: "USD",
          createdAt: "2020-01-01T00:00:00.000Z",
          updatedAt: "2020-01-01T00:00:00.000Z",
        };

        const result = await executeTool({
          toolName: "create_event",
          args: {
            ...VALID_ONLINE_ARGS,
            [protectedField]: spoofedValues[protectedField],
          },
          context: TRUSTED_CONTEXT,
        });

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.error.code).toBe("INVALID_ARGUMENTS");
        expect(result.error.fieldErrors?.[protectedField]).toBeDefined();
        expect(mockCreateEventForAdmin).not.toHaveBeenCalled();
      },
    );

    it("never accepts AdminContext or context overrides inside LLM tool arguments", async () => {
      for (const injectedKey of ["context", "adminContext", "requestContext"]) {
        const result = await executeTool({
          toolName: "create_event",
          args: {
            ...VALID_ONLINE_ARGS,
            [injectedKey]: { adminId: "6758c0010000000000000000" },
          },
          context: TRUSTED_CONTEXT,
        });

        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.code).toBe("INVALID_ARGUMENTS");
          expect(result.error.fieldErrors?.[injectedKey]).toBeDefined();
        }
      }
      expect(mockCreateEventForAdmin).not.toHaveBeenCalled();
    });

    it("rejects missing, empty, or non-admin AdminContext", async () => {
      const missingAdminId = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: { adminId: "   " },
      });
      expect(missingAdminId.ok).toBe(false);
      if (!missingAdminId.ok) {
        expect(missingAdminId.error.code).toBe("UNAUTHORIZED");
      }

      const nonAdminRole = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: { adminId: ADMIN_ID, adminRole: "user" },
      });
      expect(nonAdminRole.ok).toBe(false);
      if (!nonAdminRole.ok) {
        expect(nonAdminRole.error.code).toBe("FORBIDDEN");
      }
      expect(mockCreateEventForAdmin).not.toHaveBeenCalled();
    });

    it("maps service errors (400 category, 409 conflict, 500) and unexpected exceptions consistently", async () => {
      mockCreateEventForAdmin.mockResolvedValueOnce({
        ok: false,
        status: 400,
        error: "Validation failed.",
        errors: { categoryId: "Selected event category does not exist." },
      });
      const catErr = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: TRUSTED_CONTEXT,
      });
      expect(catErr).toEqual({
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

      mockCreateEventForAdmin.mockResolvedValueOnce({
        ok: false,
        status: 409,
        error: "An event with this eventCode already exists.",
      });
      const conflictErr = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: TRUSTED_CONTEXT,
      });
      expect(conflictErr).toMatchObject({
        ok: false,
        error: { code: "CONFLICT" },
      });

      mockCreateEventForAdmin.mockRejectedValueOnce(
        new Error("mongodb://internal-secret crashed"),
      );
      const unexpectedErr = await executeTool({
        toolName: "create_event",
        args: VALID_ONLINE_ARGS,
        context: TRUSTED_CONTEXT,
      });
      expect(unexpectedErr.ok).toBe(false);
      if (!unexpectedErr.ok) {
        expect(unexpectedErr.error.code).toBe("EXECUTION_ERROR");
        expect(unexpectedErr.error.message).not.toContain("internal-secret");
      }
    });
  });
});
