import mongoose, { isValidObjectId, Types } from "mongoose";
import { NextResponse } from "next/server";
import {
  ForbiddenError,
  getCurrentUser,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { cancelEventAndActiveBookings } from "@/lib/events/cancellation-service";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import {
  type SerializableEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import { validateUpdateEventInput } from "@/lib/events/validation";
import { Event } from "@/models/event";
import { EventCategory } from "@/models/event-category";

interface RouteContext {
  params: Promise<{ id: string }>;
}

async function authorizeAdminRequest(): Promise<NextResponse | null> {
  try {
    await requireAdmin();
    return null;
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
}

async function parseValidEventId(
  context: RouteContext,
): Promise<{ id: string } | { response: NextResponse }> {
  const { id: rawId } = await context.params;
  const id = typeof rawId === "string" ? rawId.trim() : "";

  if (!id || !isValidObjectId(id)) {
    return {
      response: NextResponse.json(
        {
          error: "Validation failed.",
          errors: { id: "Invalid event ID format." },
        },
        { status: 400 },
      ),
    };
  }

  return { id };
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

async function hasAssociatedBookingsOrRegistrations(
  eventId: string,
): Promise<boolean> {
  const objectId = isValidObjectId(eventId)
    ? new Types.ObjectId(eventId)
    : null;
  const matchFilter = objectId
    ? {
        $or: [
          { eventId },
          { eventId: objectId },
          { event: eventId },
          { event: objectId },
        ],
      }
    : { $or: [{ eventId }, { event: eventId }] };

  const modelNames = ["Booking", "Ticket", "Registration"];
  for (const modelName of modelNames) {
    const registeredModel = mongoose.models?.[modelName];
    if (registeredModel && typeof registeredModel.countDocuments === "function") {
      const count = await registeredModel.countDocuments(matchFilter);
      if (count > 0) {
        return true;
      }
    }
  }

  const db = mongoose.connection?.db;
  if (db) {
    const existingCols = await db
      .listCollections({
        name: { $in: ["bookings", "tickets", "registrations"] },
      })
      .toArray();
    for (const col of existingCols) {
      const existingRef = await db.collection(col.name).findOne(matchFilter);
      if (existingRef) {
        return true;
      }
    }
  }

  return false;
}

/**
 * GET /api/events/:id
 * Retrieves a single event by ID.
 * Non-published or PRIVATE events require Admin authorization.
 */
export async function GET(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const idResult = await parseValidEventId(context);
  if ("response" in idResult) {
    return idResult.response;
  }
  const { id } = idResult;

  try {
    await connectToDatabase();

    const eventQuery = Event.findById(id);
    const eventDoc =
      typeof eventQuery.populate === "function"
        ? await eventQuery.populate("categoryId", "name isActive").lean()
        : await eventQuery;

    if (!eventDoc) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    const rawEvent = eventDoc as SerializableEvent;
    const isPublicPublished =
      rawEvent.status === "PUBLISHED" && rawEvent.visibility === "PUBLIC";

    if (!isPublicPublished) {
      const user = await getCurrentUser();
      if (!user) {
        return NextResponse.json(
          { error: "Unauthorized: Authentication is required." },
          { status: 401 },
        );
      }
      if (user.role.trim().toLowerCase() !== "admin") {
        return NextResponse.json(
          { error: "Forbidden: Admin access is required." },
          { status: 403 },
        );
      }
    }

    return NextResponse.json(
      { event: serializeEvent(rawEvent) },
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
      { error: "Unable to retrieve event at this time." },
      { status: 500 },
    );
  }
}

/**
 * PUT /api/events/:id
 * Admin-only endpoint to validate and partially or fully update an existing event.
 */
export async function PUT(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const authErrorResponse = await authorizeAdminRequest();
  if (authErrorResponse) {
    return authErrorResponse;
  }

  const idResult = await parseValidEventId(context);
  if ("response" in idResult) {
    return idResult.response;
  }
  const { id } = idResult;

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

    let resolvedCategorySummary:
      | { id: string; name: string; isActive: boolean }
      | undefined;

    if (updates.categoryId !== undefined) {
      const currentCategoryId = existingEvent.categoryId?.toString?.() ?? "";
      const category = await EventCategory.findById(updates.categoryId);
      if (!category) {
        return NextResponse.json(
          {
            error: "Validation failed.",
            errors: { categoryId: "Selected event category does not exist." },
          },
          { status: 400 },
        );
      }
      if (
        updates.categoryId !== currentCategoryId &&
        category.isActive === false
      ) {
        return NextResponse.json(
          {
            error: "Validation failed.",
            errors: {
              categoryId:
                "Selected event category is inactive. Please choose an active category.",
            },
          },
          { status: 400 },
        );
      }
      resolvedCategorySummary = {
        id: category._id.toString(),
        name: category.name,
        isActive: Boolean(category.isActive),
      };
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

    const effectiveRegStartDate =
      updates.registrationStartDate ??
      new Date(existingEvent.registrationStartDate);
    const effectiveRegEndDate =
      updates.registrationEndDate ??
      new Date(existingEvent.registrationEndDate);
    if (effectiveRegEndDate.getTime() <= effectiveRegStartDate.getTime()) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          errors: {
            registrationEndDate:
              "Registration end date must be after registration start date.",
          },
        },
        { status: 400 },
      );
    }

    const effectiveEventType = updates.eventType ?? existingEvent.eventType;
    const effectiveVenueFields = {
      venueName:
        updates.venueName !== undefined
          ? updates.venueName
          : existingEvent.venueName,
      venueAddress:
        updates.venueAddress !== undefined
          ? updates.venueAddress
          : existingEvent.venueAddress,
      city: updates.city !== undefined ? updates.city : existingEvent.city,
      state: updates.state !== undefined ? updates.state : existingEvent.state,
      country:
        updates.country !== undefined ? updates.country : existingEvent.country,
      postalCode:
        updates.postalCode !== undefined
          ? updates.postalCode
          : existingEvent.postalCode,
    };

    if (effectiveEventType === "OFFLINE" || effectiveEventType === "HYBRID") {
      const venueErrors: Record<string, string> = {};
      const requiredVenueLabels: Array<[keyof typeof effectiveVenueFields, string]> =
        [
          ["venueName", "Venue name"],
          ["venueAddress", "Venue address"],
          ["city", "City"],
          ["state", "State"],
          ["country", "Country"],
          ["postalCode", "Postal code"],
        ];
      for (const [field, label] of requiredVenueLabels) {
        const val = effectiveVenueFields[field];
        if (typeof val !== "string" || val.trim().length === 0) {
          venueErrors[field] =
            `${label} is required for ${effectiveEventType} events.`;
        }
      }
      if (Object.keys(venueErrors).length > 0) {
        return NextResponse.json(
          { error: "Validation failed.", errors: venueErrors },
          { status: 400 },
        );
      }
    }

    const effectiveOnlineMeetingUrl =
      updates.onlineMeetingUrl !== undefined
        ? updates.onlineMeetingUrl
        : existingEvent.onlineMeetingUrl;

    if (
      effectiveEventType === "ONLINE" &&
      (typeof effectiveOnlineMeetingUrl !== "string" ||
        effectiveOnlineMeetingUrl.trim().length === 0)
    ) {
      return NextResponse.json(
        {
          error: "Validation failed.",
          errors: {
            onlineMeetingUrl:
              "Online meeting URL is required for ONLINE events.",
          },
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

    const updateSetFields: Record<string, unknown> = {};
    if (updates.categoryId !== undefined) {
      updateSetFields.categoryId = updates.categoryId;
    }
    if (updates.title !== undefined) {
      updateSetFields.title = updates.title;
    }
    if (updates.description !== undefined) {
      updateSetFields.description = updates.description;
    }
    if (updates.eventType !== undefined) {
      updateSetFields.eventType = updates.eventType;
    }
    if (updates.visibility !== undefined) {
      updateSetFields.visibility = updates.visibility;
    }
    if (spotsResult.totalSpots !== undefined) {
      updateSetFields.totalSpots = spotsResult.totalSpots;
    }
    if (spotsResult.availableSpots !== undefined) {
      updateSetFields.availableSpots = spotsResult.availableSpots;
    }
    if (updates.amount !== undefined) {
      updateSetFields.amount = updates.amount;
    }
    if (updates.currency !== undefined) {
      updateSetFields.currency = updates.currency;
    }
    if (updates.eventCode !== undefined) {
      updateSetFields.eventCode = updates.eventCode;
    }
    if (updates.status !== undefined) {
      updateSetFields.status = updates.status;
    }
    if (updates.startDate !== undefined) {
      updateSetFields.startDate = updates.startDate;
    }
    if (updates.endDate !== undefined) {
      updateSetFields.endDate = updates.endDate;
    }
    if (updates.registrationStartDate !== undefined) {
      updateSetFields.registrationStartDate = updates.registrationStartDate;
    }
    if (updates.registrationEndDate !== undefined) {
      updateSetFields.registrationEndDate = updates.registrationEndDate;
    }
    if (updates.venueName !== undefined) {
      updateSetFields.venueName = updates.venueName;
    }
    if (updates.venueAddress !== undefined) {
      updateSetFields.venueAddress = updates.venueAddress;
    }
    if (updates.city !== undefined) {
      updateSetFields.city = updates.city;
    }
    if (updates.state !== undefined) {
      updateSetFields.state = updates.state;
    }
    if (updates.country !== undefined) {
      updateSetFields.country = updates.country;
    }
    if (updates.postalCode !== undefined) {
      updateSetFields.postalCode = updates.postalCode;
    }
    if (updates.onlineMeetingUrl !== undefined) {
      updateSetFields.onlineMeetingUrl = updates.onlineMeetingUrl;
    }
    if (updates.bannerImage !== undefined) {
      updateSetFields.bannerImage = updates.bannerImage;
    }
    if (updates.termsAndConditions !== undefined) {
      updateSetFields.termsAndConditions = updates.termsAndConditions;
    }
    if (updates.cancellationPolicy !== undefined) {
      updateSetFields.cancellationPolicy = updates.cancellationPolicy;
    }

    if (
      updates.status === "CANCELLED" &&
      existingEvent.status !== "CANCELLED"
    ) {
      const cancelResult = await cancelEventAndActiveBookings(id, {
        eventSetFields: updateSetFields,
      });

      if (!cancelResult) {
        return NextResponse.json({ error: "Event not found." }, { status: 404 });
      }

      const serialized = serializeEvent(
        cancelResult.event as unknown as SerializableEvent,
      );
      if (resolvedCategorySummary) {
        serialized.category = resolvedCategorySummary;
      }

      return NextResponse.json(
        {
          event: serialized,
          cancellationSummary: {
            cancelledBookingsCount: cancelResult.cancelledBookingsCount,
            cancelledTicketsCount: cancelResult.cancelledTicketsCount,
          },
        },
        { status: 200 },
      );
    }

    Object.assign(existingEvent, updateSetFields);

    const savedEvent = await existingEvent.save();
    const serialized = serializeEvent(savedEvent);
    if (resolvedCategorySummary) {
      serialized.category = resolvedCategorySummary;
    }

    return NextResponse.json(
      {
        event: serialized,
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

/**
 * DELETE /api/events/:id
 * Admin-only endpoint to delete an existing event by ID.
 * Prevents deletion when associated booking or registration records exist.
 */
export async function DELETE(
  _request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  const authErrorResponse = await authorizeAdminRequest();
  if (authErrorResponse) {
    return authErrorResponse;
  }

  const idResult = await parseValidEventId(context);
  if ("response" in idResult) {
    return idResult.response;
  }
  const { id } = idResult;

  try {
    await connectToDatabase();

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    const hasBookings = await hasAssociatedBookingsOrRegistrations(id);
    if (hasBookings) {
      const cancelResult = await cancelEventAndActiveBookings(id);
      if (!cancelResult) {
        return NextResponse.json({ error: "Event not found." }, { status: 404 });
      }

      return NextResponse.json(
        {
          action: "CANCELLED",
          message: cancelResult.alreadyCancelled
            ? "Event is already cancelled and booking history has been preserved."
            : "Event has existing bookings; it has been cancelled and active tickets/bookings were cancelled while preserving booking history.",
          cancelledBookingsCount: cancelResult.cancelledBookingsCount,
          cancelledTicketsCount: cancelResult.cancelledTicketsCount,
          event: serializeEvent(
            cancelResult.event as unknown as SerializableEvent,
          ),
        },
        { status: 200 },
      );
    }

    const deletedEvent = await Event.findByIdAndDelete(id);
    if (!deletedEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    return NextResponse.json(
      {
        action: "DELETED",
        message: "Event deleted successfully.",
        cancelledBookingsCount: 0,
        cancelledTicketsCount: 0,
        event: serializeEvent(deletedEvent),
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
      { error: "Unable to delete event at this time." },
      { status: 500 },
    );
  }
}
