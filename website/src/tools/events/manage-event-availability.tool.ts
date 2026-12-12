import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { Event } from "@/models/event";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  parseDateInput,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

const optionalAvailabilityDateSchema = (label: string) =>
  z
    .unknown()
    .optional()
    .transform((val, ctx): Date | undefined => {
      if (val === undefined) return undefined;
      return parseDateInput(val, label, ctx);
    })
    .meta({
      type: "string",
      format: "date-time",
      description: `Optional ${label} ISO 8601 date-time string.`,
    });

const manageAvailabilityShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event.",
  ),
  action: z
    .enum(["OPEN", "CLOSE"], {
      error: "Action must be OPEN or CLOSE.",
    })
    .meta({
      type: "string",
      enum: ["OPEN", "CLOSE"],
      description: "OPEN registration (PUBLISHED) or CLOSE registration (DRAFT).",
    }),
  registrationStartDate: optionalAvailabilityDateSchema(
    "registration start date",
  ),
  registrationEndDate: optionalAvailabilityDateSchema(
    "registration end date",
  ),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(manageAvailabilityShape));

export type ManageEventAvailabilityInput = z.infer<
  z.ZodObject<typeof manageAvailabilityShape>
>;

export const ManageEventAvailabilityInputSchema: z.ZodType<ManageEventAvailabilityInput> =
  z
    .looseObject(manageAvailabilityShape, {
      error: "Invalid manage_event_availability arguments.",
    })
    .superRefine((data, ctx) => {
      rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);

      if (
        data.registrationStartDate &&
        data.registrationEndDate &&
        data.registrationEndDate.getTime() <=
          data.registrationStartDate.getTime()
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["registrationEndDate"],
          message:
            "Registration end date must be after registration start date.",
        });
      }
    });

export interface ManageEventAvailabilityOutput {
  eventId: string;
  title: string;
  status: string;
  registrationOpen: boolean;
  totalSpots: number;
  availableSpots: number;
  registrationStartDate: string;
  registrationEndDate: string;
}

export const manageEventAvailabilityTool: AdminTool<
  ManageEventAvailabilityInput,
  ManageEventAvailabilityOutput
> = {
  name: "manage_event_availability",
  description:
    "Open or close event registration while enforcing valid registration dates, event status, and remaining spot capacity.",
  inputSchema: ManageEventAvailabilityInputSchema,
  async execute(
    input: ManageEventAvailabilityInput,
    context: AdminContext,
  ): Promise<ManageEventAvailabilityOutput> {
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

      if (existing.status === "CANCELLED" || existing.status === "COMPLETED") {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: `Cannot change registration availability for a ${existing.status.toLowerCase()} event.`,
        });
      }

      const startDate = new Date(existing.startDate);
      const endDate = new Date(existing.endDate);
      const regStart = new Date(
        input.registrationStartDate ?? existing.registrationStartDate,
      );
      const regEnd = new Date(
        input.registrationEndDate ?? existing.registrationEndDate,
      );

      if (regEnd.getTime() <= regStart.getTime()) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Validation failed.",
          fieldErrors: {
            registrationEndDate:
              "Registration end date must be after registration start date.",
          },
        });
      }

      if (regStart.getTime() >= startDate.getTime()) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Validation failed.",
          fieldErrors: {
            registrationStartDate:
              "Registration start date must be before event start date.",
          },
        });
      }

      if (
        regEnd.getTime() > startDate.getTime() ||
        regEnd.getTime() > endDate.getTime()
      ) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Validation failed.",
          fieldErrors: {
            registrationEndDate:
              "Registration end date must be on or before event start date.",
          },
        });
      }

      if (input.action === "OPEN") {
        if (existing.availableSpots <= 0) {
          throw new ToolExecutionError({
            code: "CONFLICT",
            message:
              "Cannot open registration because event capacity is exhausted (0 available spots).",
          });
        }
        if (endDate.getTime() <= Date.now()) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Cannot open registration for an event that has already ended.",
          });
        }
      }

      const targetStatus = input.action === "OPEN" ? "PUBLISHED" : "DRAFT";
      const updated = await Event.findByIdAndUpdate(
        input.eventId,
        {
          $set: {
            status: targetStatus,
            ...(input.registrationStartDate !== undefined
              ? { registrationStartDate: regStart }
              : {}),
            ...(input.registrationEndDate !== undefined
              ? { registrationEndDate: regEnd }
              : {}),
          },
        },
        { new: true, runValidators: true },
      );

      if (!updated) {
        throw new ToolExecutionError({
          code: "INVALID_ARGUMENTS",
          message: "Event not found.",
        });
      }

      return {
        eventId: updated._id?.toString() ?? input.eventId,
        title: updated.title,
        status: updated.status,
        registrationOpen: updated.status === "PUBLISHED",
        totalSpots: updated.totalSpots,
        availableSpots: updated.availableSpots,
        registrationStartDate: new Date(
          updated.registrationStartDate,
        ).toISOString(),
        registrationEndDate: new Date(
          updated.registrationEndDate,
        ).toISOString(),
      };
    } catch (error: unknown) {
      handleDatabaseToolError(
        error,
        "Unable to manage event registration availability right now.",
      );
    }
  },
};
