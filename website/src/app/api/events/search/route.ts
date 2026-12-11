import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/mongoose";
import {
  buildEventSearchFilter,
  fetchPaginatedEvents,
  resolveCategoryFilterIds,
} from "@/lib/events/query";
import {
  isObjectIdString,
  validateSearchEventsQuery,
} from "@/lib/events/validation";

/**
 * GET /api/events/search
 * Searches upcoming PUBLISHED PUBLIC events using validated query filters, sorting, and pagination.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const validation = validateSearchEventsQuery(searchParams);

  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { page, limit, sortBy, sortOrder, ...filters } = validation.data;

  try {
    await connectToDatabase();

    let resolvedCategoryIds: unknown[] | null | undefined;
    if (filters.category !== undefined && !isObjectIdString(filters.category)) {
      resolvedCategoryIds = await resolveCategoryFilterIds(filters.category);
    }

    const result = await fetchPaginatedEvents({
      filter: buildEventSearchFilter(filters, new Date(), resolvedCategoryIds),
      page,
      limit,
      sortBy,
      sortOrder,
    });

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to search events at this time." },
      { status: 500 },
    );
  }
}
