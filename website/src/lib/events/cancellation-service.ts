import mongoose from "mongoose";
import { connectToDatabase } from "@/lib/db/mongoose";
import { supportsMongoTransactions } from "@/lib/db/transactions";
import { Booking } from "@/models/booking";
import { Event } from "@/models/event";
import { Ticket } from "@/models/ticket";

const ACTIVE_BOOKING_AND_TICKET_STATUSES = ["PENDING", "CONFIRMED"] as const;

export interface CancelEventOptions {
  /** Additional validated field updates applied atomically with status="CANCELLED" (e.g., from PUT /api/events/:id). */
  eventSetFields?: Record<string, unknown>;
}

export interface CancelEventResult {
  event: Record<string, unknown>;
  alreadyCancelled: boolean;
  cancelledBookingsCount: number;
  cancelledTicketsCount: number;
  restoredSeatsCount: number;
}

interface ActiveBookingSnapshot {
  id: string;
  status: string;
  totalTickets: number;
}

interface ActiveTicketSnapshot {
  id: string;
  status: string;
}

function groupIdsByStatus(
  items: Array<{ id: string; status: string }>,
): Map<string, string[]> {
  const byStatus = new Map<string, string[]>();
  for (const item of items) {
    const existing = byStatus.get(item.status);
    if (existing) {
      existing.push(item.id);
    } else {
      byStatus.set(item.status, [item.id]);
    }
  }
  return byStatus;
}

/**
 * Atomically transitions an event to CANCELLED and cancels all associated active
 * (PENDING / CONFIRMED) bookings and tickets while preserving booking/ticket history
 * and preventing duplicate cancellations or seat restorations.
 *
 * Uses multi-document MongoDB transactions on replica sets/mongos and snapshot-based
 * compensating rollback on standalone mongod.
 */
