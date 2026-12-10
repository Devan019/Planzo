import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { validateCreateEventInput } from "@/lib/events/validation";
import { Event } from "@/models/event";

interface SerializableEvent {
  _id?: { toString(): string };
  id?: string;
  organizerId: { toString(): string } | string;
  title: string;
  description: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  eventCode: string;
  status: string;
  startDate: Date | string;
  endDate: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

function extractMongooseValidationErrors(
  error: unknown,
): Record<string, string> | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const name = "name" in error ? (error as { name?: unknown }).name : undefined;

  if (name === "CastError") {
    const path =
      "path" in error && typeof (error as { path?: unknown }).path === "string"
        ? (error as { path: string }).path
        : "field";
    return { [path]: `Invalid ${path} format.` };
  }

  if (name === "ValidationError" && "errors" in error) {
    const rawErrors = (error as { errors?: unknown }).errors;
    if (typeof rawErrors !== "object" || rawErrors === null) {
      return null;
    }

    const mapped: Record<string, string> = {};
    for (const [field, detail] of Object.entries(rawErrors)) {
      if (
        typeof detail === "object" &&
        detail !== null &&
        "message" in detail &&
        typeof (detail as { message?: unknown }).message === "string"
      ) {
        mapped[field] = (detail as { message: string }).message;
      } else {
        mapped[field] = `Invalid ${field}.`;
      }
    }

    return Object.keys(mapped).length > 0 ? mapped : null;
  }

  return null;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function serializeEvent(event: SerializableEvent) {
  const id = event._id ? event._id.toString() : (event.id ?? "");

  return {
    id,
    organizerId:
      typeof event.organizerId === "string"
        ? event.organizerId
        : event.organizerId.toString(),
    title: event.title,
    description: event.description,
    totalSpots: event.totalSpots,
    availableSpots: event.availableSpots,
    amount: event.amount,
    eventCode: event.eventCode,
    status: event.status,
    startDate: toIsoString(event.startDate),
    endDate: toIsoString(event.endDate),
    ...(event.createdAt ? { createdAt: toIsoString(event.createdAt) } : {}),
    ...(event.updatedAt ? { updatedAt: toIsoString(event.updatedAt) } : {}),
  };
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
