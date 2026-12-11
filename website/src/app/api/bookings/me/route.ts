import { NextResponse } from "next/server";
import { requireAuth, UnauthorizedError } from "@/lib/auth/session";
import { connectToDatabase } from "@/lib/db/mongoose";
import {
  type SerializableBooking,
  type SerializableTicket,
  serializeBooking,
  serializeBookingEventSummary,
  type SerializedBookingWithDetails,
  type SerializedTicket,
  serializeTicket,
} from "@/lib/events/serialize";
import { Booking } from "@/models/booking";
import "@/models/event";
import { Ticket } from "@/models/ticket";

const POPULATED_EVENT_FIELDS =
  "title eventCode eventType status startDate endDate venueName city onlineMeetingUrl amount currency bannerImage";

/**
 * GET /api/bookings/me
 * Retrieves all bookings belonging to the authenticated user (across all statuses)
 * along with associated event details and tickets using a single batched ticket lookup.
 */
export async function GET(): Promise<NextResponse> {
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

  try {
    await connectToDatabase();

    const rawBookings = (await Booking.find({ userId })
      .populate("eventId", POPULATED_EVENT_FIELDS)
      .sort({ createdAt: -1 })
      .lean()) as SerializableBooking[];

    if (rawBookings.length === 0) {
      return NextResponse.json({ bookings: [] }, { status: 200 });
    }

    const bookingIds = rawBookings
      .map((booking) =>
        booking._id ? booking._id.toString() : (booking.id ?? ""),
      )
      .filter((id) => id.length > 0);

    const rawTickets = (await Ticket.find({
      bookingId: { $in: bookingIds },
      userId,
    })
      .sort({ createdAt: 1 })
      .lean()) as SerializableTicket[];

    const ticketsByBookingId = new Map<string, SerializedTicket[]>();
    for (const rawTicket of rawTickets) {
      const serializedTicket = serializeTicket(rawTicket);
      const existingList = ticketsByBookingId.get(serializedTicket.bookingId);
      if (existingList) {
        existingList.push(serializedTicket);
      } else {
        ticketsByBookingId.set(serializedTicket.bookingId, [serializedTicket]);
      }
    }

    const bookings: SerializedBookingWithDetails[] = rawBookings.map(
      (rawBooking) => {
        const serialized = serializeBooking(rawBooking);
        return {
          ...serialized,
          event: serializeBookingEventSummary(rawBooking.eventId),
          tickets: ticketsByBookingId.get(serialized.id) ?? [],
        };
      },
    );

    return NextResponse.json({ bookings }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to retrieve bookings at this time." },
      { status: 500 },
    );
  }
}
