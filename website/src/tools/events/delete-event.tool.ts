import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { cancelEventAndActiveBookings } from "@/lib/events/cancellation-service";
import {
  type SerializableEvent,
  type SerializedEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import { Booking } from "@/models/booking";
import { Event } from "@/models/event";
import { Ticket } from "@/models/ticket";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

const deleteEventShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event to delete or cancel.",
  ),
  confirmed: z
    .boolean({
      error: "Explicit confirmation (confirmed: true) is required.",
    })
    .refine((val) => val === true, {
      message:
        "Explicit confirmation (confirmed: true) is required to delete or cancel an event.",
    })
    .meta({
      type: "boolean",
      description:
        "Must be explicitly true to acknowledge irreversible event deletion or booking cancellation.",
    }),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(deleteEventShape));

export type DeleteEventToolInput = z.infer<
  z.ZodObject<typeof deleteEventShape>
>;

export const DeleteEventToolInputSchema: z.ZodType<DeleteEventToolInput> = z
  .looseObject(deleteEventShape, { error: "Invalid delete_event arguments." })
  .superRefine((data, ctx) => {
    rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);
  })
  .transform((data) => ({
    eventId: data.eventId,
    confirmed: data.confirmed,
  }));

export interface DeleteEventToolOutput {
  action: "DELETED" | "CANCELLED";
  message: string;
  cancelledBookingsCount: number;
  cancelledTicketsCount: number;
  event: SerializedEvent;
}

export const deleteEventTool: AdminTool<
  DeleteEventToolInput,
  DeleteEventToolOutput
> = {
  name: "delete_event",
  description:
    "Safely delete an event with no bookings, or cancel an event and its active bookings while preserving booking history. Requires explicit confirmation.",
  inputSchema: DeleteEventToolInputSchema,
  async execute(
    input: DeleteEventToolInput,
    context: AdminContext,
  ): Promise<DeleteEventToolOutput> {
    assertValidAdminContext(context);

    if (input.confirmed !== true) {
      throw new ToolExecutionError({
        code: "INVALID_ARGUMENTS",
        message: "Explicit confirmation is required before deleting an event.",
        fieldErrors: { confirmed: "Explicit confirmation is required." },
      });
    }

    try {
      await connectToDatabase();

      const existingEvent = await Event.findById(input.eventId);
      if (!existingEvent) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Event not found.",
          fieldErrors: { eventId: "Event not found." },
        });
      }

      const [hasBooking, hasTicket] = await Promise.all([
        Booking.exists({ eventId: input.eventId }),
        Ticket.exists({ eventId: input.eventId }),
      ]);

      if (hasBooking || hasTicket) {
        const cancelResult = await cancelEventAndActiveBookings(input.eventId);
        if (!cancelResult) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Event not found.",
          });
        }

        if (cancelResult.alreadyCancelled) {
          throw new ToolExecutionError({
            code: "CONFLICT",
            message:
              "Event is already cancelled and booking history has been preserved.",
          });
        }

        return {
          action: "CANCELLED",
          message:
            "Event had existing bookings; it has been cancelled safely while preserving booking history.",
          cancelledBookingsCount: cancelResult.cancelledBookingsCount,
          cancelledTicketsCount: cancelResult.cancelledTicketsCount,
          event: serializeEvent(
            cancelResult.event as unknown as SerializableEvent,
          ),
        };
      }

      const deletedEvent = await Event.findByIdAndDelete(input.eventId);
      if (!deletedEvent) {
        throw new ToolExecutionError({
          code: "CONFLICT",
          message: "Event has already been deleted.",
        });
      }

      return {
        action: "DELETED",
        message: "Event deleted successfully.",
        cancelledBookingsCount: 0,
        cancelledTicketsCount: 0,
        event: serializeEvent(deletedEvent as unknown as SerializableEvent),
      };
    } catch (error: unknown) {
      handleDatabaseToolError(error, "Unable to delete event right now.");
    }
  },
};
