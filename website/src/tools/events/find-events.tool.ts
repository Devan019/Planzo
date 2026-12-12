import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { EVENT_STATUSES, EVENT_TYPES } from "@/lib/events/constants";
import { resolveCategoryFilterIds } from "@/lib/events/query";
import {
  type SerializableEvent,
  type SerializedEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import {
  buildPaginationMeta,
  DEFAULT_EVENT_LIMIT,
  DEFAULT_EVENT_PAGE,
  escapeRegExp,
  MAX_EVENT_LIMIT,
  type PaginationMeta,
} from "@/lib/events/validation";
import { Event } from "@/models/event";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  rejectUnexpectedAndProtectedKeys,
} from "@/tools/shared";
import type { AdminContext, AdminTool } from "@/tools/types";

const findEventsShape = {
  title: z
    .string({ error: "Title filter must be a string." })
    .trim()
    .max(200)
    .nullish()
    .transform((val) =>
      val === undefined || val === null || val.length === 0 ? undefined : val,
    )
    .optional()
    .meta({
      type: "string",
      description: "Optional partial case-insensitive event title to search.",
    }),
  category: z
    .string({ error: "Category filter must be a string." })
    .trim()
    .max(100)
    .nullish()
    .transform((val) =>
      val === undefined || val === null || val.length === 0 ? undefined : val,
    )
    .optional()
    .meta({
      type: "string",
      description: "Optional EventCategory 24-hex ObjectId or category name.",
    }),
  status: z
    .enum(EVENT_STATUSES, {
      error: `Status must be one of: ${EVENT_STATUSES.join(", ")}.`,
    })
    .nullish()
    .transform((val) => (val === null ? undefined : val))
    .optional()
    .meta({
      type: "string",
      enum: [...EVENT_STATUSES],
      description: "Optional event status filter.",
    }),
  eventType: z
    .enum(EVENT_TYPES, {
      error: `Event type must be one of: ${EVENT_TYPES.join(", ")}.`,
    })
    .nullish()
    .transform((val) => (val === null ? undefined : val))
    .optional()
    .meta({
      type: "string",
      enum: [...EVENT_TYPES],
      description: "Optional event type filter.",
    }),
  page: z
    .number({ error: "Page must be an integer." })
    .int({ message: "Page must be a whole number." })
    .min(1, { message: "Page must be at least 1." })
    .default(DEFAULT_EVENT_PAGE)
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
    .default(DEFAULT_EVENT_LIMIT)
    .optional()
    .meta({
      type: "integer",
      minimum: 1,
      maximum: MAX_EVENT_LIMIT,
      description: "Maximum events returned per page (default: 10).",
    }),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(findEventsShape));

export type FindEventsInput = z.infer<z.ZodObject<typeof findEventsShape>>;

export const FindEventsInputSchema: z.ZodType<FindEventsInput> = z
  .looseObject(findEventsShape, { error: "Invalid find_events arguments." })
  .superRefine((data, ctx) => {
    rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);
  })
  .transform((data) => ({
    ...(data.title !== undefined ? { title: data.title } : {}),
    ...(data.category !== undefined ? { category: data.category } : {}),
    ...(data.status !== undefined ? { status: data.status } : {}),
    ...(data.eventType !== undefined ? { eventType: data.eventType } : {}),
    page: data.page ?? DEFAULT_EVENT_PAGE,
    limit: data.limit ?? DEFAULT_EVENT_LIMIT,
  }));

export interface FindEventsOutput {
  events: SerializedEvent[];
  pagination: PaginationMeta;
}

export const findEventsTool: AdminTool<FindEventsInput, FindEventsOutput> = {
  name: "find_events",
  description:
    "Search Planzo events by partial title, category, status, or eventType with pagination.",
  inputSchema: FindEventsInputSchema,
  async execute(
    input: FindEventsInput,
    context: AdminContext,
  ): Promise<FindEventsOutput> {
    assertValidAdminContext(context);

    const page = input.page ?? DEFAULT_EVENT_PAGE;
    const limit = input.limit ?? DEFAULT_EVENT_LIMIT;
    const skip = (page - 1) * limit;

    try {
      await connectToDatabase();

      const filter: Record<string, unknown> = {};
      if (input.title) {
        filter.title = { $regex: escapeRegExp(input.title), $options: "i" };
      }

      if (input.category) {
        const categoryIds = await resolveCategoryFilterIds(input.category);
        if (!categoryIds || categoryIds.length === 0) {
          return {
            events: [],
            pagination: buildPaginationMeta(page, limit, 0),
          };
        }
        filter.categoryId =
          categoryIds.length === 1 ? categoryIds[0] : { $in: categoryIds };
      }

      if (input.status) {
        filter.status = input.status;
      }

      if (input.eventType) {
        filter.eventType = input.eventType;
      }

      const query = Event.find(filter);
      const populated =
        typeof (query as { populate?: unknown }).populate === "function"
          ? (
              query as {
                populate: (
                  path: string,
                  select: string,
                ) => ReturnType<typeof Event.find>;
              }
            ).populate("categoryId", "name isActive")
          : query;

      const [docs, total] = await Promise.all([
        populated.sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
        Event.countDocuments(filter),
      ]);

      return {
        events: docs.map((doc) =>
          serializeEvent(doc as unknown as SerializableEvent),
        ),
        pagination: buildPaginationMeta(page, limit, total),
      };
    } catch (error: unknown) {
      handleDatabaseToolError(error, "Unable to search events right now.");
    }
  },
};
