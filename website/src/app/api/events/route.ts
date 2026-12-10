import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import {
  buildUpcomingPublishedFilter,
  fetchPaginatedEvents,
} from "@/lib/events/query";
import { serializeEvent } from "@/lib/events/serialize";
import {
  validateCreateEventInput,
  validateListEventsQuery,
} from "@/lib/events/validation";
import { Event } from "@/models/event";

/**
 * GET /api/events
 * Retrieves upcoming PUBLISHED events sorted by startDate ascending with pagination.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const { searchParams } = new URL(request.url);
  const validation = validateListEventsQuery(searchParams);

  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  try {
    const { page, limit } = validation.data;
    const result = await fetchPaginatedEvents({
      filter: buildUpcomingPublishedFilter(),
      page,
      limit,
      sortBy: "startDate",
      sortOrder: "asc",
    });

    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve events at this time." },
      { status: 500 },
    );
  }
}

/**
 * POST /api/events
 * Admin-only endpoint to validate and create a new event in DRAFT status.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    await requireAdmin();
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

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const validation = validateCreateEventInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const {
    organizerId,
    title,
    description,
    totalSpots,
    amount,
    eventCode,
    startDate,
    endDate,
  } = validation.data;

  try {
    await connectToDatabase();

    const existingEvent = await Event.findOne({ eventCode });
    if (existingEvent) {
      return NextResponse.json(
        { error: "An event with this eventCode already exists." },
        { status: 409 },
      );
    }

    const createdEvent = await Event.create({
      organizerId,
      title,
      description,
      totalSpots,
      availableSpots: totalSpots,
      amount,
      eventCode,
      status: "DRAFT",
      startDate,
      endDate,
    });

    return NextResponse.json(
      {
        event: serializeEvent(createdEvent),
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An event with this eventCode already exists." },
        { status: 409 },
      );
    }

    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to create event at this time." },
      { status: 500 },
    );
  }
}
