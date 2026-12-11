import { createEventForAdmin } from "@/lib/events/creation-service";
import {
  type EventCreateInput,
  EventCreateInputSchema,
} from "@/lib/events/event-creation-schema";
import type { EventCategorySummary, SerializedEvent } from "@/lib/events/serialize";
import {
  type AdminContext,
  type AdminTool,
  ToolExecutionError,
  type ToolErrorCode,
} from "@/tools/types";

export interface CreateEventToolSummary {
  id: string;
  title: string;
  eventCode: string;
  eventType: string;
  status: string;
  visibility: string;
  organizerId: string;
  categoryId: string;
  category?: EventCategorySummary;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  currency: string;
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationEndDate: string;
  venueName?: string;
  city?: string;
  state?: string;
  country?: string;
  onlineMeetingUrl?: string;
  createdAt?: string;
  updatedAt?: string;
}

function mapStatusToToolErrorCode(
  status: 400 | 401 | 403 | 409 | 500,
): ToolErrorCode {
  switch (status) {
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 409:
      return "CONFLICT";
    case 400:
      return "INVALID_ARGUMENTS";
    default:
      return "EXECUTION_ERROR";
  }
}

function toSafeEventSummary(event: SerializedEvent): CreateEventToolSummary {
  return {
    id: event.id,
    title: event.title,
    eventCode: event.eventCode,
    eventType: event.eventType,
    status: event.status,
    visibility: event.visibility,
    organizerId: event.organizerId,
    categoryId: event.categoryId,
    ...(event.category ? { category: event.category } : {}),
    totalSpots: event.totalSpots,
    availableSpots: event.availableSpots,
    amount: event.amount,
    currency: event.currency,
    startDate: event.startDate,
    endDate: event.endDate,
    registrationStartDate: event.registrationStartDate,
    registrationEndDate: event.registrationEndDate,
    ...(event.venueName ? { venueName: event.venueName } : {}),
    ...(event.city ? { city: event.city } : {}),
    ...(event.state ? { state: event.state } : {}),
    ...(event.country ? { country: event.country } : {}),
    ...(event.onlineMeetingUrl
      ? { onlineMeetingUrl: event.onlineMeetingUrl }
      : {}),
    ...(event.createdAt ? { createdAt: event.createdAt } : {}),
    ...(event.updatedAt ? { updatedAt: event.updatedAt } : {}),
  };
}

export const createEventTool: AdminTool<
  EventCreateInput,
  CreateEventToolSummary
> = {
  name: "create_event",
  description:
    "Create a new Planzo event in DRAFT status with validated schedule, pricing, capacity, and venue or online meeting details.",
  inputSchema: EventCreateInputSchema,
  async execute(
    input: EventCreateInput,
    context: AdminContext,
  ): Promise<CreateEventToolSummary> {
    if (
      !context ||
      typeof context.adminId !== "string" ||
      context.adminId.trim().length === 0
    ) {
      throw new ToolExecutionError({
        code: "UNAUTHORIZED",
        message: "Authenticated AdminContext with adminId is required.",
      });
    }

    if (
      context.adminRole !== undefined &&
      context.adminRole.trim().toLowerCase() !== "admin"
    ) {
      throw new ToolExecutionError({
        code: "FORBIDDEN",
        message: "Forbidden: Admin access is required.",
      });
    }

    const result = await createEventForAdmin(context.adminId, input);
    if (!result.ok) {
      throw new ToolExecutionError({
        code: mapStatusToToolErrorCode(result.status),
        message: result.error,
        ...(result.errors ? { fieldErrors: result.errors } : {}),
      });
    }

    return toSafeEventSummary(result.event);
  },
};
