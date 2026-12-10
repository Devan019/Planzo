import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { fetchPaginatedEvents } from "@/lib/events/query";
import { validateOrganizeEventsQuery } from "@/lib/events/validation";

/**
 * GET /api/events/organize
 * Admin-only endpoint to retrieve paginated events belonging to the authenticated organizer/admin.
 */
export async function GET(request: Request): Promise<NextResponse> {
  let organizerId: string;
  try {
    const adminUser = await requireAdmin();
    organizerId = adminUser.id;
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }

    return NextResponse.json(
      { error: "Unable to verify authorization at this time." },
      { status: 500 },
    );
  }

  const { searchParams } = new URL(request.url);
  const validation = validateOrganizeEventsQuery(searchParams);

  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  try {
    const { page, limit, status } = validation.data;
    const filter: Record<string, unknown> = {
      organizerId,
      ...(status ? { status } : {}),
    };

    const result = await fetchPaginatedEvents({
      filter,
      page,
      limit,
      sortBy: "createdAt",
      sortOrder: "desc",
    });

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve organizer events at this time." },
      { status: 500 },
    );
  }
}
