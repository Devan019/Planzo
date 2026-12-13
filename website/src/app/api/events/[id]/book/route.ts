import mongoose, { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import { requireAuth, UnauthorizedError } from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { supportsMongoTransactions } from "@/lib/db/transactions";
import { generateTicketCode } from "@/lib/events/code";
import { DEFAULT_CURRENCY } from "@/lib/events/constants";
import { sendBookingConfirmationEmails } from "@/lib/email/resend";
import {
  extractMongooseValidationErrors,
  isDuplicateKeyError,
} from "@/lib/events/errors";
import {
  type SerializableBooking,
  type SerializableTicket,
  serializeBooking,
  serializeTicket,
} from "@/lib/events/serialize";
import { validateBookEventInput } from "@/lib/events/validation";
import { Booking } from "@/models/booking";
import { Event } from "@/models/event";
import { Ticket } from "@/models/ticket";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * Helper to build the exact response payload for an already-completed
 * idempotent booking (used both for fast-path replay and race-condition collisions).
 */
async function buildIdempotentReplayResponse(
  existingBooking: unknown,
  eventId: string,
): Promise<NextResponse> {
  const bookingDoc = existingBooking as { _id: mongoose.Types.ObjectId } & SerializableBooking;
  const [existingTickets, currentEvent] = await Promise.all([
    Ticket.find({ bookingId: bookingDoc._id }),
    Event.findById(eventId),
  ]);

  return NextResponse.json(
    {
      booking: serializeBooking(bookingDoc),
      tickets: (existingTickets as unknown as SerializableTicket[]).map(
        serializeTicket,
      ),
      ...(currentEvent
        ? {
          event: {
            id: currentEvent._id.toString(),
            availableSpots: currentEvent.availableSpots,
            totalSpots: currentEvent.totalSpots,
          },
        }
        : {}),
      idempotentReplay: true,
    },
    { status: 200 },
  );
}

/**
 * POST /api/events/:id/book
 * Authenticated endpoint to book event tickets atomically with idempotency support.
 * Uses MongoDB multi-document transactions on replica sets/mongos, and atomic
 * single-document seat reservation with compensating rollback on standalone mongod.
 */
export async function POST(
  request: Request,
  context: RouteContext,
): Promise<NextResponse> {
  let userId: string;
  try {
    const user = await requireAuth();
    userId = user.id;
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "Unable to verify authentication at this time." },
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

  const rawIdempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (rawIdempotencyKey && rawIdempotencyKey.length > 128) {
    return NextResponse.json(
      {
        error: "Validation failed.",
        errors: { "idempotency-key": "Idempotency key cannot exceed 128 characters." },
      },
      { status: 400 },
    );
  }
  const idempotencyKey = rawIdempotencyKey || undefined;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const validation = validateBookEventInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { tickets, attendees } = validation.data;

  let session: mongoose.ClientSession | null = null;
  let reservedSeatsWithoutTx = false;
  let createdBookingWithoutTxId: string | null = null;

  try {
    await connectToDatabase();

    // 1. Idempotency fast-path check: return existing booking if this key was already processed
    if (idempotencyKey) {
      const existingIdempotentBooking = await Booking.findOne({
        userId,
        idempotencyKey,
      });

      if (existingIdempotentBooking) {
        if (existingIdempotentBooking.eventId.toString() !== id) {
          return NextResponse.json(
            {
              error:
                "This Idempotency-Key was already used for a different event.",
            },
            { status: 422 },
          );
        }

        return buildIdempotentReplayResponse(existingIdempotentBooking, id);
      }
    }

    const existingEvent = await Event.findById(id);
    if (!existingEvent) {
      return NextResponse.json({ error: "Event not found." }, { status: 404 });
    }

    if (existingEvent.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Cannot book tickets for a cancelled event." },
        { status: 400 },
      );
    }

    if (existingEvent.status === "COMPLETED") {
      return NextResponse.json(
        { error: "Cannot book tickets for a completed event." },
        { status: 400 },
      );
    }

    if (existingEvent.status !== "PUBLISHED") {
      return NextResponse.json(
        { error: "Event is not open for booking." },
        { status: 400 },
      );
    }

    const nowMs = Date.now();
    const startMs = new Date(existingEvent.startDate).getTime();
    const endMs = new Date(existingEvent.endDate).getTime();
    if (startMs <= nowMs || endMs <= nowMs) {
      return NextResponse.json(
        {
          error:
            "Cannot book tickets for an event whose date and time have already passed.",
        },
        { status: 400 },
      );
    }

    if (existingEvent.availableSpots < tickets) {
      return NextResponse.json(
        {
          error: "Insufficient available spots for this event.",
          errors: {
            tickets: `Only ${existingEvent.availableSpots} spot(s) remaining.`,
          },
        },
        { status: 409 },
      );
    }

    const useTransaction = await supportsMongoTransactions();
    if (useTransaction) {
      session = await mongoose.startSession();
      session.startTransaction();
    }

    const updatedEvent = await Event.findOneAndUpdate(
      {
        _id: id,
        status: "PUBLISHED",
        availableSpots: { $gte: tickets },
      },
      { $inc: { availableSpots: -tickets } },
      session ? { new: true, session } : { new: true },
    );

    if (!updatedEvent) {
      if (session) {
        await session.abortTransaction();
      }
      return NextResponse.json(
        {
          error: "Insufficient available spots for this event.",
          errors: { tickets: "Requested tickets exceed available seats." },
        },
        { status: 409 },
      );
    }

    if (!session) {
      reservedSeatsWithoutTx = true;
    }

    const totalAmount =
      Math.round(Number(existingEvent.amount) * tickets * 100) / 100;

    const [createdBooking] = await Booking.create(
      [
        {
          userId,
          eventId: id,
          totalTickets: tickets,
          totalAmount,
          currency: DEFAULT_CURRENCY,
          status: "CONFIRMED",
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      ],
      session ? { session } : {},
    );

    if (!session) {
      createdBookingWithoutTxId = createdBooking._id.toString();
    }

    const uniqueCodes = new Set<string>();
    while (uniqueCodes.size < tickets) {
      uniqueCodes.add(generateTicketCode(existingEvent.startDate));
    }

    const ticketDocs = Array.from(uniqueCodes).map((ticketCode, index) => {
      const attendee = attendees[index];
      return {
        bookingId: createdBooking._id,
        eventId: id,
        userId,
        ticketCode,
        status: "CONFIRMED" as const,
        attendeeName: attendee.name,
        attendeeEmail: attendee.email,
        attendeeContactNo: attendee.contactNo,
      };
    });

    const createdTickets = await Ticket.insertMany(
      ticketDocs,
      session ? { session } : {},
    );

    if (session) {
      await session.commitTransaction();
    }

    const serializedBooking = serializeBooking(
      createdBooking as unknown as SerializableBooking,
    );
    const serializedTickets = (
      createdTickets as unknown as SerializableTicket[]
    ).map(serializeTicket);

    const venueParts = [
      existingEvent.venueName,
      existingEvent.venueAddress,
      existingEvent.city,
      existingEvent.state,
    ].filter(
      (part): part is string =>
        typeof part === "string" && part.trim().length > 0,
    );

    await sendBookingConfirmationEmails({
      bookingId: serializedBooking.id,
      eventName: updatedEvent.title ?? existingEvent.title,
      eventCode: existingEvent.eventCode,
      eventType: existingEvent.eventType,
      startDate: existingEvent.startDate,
      endDate: existingEvent.endDate,
      ...(venueParts.length > 0 ? { venueSummary: venueParts.join(", ") } : {}),
      ...(existingEvent.onlineMeetingUrl
        ? { onlineMeetingUrl: existingEvent.onlineMeetingUrl }
        : {}),
      totalAmount: serializedBooking.totalAmount,
      currency: serializedBooking.currency,
      idempotencyKey,
      tickets: serializedTickets.map((ticket) => ({
        ticketId: ticket.id,
        ticketCode: ticket.ticketCode,
        attendeeName: ticket.attendeeName ?? "Attendee",
        attendeeEmail: ticket.attendeeEmail ?? "",
        ...(ticket.attendeeContactNo
          ? { attendeeContactNo: ticket.attendeeContactNo }
          : {}),
      })),
    }).catch((emailError: unknown) => {
      console.error("[BookEvent] Confirmation email failed:", emailError);
    });

    return NextResponse.json(
      {
        booking: serializedBooking,
        tickets: serializedTickets,
        event: {
          id: updatedEvent._id.toString(),
          availableSpots: updatedEvent.availableSpots,
          totalSpots: updatedEvent.totalSpots,
        },
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (session) {
      await session.abortTransaction().catch(() => { });
    } else {
      if (createdBookingWithoutTxId) {
        await Booking.deleteOne({ _id: createdBookingWithoutTxId }).catch(
          () => { },
        );
      }
      if (reservedSeatsWithoutTx) {
        await Event.findOneAndUpdate(
          { _id: id },
          { $inc: { availableSpots: tickets } },
        ).catch(() => { });
      }
    }

    // 2. Concurrent idempotency race-condition handler:
    // If two identical requests arrived simultaneously, the second hits the
    // unique index on (userId, idempotencyKey), rolls back its seat decrement,
    // and returns the winning request's booking cleanly.
    if (isDuplicateKeyError(error)) {
      if (idempotencyKey) {
        const concurrentBooking = await Booking.findOne({
          userId,
          idempotencyKey,
        }).catch(() => null);

        if (concurrentBooking) {
          if (concurrentBooking.eventId.toString() !== id) {
            return NextResponse.json(
              {
                error:
                  "This Idempotency-Key was already used for a different event.",
              },
              { status: 422 },
            );
          }

          return buildIdempotentReplayResponse(concurrentBooking, id);
        }
      }

      return NextResponse.json(
        { error: "Unable to generate unique ticket codes. Please retry." },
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

    console.error("[BOOKING ERROR]", {
      message: error instanceof Error ? error.message : error,
      stack: error instanceof Error ? error.stack : undefined,
      name: error instanceof Error ? error.name : undefined,
      code: (error as any)?.code,
    });

    return NextResponse.json(
      { error: "Unable to complete booking at this time." },
      { status: 500 },
    );
  } finally {
    if (session) {
      await session.endSession().catch(() => { });
    }
  }
}