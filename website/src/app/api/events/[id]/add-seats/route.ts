import { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { extractMongooseValidationErrors } from "@/lib/events/errors";
import {
  type SerializableEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import { validateAddSeatsInput } from "@/lib/events/validation";
import { Event } from "@/models/event";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/events/:id/add-seats
 * Admin-only endpoint to atomically increase event capacity and available seats.
 */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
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

  const { id: rawId } = await context.params;
  const id = typeof rawId === "string" ? rawId.trim() : "";

  if (!id || !isValidObjectId(id)) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        errors: { id: "Invalid event ID format." },
      },
      { status: 400 },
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

  const validation = validateAddSeatsInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { seats } = validation.data;

  try {
    await connectToDatabase();

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    if (existingEvent.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Cannot add seats to a cancelled event." },
        { status: 400 },
      );
    }

    if (existingEvent.status === "COMPLETED") {
      return NextResponse.json(
        { error: "Cannot add seats to a completed event." },
        { status: 400 },
      );
    }

    const updateQuery = Event.findOneAndUpdate(
      { _id: id, status: { $nin: ["CANCELLED", "COMPLETED"] } },
      { $inc: { totalSpots: seats, availableSpots: seats } },
      { new: true },
    );

    const updatedEvent =
      updateQuery && typeof updateQuery.populate === "function"
        ? await updateQuery.populate("categoryId", "name isActive").lean()
        : await updateQuery;

    if (!updatedEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    return NextResponse.json(
      {
        message: "Seats added successfully.",
        event: serializeEvent(updatedEvent as SerializableEvent),
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to add seats at this time." },
      { status: 500 },
    );
  }
}
