import { isValidObjectId } from "mongoose";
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
import { serializeEvent } from "@/lib/events/serialize";
import { validateUpdateEventInput } from "@/lib/events/validation";
import { Event } from "@/models/event";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function resolveUpdatedSpots(
  existingTotalSpots: number,
  existingAvailableSpots: number,
  nextTotalSpots?: number,
  nextAvailableSpots?: number,
):
  | { success: true; totalSpots?: number; availableSpots?: number }
  | { success: false; errors: Record<string, string> } {
  if (nextTotalSpots !== undefined && nextAvailableSpots !== undefined) {
    if (nextAvailableSpots > nextTotalSpots) {
      return {
        success: false,
        errors: {
          availableSpots: "Available spots cannot exceed total spots.",
        },
      };
    }
    return {
      success: true,
      totalSpots: nextTotalSpots,
      availableSpots: nextAvailableSpots,
    };
  }

  if (nextTotalSpots !== undefined) {
    const delta = nextTotalSpots - existingTotalSpots;
    const computedAvailableSpots = existingAvailableSpots + delta;
    if (computedAvailableSpots < 0) {
      return {
        success: false,
        errors: {
          totalSpots: "Total spots cannot be less than already booked spots.",
        },
      };
    }
    return {
      success: true,
      totalSpots: nextTotalSpots,
      availableSpots: computedAvailableSpots,
    };
  }

  if (nextAvailableSpots !== undefined) {
    if (nextAvailableSpots > existingTotalSpots) {
      return {
        success: false,
        errors: {
          availableSpots: "Available spots cannot exceed total spots.",
        },
      };
    }
    return {
      success: true,
      availableSpots: nextAvailableSpots,
    };
  }

  return { success: true };
}

/**
 * PUT /api/events/:id
 * Admin-only endpoint to validate and partially or fully update an existing event.
 */
export async function PUT(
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

  const validation = validateUpdateEventInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const updates = validation.data;

  try {
    await connectToDatabase();

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    const effectiveStartDate =
      updates.startDate ?? new Date(existingEvent.startDate);
    const effectiveEndDate = updates.endDate ?? new Date(existingEvent.endDate);
    if (effectiveEndDate.getTime() <= effectiveStartDate.getTime()) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          errors: { endDate: "End date must be after start date." },
        },
        { status: 400 },
      );
    }

    const spotsResult = resolveUpdatedSpots(
      existingEvent.totalSpots,
      existingEvent.availableSpots,
      updates.totalSpots,
      updates.availableSpots,
    );
    if (!spotsResult.success) {
      return NextResponse.json(
        { error: "Validation failed.", errors: spotsResult.errors },
        { status: 400 },
      );
    }

    if (updates.eventCode !== undefined) {
      const duplicateEvent = await Event.findOne({
        eventCode: updates.eventCode,
        _id: { $ne: id },
      });
      if (duplicateEvent) {
        return NextResponse.json(
          { error: "An event with this eventCode already exists." },
          { status: 409 },
        );
      }
    }

    if (updates.title !== undefined) {
      existingEvent.title = updates.title;
    }
    if (updates.description !== undefined) {
      existingEvent.description = updates.description;
    }
    if (spotsResult.totalSpots !== undefined) {
      existingEvent.totalSpots = spotsResult.totalSpots;
    }
    if (spotsResult.availableSpots !== undefined) {
      existingEvent.availableSpots = spotsResult.availableSpots;
    }
    if (updates.amount !== undefined) {
      existingEvent.amount = updates.amount;
    }
    if (updates.eventCode !== undefined) {
      existingEvent.eventCode = updates.eventCode;
    }
    if (updates.status !== undefined) {
      existingEvent.status = updates.status;
    }
    if (updates.startDate !== undefined) {
      existingEvent.startDate = updates.startDate;
    }
    if (updates.endDate !== undefined) {
      existingEvent.endDate = updates.endDate;
    }

    const savedEvent = await existingEvent.save();

    return NextResponse.json(
      {
        event: serializeEvent(savedEvent),
      },
      { status: 200 },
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
      { error: "Unable to update event at this time." },
      { status: 500 },
    );
  }
}
