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
  isObjectIdString,
  type EventSortField,
  type PaginationMeta,
  type SearchEventsQuery,
  type SortDirection,
} from "@/lib/events/validation";
import { Event } from "@/models/event";
import { EventCategory } from "@/models/event-category";

export interface EventListResult {
  events: SerializedEvent[];
  pagination: PaginationMeta;
}

/**
 * Builds the base filter restricting public queries to upcoming PUBLISHED and PUBLIC events.
 */
export function buildUpcomingPublishedFilter(
  now: Date = new Date(),
): Record<string, unknown> {
  return {
    status: "PUBLISHED",
    visibility: "PUBLIC",
    startDate: { $gte: now },
  };
}

/**
 * Resolves a category query string (ObjectId or name substring) into matching category ObjectIds.
 */
export async function resolveCategoryFilterIds(
  categoryFilter: string,
): Promise<unknown[] | null> {
  if (isObjectIdString(categoryFilter)) {
    return [categoryFilter];
  }

  const matchingCategories = await EventCategory.find({
    name: { $regex: escapeRegExp(categoryFilter), $options: "i" },
  })
    .select("_id")
    .lean();

  return matchingCategories.map((cat) => cat._id);
}

/**
 * Builds a parameterized MongoDB filter for searching upcoming PUBLISHED PUBLIC events.
 */
export function buildEventSearchFilter(
  query: Omit<SearchEventsQuery, "page" | "limit" | "sortBy" | "sortOrder">,
  now: Date = new Date(),
  resolvedCategoryIds?: unknown[] | null,
): Record<string, unknown> {
  const filter = buildUpcomingPublishedFilter(now);

  if (query.name !== undefined) {
    filter.title = { $regex: escapeRegExp(query.name), $options: "i" };
  }

  if (query.category !== undefined) {
    if (isObjectIdString(query.category)) {
      filter.categoryId = query.category;
    } else if (resolvedCategoryIds !== undefined && resolvedCategoryIds !== null) {
      filter.categoryId = { $in: resolvedCategoryIds };
    }
  }

  if (query.eventType !== undefined) {
    filter.eventType = query.eventType;
  }

  if (query.venue !== undefined) {
    const venueRegex = { $regex: escapeRegExp(query.venue), $options: "i" };
    filter.$or = [
      { venueName: venueRegex },
      { venueAddress: venueRegex },
      { city: venueRegex },
      { state: venueRegex },
      { country: venueRegex },
    ];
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
    Event.find(filter)
      .populate("categoryId", "name isActive")
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Event.countDocuments(filter),
  ]);

  return {
    events: (rawEvents as SerializableEvent[]).map(serializeEvent),
    pagination: buildPaginationMeta(page, limit, total),
  };
}
