import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { TICKET_STATUSES } from "@/lib/events/constants";
import {
  buildPaginationMeta,
  escapeRegExp,
  MAX_EVENT_LIMIT,
  type PaginationMeta,
} from "@/lib/events/validation";
import { Event } from "@/models/event";
import { Ticket } from "@/models/ticket";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

const DEFAULT_ATTENDEES_PAGE = 1;
const DEFAULT_ATTENDEES_LIMIT = 20;

const getEventAttendeesShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event.",
  ),
  status: z
    .enum(TICKET_STATUSES, {
      error: `Ticket status must be one of: ${TICKET_STATUSES.join(", ")}.`,
    })
    .nullish()
    .transform((val) => (val === null ? undefined : val))
    .optional()
    .meta({
      type: "string",
      enum: [...TICKET_STATUSES],
      description: "Optional ticket status filter.",
    }),
  search: z
    .string({ error: "Search term must be a string." })
    .trim()
    .max(120)
    .nullish()
    .transform((val) =>
      val === undefined || val === null || val.length === 0 ? undefined : val,
    )
    .optional()
    .meta({
      type: "string",
      description:
        "Optional search query matching attendee name, email, or ticket code.",
    }),
  page: z
    .number({ error: "Page must be an integer." })
    .int({ message: "Page must be a whole number." })
    .min(1, { message: "Page must be at least 1." })
    .default(DEFAULT_ATTENDEES_PAGE)
    .optional()
    .meta({
      type: "integer",
      minimum: 1,
      description: "1-based page number (default: 1).",
    }),
  limit: z
    .number({ error: "Limit must be an integer." })
    .int({ message: "Limit must be a whole number." })
    .min(1, { message: "Limit must be at least 1." })
    .max(MAX_EVENT_LIMIT, {
      message: `Limit must not exceed ${MAX_EVENT_LIMIT}.`,
    })
    .default(DEFAULT_ATTENDEES_LIMIT)
    .optional()
    .meta({
      type: "integer",
      minimum: 1,
      maximum: MAX_EVENT_LIMIT,
      description: "Maximum attendees per page (default: 20).",
    }),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(getEventAttendeesShape));

export type GetEventAttendeesInput = z.infer<
  z.ZodObject<typeof getEventAttendeesShape>
>;

export const GetEventAttendeesInputSchema: z.ZodType<GetEventAttendeesInput> =
  z
    .looseObject(getEventAttendeesShape, {
      error: "Invalid get_event_attendees arguments.",
    })
    .superRefine((data, ctx) => {
      rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);
    })
    .transform((data) => ({
      eventId: data.eventId,
      ...(data.status !== undefined ? { status: data.status } : {}),
      ...(data.search !== undefined ? { search: data.search } : {}),
      page: data.page ?? DEFAULT_ATTENDEES_PAGE,
      limit: data.limit ?? DEFAULT_ATTENDEES_LIMIT,
    }));

export interface EventAttendeeRecord {
  id: string;
  bookingId: string;
  ticketCode: string;
  status: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeeContactNo: string;
}

export interface GetEventAttendeesOutput {
  eventId: string;
  title: string;
  attendees: EventAttendeeRecord[];
  pagination: PaginationMeta;
}

export const getEventAttendeesTool: AdminTool<
  GetEventAttendeesInput,
  GetEventAttendeesOutput
> = {
  name: "get_event_attendees",
  description:
    "Retrieve authorized ticketed attendee details for an event with optional status filtering, search, and pagination.",
  inputSchema: GetEventAttendeesInputSchema,
  async execute(
    input: GetEventAttendeesInput,
    context: AdminContext,
  ): Promise<GetEventAttendeesOutput> {
    assertValidAdminContext(context);

    const page = input.page ?? DEFAULT_ATTENDEES_PAGE;
    const limit = input.limit ?? DEFAULT_ATTENDEES_LIMIT;
    const skip = (page - 1) * limit;

    try {
      await connectToDatabase();

      const event = await Event.findById(input.eventId);
      if (!event) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Event not found.",
          fieldErrors: { eventId: "Event not found." },
        });
      }

      const filter: Record<string, unknown> = { eventId: input.eventId };
      if (input.status) {
        filter.status = input.status;
      }
      if (input.search) {
        const searchRegex = {
          $regex: escapeRegExp(input.search),
          $options: "i",
        };
        filter.$or = [
          { attendeeName: searchRegex },
          { attendeeEmail: searchRegex },
          { ticketCode: searchRegex },
        ];
      }

      const [docs, total] = await Promise.all([
        Ticket.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Ticket.countDocuments(filter),
      ]);

      const attendees: EventAttendeeRecord[] = docs.map((doc) => {
        const record = doc as unknown as {
          _id?: { toString(): string } | string;
          bookingId?: { toString(): string } | string;
          ticketCode?: string;
          status?: string;
          attendeeName?: string;
          attendeeEmail?: string;
          attendeeContactNo?: string;
        };

        return {
          id:
            typeof record._id === "string"
              ? record._id
              : (record._id?.toString() ?? ""),
          bookingId:
            typeof record.bookingId === "string"
              ? record.bookingId
              : (record.bookingId?.toString() ?? ""),
          ticketCode: record.ticketCode ?? "",
          status: record.status ?? "PENDING",
          attendeeName: record.attendeeName ?? "",
          attendeeEmail: record.attendeeEmail ?? "",
          attendeeContactNo: record.attendeeContactNo ?? "",
        };
      });

      return {
        eventId: event._id?.toString() ?? input.eventId,
        title: event.title,
        attendees,
        pagination: buildPaginationMeta(page, limit, total),
      };
    } catch (error: unknown) {
      handleDatabaseToolError(
        error,
        "Unable to retrieve event attendees right now.",
      );
    }
  },
};
