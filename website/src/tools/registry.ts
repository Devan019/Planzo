import { getBookingStatisticsTool } from "@/tools/bookings/get-booking-statistics.tool";
import { getEventAttendeesTool } from "@/tools/bookings/get-event-attendees.tool";
import { createEventTool } from "@/tools/events/create-event.tool";
import { deleteEventTool } from "@/tools/events/delete-event.tool";
import { findEventsTool } from "@/tools/events/find-events.tool";
import { manageEventAvailabilityTool } from "@/tools/events/manage-event-availability.tool";
import { manageEventCapacityTool } from "@/tools/events/manage-event-capacity.tool";
import { updateEventTool } from "@/tools/events/update-event.tool";
import { type AdminTool, ToolExecutionError } from "@/tools/types";

/**
 * In-memory registry of unique, provider-independent admin tools.
 */
export class ToolRegistry {
  private readonly tools = new Map<string, AdminTool<unknown, unknown>>();

  register<TInput, TOutput>(tool: AdminTool<TInput, TOutput>): this {
    const normalizedName =
      typeof tool.name === "string" ? tool.name.trim() : "";
    if (!normalizedName) {
      throw new ToolExecutionError({
        code: "INVALID_ARGUMENTS",
        message: "Tool name must be a non-empty string.",
      });
    }

    if (this.tools.has(normalizedName)) {
      throw new ToolExecutionError({
        code: "DUPLICATE_TOOL",
        message: `Tool '${normalizedName}' is already registered.`,
      });
    }

    this.tools.set(
      normalizedName,
      tool as unknown as AdminTool<unknown, unknown>,
    );
    return this;
  }

  get(name: string): AdminTool<unknown, unknown> | undefined {
    const normalizedName = typeof name === "string" ? name.trim() : "";
    if (!normalizedName) {
      return undefined;
    }
    return this.tools.get(normalizedName);
  }

  has(name: string): boolean {
    return this.get(name) !== undefined;
  }

  list(): ReadonlyArray<AdminTool<unknown, unknown>> {
    return Array.from(this.tools.values());
  }
}

export function createToolRegistry(
  initialTools: ReadonlyArray<AdminTool<never, unknown>> = [],
): ToolRegistry {
  const registry = new ToolRegistry();
  for (const tool of initialTools) {
    registry.register(tool);
  }
  return registry;
}

export const adminToolRegistry = new ToolRegistry()
  .register(createEventTool)
  .register(findEventsTool)
  .register(updateEventTool)
  .register(deleteEventTool)
  .register(manageEventCapacityTool)
  .register(manageEventAvailabilityTool)
  .register(getBookingStatisticsTool)
  .register(getEventAttendeesTool);
