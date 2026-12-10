import type { SortOrder } from "mongoose";
import { connectToDatabase } from "@/lib/db/mongoose";
import {
  type SerializableEvent,
  type SerializedEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import {
  buildPaginationMeta,
  escapeRegExp,
  type EventSortField,
  type PaginationMeta,
  type SearchEventsQuery,
  type SortDirection,
} from "@/lib/events/validation";
import { Event } from "@/models/event";

export interface EventListResult {
  events: SerializedEvent[];
  pagination: PaginationMeta;
}

/**
 * Builds the base filter restricting queries to upcoming PUBLISHED events.
 */
export function buildUpcomingPublishedFilter(
  now: Date = new Date(),
): Record<string, unknown> {
  return {
    status: "PUBLISHED",
    startDate: { $gte: now },
  };
}

/**
 * Builds a parameterized MongoDB filter for searching upcoming PUBLISHED events.
 */
export function buildEventSearchFilter(
  query: Omit<SearchEventsQuery, "page" | "limit" | "sortBy" | "sortOrder">,
  now: Date = new Date(),
): Record<string, unknown> {
  const filter = buildUpcomingPublishedFilter(now);

  if (query.name !== undefined) {
    filter.title = { $regex: escapeRegExp(query.name), $options: "i" };
  }

  const effectiveStartDate =
    query.startDate && query.startDate.getTime() > now.getTime()
      ? query.startDate
      : now;

  filter.startDate = { $gte: effectiveStartDate };

  if (query.endDate !== undefined) {
    filter.endDate = { $lte: query.endDate };
  }

  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    const amountFilter: Record<string, number> = {};
    if (query.minPrice !== undefined) {
      amountFilter.$gte = query.minPrice;
    }
    if (query.maxPrice !== undefined) {
      amountFilter.$lte = query.maxPrice;
    }
    filter.amount = amountFilter;
  }

  return filter;
}

/**
 * Connects to MongoDB and retrieves paginated, sorted events matching the provided filter.
 */
export async function fetchPaginatedEvents(options: {
  filter: Record<string, unknown>;
  page: number;
  limit: number;
  sortBy?: EventSortField;
  sortOrder?: SortDirection;
}): Promise<EventListResult> {
  const {
    filter,
    page,
    limit,
    sortBy = "startDate",
    sortOrder = "asc",
  } = options;

  await connectToDatabase();

  const skip = (page - 1) * limit;
  const sortDirection: SortOrder = sortOrder === "desc" ? -1 : 1;
  const sort: Record<string, SortOrder> = { [sortBy]: sortDirection };

  const [rawEvents, total] = await Promise.all([
    Event.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Event.countDocuments(filter),
  ]);

  return {
    events: (rawEvents as SerializableEvent[]).map(serializeEvent),
    pagination: buildPaginationMeta(page, limit, total),
  };
}