export async function cancelEventAndActiveBookings(
  eventId: string,
  options: CancelEventOptions = {},
): Promise<CancelEventResult | null> {
  await connectToDatabase();

  const existingEvent = await Event.findById(eventId);
  if (!existingEvent) {
    return null;
  }

  if (existingEvent.status === "CANCELLED") {
    return {
      event: existingEvent as unknown as Record<string, unknown>,
      alreadyCancelled: true,
      cancelledBookingsCount: 0,
      cancelledTicketsCount: 0,
      restoredSeatsCount: 0,
    };
  }

  const prevEventSnapshot: Record<string, unknown> = {
    status: existingEvent.status,
    availableSpots: existingEvent.availableSpots,
  };
  if (options.eventSetFields) {
    const existingObj = existingEvent as unknown as Record<string, unknown>;
    for (const key of Object.keys(options.eventSetFields)) {
      if (existingObj[key] !== undefined) {
        prevEventSnapshot[key] = existingObj[key];
      }
    }
  }

  let session: mongoose.ClientSession | null = null;
  let eventUpdatedWithoutTx = false;
  let bookingSnapshots: ActiveBookingSnapshot[] = [];
  let ticketSnapshots: ActiveTicketSnapshot[] = [];
  let bookingsUpdatedWithoutTx = false;
  let ticketsUpdatedWithoutTx = false;

  try {
    const useTransaction = await supportsMongoTransactions();
    if (useTransaction) {
      session = await mongoose.startSession();
      session.startTransaction();
    }

    const rawActiveBookings = (await Booking.find({
      eventId,
      status: { $in: [...ACTIVE_BOOKING_AND_TICKET_STATUSES] },
    }).lean()) as Array<{
      _id: { toString(): string };
      status: string;
      totalTickets?: number;
    }>;

    bookingSnapshots = rawActiveBookings.map((booking) => ({
      id: booking._id.toString(),
      status: booking.status,
      totalTickets:
        typeof booking.totalTickets === "number" ? booking.totalTickets : 0,
    }));

    const rawActiveTickets = (await Ticket.find({
      eventId,
      status: { $in: [...ACTIVE_BOOKING_AND_TICKET_STATUSES] },
    }).lean()) as Array<{
      _id: { toString(): string };
      status: string;
    }>;

    ticketSnapshots = rawActiveTickets.map((ticket) => ({
      id: ticket._id.toString(),
      status: ticket.status,
    }));

    const hasExplicitAvailableSpots =
      options.eventSetFields?.availableSpots !== undefined;
    const baseTotalSpots =
      typeof options.eventSetFields?.totalSpots === "number"
        ? options.eventSetFields.totalSpots
        : existingEvent.totalSpots;
    const baseAvailableSpots =
      typeof options.eventSetFields?.availableSpots === "number"
        ? options.eventSetFields.availableSpots
        : existingEvent.availableSpots;

    const activeSeatsSum = bookingSnapshots.reduce(
      (sum, booking) => sum + Math.max(0, booking.totalTickets),
      0,
    );
    const maxRestorable = Math.max(0, baseTotalSpots - baseAvailableSpots);
    const restoredSeatsCount = hasExplicitAvailableSpots
      ? 0
      : Math.min(activeSeatsSum, maxRestorable);

    const updatedEvent = await Event.findOneAndUpdate(
      { _id: eventId, status: { $ne: "CANCELLED" } },
      {
        $set: {
          ...(options.eventSetFields ?? {}),
          status: "CANCELLED",
        },
        ...(restoredSeatsCount > 0
          ? { $inc: { availableSpots: restoredSeatsCount } }
          : {}),
      },
      session ? { new: true, session } : { new: true },
    );

    if (!updatedEvent) {
      if (session) {
        await session.abortTransaction();
      }
      const currentEvent = await Event.findById(eventId);
      if (!currentEvent) {
        return null;
      }
      return {
        event: currentEvent as unknown as Record<string, unknown>,
        alreadyCancelled: true,
        cancelledBookingsCount: 0,
        cancelledTicketsCount: 0,
        restoredSeatsCount: 0,
      };
    }

    if (!session) {
      eventUpdatedWithoutTx = true;
    }

    const activeBookingIds = bookingSnapshots.map((b) => b.id);
    const bookingUpdateResult =
      activeBookingIds.length > 0
        ? await Booking.updateMany(
            {
              _id: { $in: activeBookingIds },
              eventId,
              status: { $in: [...ACTIVE_BOOKING_AND_TICKET_STATUSES] },
            },
            { $set: { status: "CANCELLED" } },
            session ? { session } : {},
          )
        : { modifiedCount: 0 };

    if (!session && activeBookingIds.length > 0) {
      bookingsUpdatedWithoutTx = true;
    }

    const activeTicketIds = ticketSnapshots.map((t) => t.id);
    const ticketUpdateResult =
      activeTicketIds.length > 0
        ? await Ticket.updateMany(
            {
              _id: { $in: activeTicketIds },
              eventId,
              status: { $in: [...ACTIVE_BOOKING_AND_TICKET_STATUSES] },
            },
            { $set: { status: "CANCELLED" } },
            session ? { session } : {},
          )
        : { modifiedCount: 0 };

    if (!session && activeTicketIds.length > 0) {
      ticketsUpdatedWithoutTx = true;
    }

    if (session) {
      await session.commitTransaction();
    }

    const cancelledBookingsCount =
      typeof bookingUpdateResult.modifiedCount === "number"
        ? bookingUpdateResult.modifiedCount
        : activeBookingIds.length;
    const cancelledTicketsCount =
      typeof ticketUpdateResult.modifiedCount === "number"
        ? ticketUpdateResult.modifiedCount
        : activeTicketIds.length;

    return {
      event: updatedEvent as unknown as Record<string, unknown>,
      alreadyCancelled: false,
      cancelledBookingsCount,
      cancelledTicketsCount,
      restoredSeatsCount,
    };
  } catch (error: unknown) {
    if (session) {
      await session.abortTransaction().catch(() => {});
    } else {
      if (ticketsUpdatedWithoutTx && ticketSnapshots.length > 0) {
        for (const [prevStatus, ids] of groupIdsByStatus(ticketSnapshots)) {
          await Ticket.updateMany(
            { _id: { $in: ids } },
            { $set: { status: prevStatus } },
          ).catch(() => {});
        }
      }
      if (bookingsUpdatedWithoutTx && bookingSnapshots.length > 0) {
        for (const [prevStatus, ids] of groupIdsByStatus(bookingSnapshots)) {
          await Booking.updateMany(
            { _id: { $in: ids } },
            { $set: { status: prevStatus } },
          ).catch(() => {});
        }
      }
      if (eventUpdatedWithoutTx) {
        await Event.findOneAndUpdate(
          { _id: eventId },
          { $set: prevEventSnapshot },
        ).catch(() => {});
      }
    }

    throw error;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
}
