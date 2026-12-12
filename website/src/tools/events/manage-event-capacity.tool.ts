import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { Event } from "@/models/event";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

const manageCapacityShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event.",
  ),
  action: z
    .enum(["VIEW", "UPDATE"], {
      error: "Action must be VIEW or UPDATE.",
    })
    .default("VIEW")
    .meta({
      type: "string",
      enum: ["VIEW", "UPDATE"],
      description: "VIEW current spots or UPDATE totalSpots capacity.",
    }),
  totalSpots: z
    .number({ error: "Total spots must be a positive integer." })
    .int({ message: "Total spots must be a whole number." })
    .min(1, { message: "Total spots must be at least 1." })
    .optional()
    .meta({
      type: "integer",
      minimum: 1,
      description: "New total spot capacity (required when action is UPDATE).",
    }),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(manageCapacityShape));

export type ManageEventCapacityInput = z.infer<
  z.ZodObject<typeof manageCapacityShape>
>;

export const ManageEventCapacityInputSchema: z.ZodType<ManageEventCapacityInput> =
  z
    .looseObject(manageCapacityShape, {
      error: "Invalid manage_event_capacity arguments.",
    })
    .superRefine((data, ctx) => {
      rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);
      if (data.action === "UPDATE" && data.totalSpots === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["totalSpots"],
          message: "totalSpots is required when action is UPDATE.",
        });
      }
    });

export interface ManageEventCapacityOutput {
  eventId: string;
  title: string;
  status: string;
  totalSpots: number;
  bookedSpots: number;
  availableSpots: number;
}

export const manageEventCapacityTool: AdminTool<
  ManageEventCapacityInput,
  ManageEventCapacityOutput
> = {
  name: "manage_event_capacity",
  description:
    "View or update total spot capacity, booked spots, and available spots for an event without going below existing bookings.",
  inputSchema: ManageEventCapacityInputSchema,
  async execute(
    input: ManageEventCapacityInput,
    context: AdminContext,
  ): Promise<ManageEventCapacityOutput> {
    assertValidAdminContext(context);

    try {
      await connectToDatabase();

      const existing = await Event.findById(input.eventId);
      if (!existing) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Event not found.",
          fieldErrors: { eventId: "Event not found." },
        });
      }

      const bookedSpots = Math.max(
        0,
        existing.totalSpots - existing.availableSpots,
      );

      if (input.action === "VIEW") {
        return {
          eventId: existing._id?.toString() ?? input.eventId,
          title: existing.title,
          status: existing.status,
          totalSpots: existing.totalSpots,
          bookedSpots,
          availableSpots: existing.availableSpots,
        };
      }

      if (existing.status === "CANCELLED" || existing.status === "COMPLETED") {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: `Cannot update capacity for a ${existing.status.toLowerCase()} event.`,
        });
      }

      const nextTotalSpots = input.totalSpots!;
      if (nextTotalSpots < bookedSpots) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: `Total capacity (${nextTotalSpots}) cannot be less than already booked spots (${bookedSpots}).`,
          fieldErrors: {
            totalSpots:
              "Total spots cannot be less than already booked spots.",
          },
        });
      }

      const nextAvailableSpots = nextTotalSpots - bookedSpots;
      if (nextAvailableSpots < 0 || nextAvailableSpots > nextTotalSpots) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Calculated available spots are out of valid bounds.",
        });
      }

      const updated = await Event.findOneAndUpdate(
        {
          _id: input.eventId,
          totalSpots: existing.totalSpots,
          availableSpots: existing.availableSpots,
        },
        {
          $set: {
            totalSpots: nextTotalSpots,
            availableSpots: nextAvailableSpots,
          },
        },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new ToolExecutionError({
          code: "CONFLICT",
          message: "Event capacity changed concurrently; please retry.",
        });
      }

      return {
        eventId: updated._id?.toString() ?? input.eventId,
        title: updated.title,
        status: updated.status,
        totalSpots: updated.totalSpots,
        bookedSpots,
        availableSpots: updated.availableSpots,
      };
    } catch (error: unknown) {
      handleDatabaseToolError(
        error,
        "Unable to manage event capacity right now.",
      );
    }
  },
};
