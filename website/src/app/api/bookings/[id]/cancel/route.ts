import mongoose, { isValidObjectId } from "mongoose";
import { NextResponse } from "next/server";
import { requireAuth, UnauthorizedError } from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import { supportsMongoTransactions } from "@/lib/db/transactions";
import { extractMongooseValidationErrors } from "@/lib/events/errors";
import {
  type SerializableBooking,
  serializeBooking,
} from "@/lib/events/serialize";
import { Booking } from "@/models/booking";
import { Event } from "@/models/event";
import { Ticket } from "@/models/ticket";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/bookings/:id/cancel
 * Authenticated owner-only endpoint to atomically cancel a booking,
 * mark associated tickets as CANCELLED, and restore event available seats.
 * Uses MongoDB transactions on replica sets/mongos and atomic status transition
 * with compensating rollback on standalone mongod.
 */
export async function POST(
  _request: Request,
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
        errors: { id: "Invalid booking ID format." },
      },
      { status: 400 },
    );
  }

  let session: mongoose.ClientSession | null = null;
  let previousBookingStatusWithoutTx: string | null = null;
  let updatedTicketsWithoutTx = false;

  try {
    await connectToDatabase();

    const existingBooking = await Booking.findById(id);
    if (!existingBooking) {
      return NextResponse.json(
        { error: "Booking not found." },
        { status: 404 },
      );
    }

    if (existingBooking.userId.toString() !== userId) {
      return NextResponse.json(
        { error: "Forbidden: You can only cancel your own bookings." },
        { status: 403 },
      );
    }

    if (existingBooking.status === "CANCELLED") {
      return NextResponse.json(
        { error: "Booking is already cancelled." },
        { status: 409 },
      );
    }

    if (existingBooking.status === "EXPIRED") {
      return NextResponse.json(
        { error: "Expired bookings cannot be cancelled." },
        { status: 400 },
      );
    }

    const eventId = existingBooking.eventId.toString();
    const existingEvent = await Event.findById(eventId);
    if (!existingEvent) {
      return NextResponse.json(
        { error: "Associated event not found." },
        { status: 404 },
      );
    }

    if (existingEvent.status === "CANCELLED") {
      return NextResponse.json(
        {
          error:
            "Cannot cancel booking because the event has already been cancelled.",
        },
        { status: 409 },
      );
    }

    if (existingEvent.status === "COMPLETED") {
      return NextResponse.json(
        {
          error:
            "Cannot cancel booking because the event has already completed.",
        },
        { status: 400 },
      );
    }

    if (new Date(existingEvent.startDate).getTime() <= Date.now()) {
      return NextResponse.json(
        {
          error:
            "Cannot cancel booking because the event has already started.",
        },
        { status: 400 },
      );
    }

    const useTransaction = await supportsMongoTransactions();
    if (useTransaction) {
      session = await mongoose.startSession();
      session.startTransaction();
    }

    const updatedBooking = await Booking.findOneAndUpdate(
      {
        _id: id,
        userId,
        status: { $in: ["PENDING", "CONFIRMED"] },
      },
      { $set: { status: "CANCELLED" } },
      session ? { new: true, session } : { new: true },
    );

    if (!updatedBooking) {
      if (session) {
        await session.abortTransaction();
      }
      return NextResponse.json(
        { error: "Booking can no longer be cancelled." },
        { status: 409 },
      );
    }

    if (!session) {
      previousBookingStatusWithoutTx = existingBooking.status;
    }

    await Ticket.updateMany(
      { bookingId: id },
      { $set: { status: "CANCELLED" } },
      session ? { session } : {},
    );

    if (!session) {
      updatedTicketsWithoutTx = true;
    }

    const updatedEvent = await Event.findOneAndUpdate(
      { _id: updatedBooking.eventId.toString() },
      { $inc: { availableSpots: updatedBooking.totalTickets } },
      session ? { new: true, session } : { new: true },
    );

    if (!updatedEvent) {
      if (session) {
        await session.abortTransaction();
      } else {
        if (updatedTicketsWithoutTx && previousBookingStatusWithoutTx) {
          await Ticket.updateMany(
            { bookingId: id },
            { $set: { status: previousBookingStatusWithoutTx } },
          ).catch(() => {});
        }
        if (previousBookingStatusWithoutTx) {
          await Booking.findOneAndUpdate(
            { _id: id },
            { $set: { status: previousBookingStatusWithoutTx } },
          ).catch(() => {});
        }
      }
      return NextResponse.json(
        { error: "Associated event not found." },
        { status: 404 },
      );
    }

    if (session) {
      await session.commitTransaction();
    }

    return NextResponse.json(
      {
        message: "Booking cancelled successfully.",
        restoredSeats: updatedBooking.totalTickets,
        booking: serializeBooking(
          updatedBooking as unknown as SerializableBooking,
        ),
        event: {
          id: updatedEvent._id.toString(),
          availableSpots: updatedEvent.availableSpots,
          totalSpots: updatedEvent.totalSpots,
        },
      },
      { status: 200 },
    );
  } catch (error: unknown) {
    if (session) {
      await session.abortTransaction().catch(() => {});
    } else {
      if (updatedTicketsWithoutTx && previousBookingStatusWithoutTx) {
        await Ticket.updateMany(
          { bookingId: id },
          { $set: { status: previousBookingStatusWithoutTx } },
        ).catch(() => {});
      }
      if (previousBookingStatusWithoutTx) {
        await Booking.findOneAndUpdate(
          { _id: id },
          { $set: { status: previousBookingStatusWithoutTx } },
        ).catch(() => {});
      }
    }

    const validationErrors = extractMongooseValidationErrors(error);
    if (validationErrors) {
      return NextResponse.json(
        { error: "Validation failed.", errors: validationErrors },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { error: "Unable to cancel booking at this time." },
      { status: 500 },
    );
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
