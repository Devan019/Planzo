import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { Booking } from "@/models/booking";
import { Event } from "@/models/event";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

const getBookingStatsShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event.",
  ),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(getBookingStatsShape));

export type GetBookingStatisticsInput = z.infer<
  z.ZodObject<typeof getBookingStatsShape>
>;

export const GetBookingStatisticsInputSchema: z.ZodType<GetBookingStatisticsInput> =
  z
    .looseObject(getBookingStatsShape, {
      error: "Invalid get_booking_statistics arguments.",
    })
    .superRefine((data, ctx) => {
      rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);
    })
    .transform((data) => ({ eventId: data.eventId }));

export interface BookingStatisticsOutput {
  eventId: string;
  title: string;
  status: string;
  totalSpots: number;
  bookedSpots: number;
  availableSpots: number;
  totalBookings: number;
  confirmedBookings: number;
  cancelledBookings: number;
  pendingBookings: number;
  expiredBookings: number;
  confirmedTickets: number;
  confirmedRevenue: number;
}

export const getBookingStatisticsTool: AdminTool<
  GetBookingStatisticsInput,
  BookingStatisticsOutput
> = {
  name: "get_booking_statistics",
  description:
    "Retrieve booking counts (total, confirmed, cancelled, pending), confirmed ticket/revenue totals, and spot availability for an event.",
  inputSchema: GetBookingStatisticsInputSchema,
  async execute(
    input: GetBookingStatisticsInput,
    context: AdminContext,
  ): Promise<BookingStatisticsOutput> {
    assertValidAdminContext(context);

    try {
      await connectToDatabase();

      const event = await Event.findById(input.eventId);
      if (!event) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Event not found.",
          fieldErrors: { eventId: "Event not found." },
        });
      }

      const bookingQuery = Booking.find({ eventId: input.eventId });
      const bookings = (
        typeof (bookingQuery as { lean?: () => Promise<unknown[]> }).lean ===
        "function"
          ? await (bookingQuery as { lean: () => Promise<unknown[]> }).lean()
          : await bookingQuery
      ) as Array<{
        status?: string;
        totalTickets?: number;
        totalAmount?: number;
      }>;

      let confirmedBookings = 0;
      let cancelledBookings = 0;
      let pendingBookings = 0;
      let expiredBookings = 0;
      let confirmedTickets = 0;
      let confirmedRevenue = 0;

      for (const booking of bookings) {
        const tickets =
          typeof booking.totalTickets === "number" ? booking.totalTickets : 0;
        const amount =
          typeof booking.totalAmount === "number" ? booking.totalAmount : 0;

        switch (booking.status) {
          case "CONFIRMED":
            confirmedBookings += 1;
            confirmedTickets += tickets;
            confirmedRevenue += amount;
            break;
          case "CANCELLED":
            cancelledBookings += 1;
            break;
          case "PENDING":
            pendingBookings += 1;
            break;
          case "EXPIRED":
            expiredBookings += 1;
            break;
          default:
            break;
        }
      }

      const bookedSpots = Math.max(0, event.totalSpots - event.availableSpots);

      return {
        eventId: event._id?.toString() ?? input.eventId,
        title: event.title,
        status: event.status,
        totalSpots: event.totalSpots,
        bookedSpots,
        availableSpots: event.availableSpots,
        totalBookings: bookings.length,
        confirmedBookings,
        cancelledBookings,
        pendingBookings,
        expiredBookings,
        confirmedTickets,
        confirmedRevenue: Math.round(confirmedRevenue * 100) / 100,
      };
    } catch (error: unknown) {
      handleDatabaseToolError(
        error,
        "Unable to retrieve booking statistics right now.",
      );
    }
  },
};
