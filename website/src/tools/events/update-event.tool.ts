import { z } from "zod";
import { connectToDatabase } from "@/lib/db/mongoose";
import { cancelEventAndActiveBookings } from "@/lib/events/cancellation-service";
import {
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
} from "@/lib/events/constants";
import {
  type SerializableEvent,
  type SerializedEvent,
  serializeEvent,
} from "@/lib/events/serialize";
import {
  DATA_IMAGE_REGEX,
  isValidHttpUrl,
  MAX_AMOUNT_DECIMAL_10_2,
  MAX_BANNER_IMAGE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_GEO_LENGTH,
  MAX_POLICY_LENGTH,
  MAX_POSTAL_CODE_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
  MAX_VENUE_ADDRESS_LENGTH,
  MAX_VENUE_NAME_LENGTH,
} from "@/lib/events/validation";
import { Event } from "@/models/event";
import { EventCategory } from "@/models/event-category";
import {
  assertValidAdminContext,
  handleDatabaseToolError,
  parseDateInput,
  rejectUnexpectedAndProtectedKeys,
  requiredObjectIdSchema,
} from "@/tools/shared";
import { type AdminContext, type AdminTool, ToolExecutionError } from "@/tools/types";

function optionalUpdateTextSchema(
  label: string,
  maxLength: number,
  allowEmpty = false,
  description?: string,
) {
  const schema = z
    .string({ error: `${label} must be a string.` })
    .trim()
    .max(maxLength, {
      message: `${label} must not exceed ${maxLength} characters.`,
    })
    .refine((val) => allowEmpty || val.length > 0, {
      message: `${label} cannot be empty.`,
    })
    .nullish()
    .transform((val) => (val === null ? undefined : val))
    .optional();
  return description ? schema.meta({ description }) : schema;
}

const optionalDateUpdateSchema = (label: string) =>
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
      description: `Updated ${label} as ISO 8601 date-time string.`,
    });

const updateEventShape = {
  eventId: requiredObjectIdSchema(
    "Event ID",
    "24-character hexadecimal ID of the event to update.",
  ),
  categoryId: requiredObjectIdSchema(
    "Category ID",
    "Updated EventCategory 24-hex ObjectId.",
  ).optional(),
  title: optionalUpdateTextSchema("Title", MAX_TITLE_LENGTH),
  description: optionalUpdateTextSchema("Description", MAX_DESCRIPTION_LENGTH),
  eventType: z
    .enum(EVENT_TYPES, {
      error: `Event type must be one of: ${EVENT_TYPES.join(", ")}.`,
    })
    .optional()
    .meta({ type: "string", enum: [...EVENT_TYPES] }),
  status: z
    .enum(EVENT_STATUSES, {
      error: `Status must be one of: ${EVENT_STATUSES.join(", ")}.`,
    })
    .optional()
    .meta({ type: "string", enum: [...EVENT_STATUSES] }),
  visibility: z
    .enum(EVENT_VISIBILITIES, {
      error: `Visibility must be one of: ${EVENT_VISIBILITIES.join(", ")}.`,
    })
    .optional()
    .meta({ type: "string", enum: [...EVENT_VISIBILITIES] }),
  totalSpots: z
    .number({ error: "Total spots must be a valid number." })
    .int({ message: "Total spots must be a whole number." })
    .min(1, { message: "Total spots must be a whole number greater than 0." })
    .optional()
    .meta({ type: "integer", minimum: 1 }),
  amount: z
    .number({ error: "Amount must be a valid number." })
    .min(0, { message: "Amount cannot be negative." })
    .max(MAX_AMOUNT_DECIMAL_10_2)
    .optional()
    .meta({ type: "number", minimum: 0 }),
  startDate: optionalDateUpdateSchema("start date"),
  endDate: optionalDateUpdateSchema("end date"),
  registrationStartDate: optionalDateUpdateSchema("registration start date"),
  registrationEndDate: optionalDateUpdateSchema("registration end date"),
  venueName: optionalUpdateTextSchema("Venue name", MAX_VENUE_NAME_LENGTH, true),
  venueAddress: optionalUpdateTextSchema(
    "Venue address",
    MAX_VENUE_ADDRESS_LENGTH,
    true,
  ),
  city: optionalUpdateTextSchema("City", MAX_GEO_LENGTH, true),
  state: optionalUpdateTextSchema("State", MAX_GEO_LENGTH, true),
  country: optionalUpdateTextSchema("Country", MAX_GEO_LENGTH, true),
  postalCode: optionalUpdateTextSchema(
    "Postal code",
    MAX_POSTAL_CODE_LENGTH,
    true,
  ),
  onlineMeetingUrl: optionalUpdateTextSchema(
    "Online meeting URL",
    MAX_URL_LENGTH,
    true,
  ).refine((val) => val === undefined || val === "" || isValidHttpUrl(val), {
    message: "Online meeting URL must be a valid http or https URL.",
  }),
  bannerImage: optionalUpdateTextSchema(
    "Banner image",
    MAX_BANNER_IMAGE_LENGTH,
    true,
  ).refine(
    (val) =>
      val === undefined ||
      val === "" ||
      isValidHttpUrl(val) ||
      val.startsWith("/") ||
      DATA_IMAGE_REGEX.test(val),
    {
      message:
        "Banner image must be a valid http/https URL, relative path, or base64 image.",
    },
  ),
  termsAndConditions: optionalUpdateTextSchema(
    "Terms and conditions",
    MAX_POLICY_LENGTH,
    true,
  ),
  cancellationPolicy: optionalUpdateTextSchema(
    "Cancellation policy",
    MAX_POLICY_LENGTH,
    true,
  ),
} as const;

const ALLOWED_KEYS = new Set(Object.keys(updateEventShape));

export type UpdateEventToolInput = z.infer<
  z.ZodObject<typeof updateEventShape>
>;

export const UpdateEventToolInputSchema: z.ZodType<UpdateEventToolInput> = z
  .looseObject(updateEventShape, { error: "Invalid update_event arguments." })
  .superRefine((data, ctx) => {
    rejectUnexpectedAndProtectedKeys(data, ctx, ALLOWED_KEYS);

    const hasMutation = Object.entries(data).some(
      ([key, value]) =>
        key !== "eventId" && ALLOWED_KEYS.has(key) && value !== undefined,
    );
    if (!hasMutation) {
      ctx.addIssue({
        code: "custom",
        path: ["form"],
        message: "At least one updatable event field must be provided.",
      });
    }
  });

export const updateEventTool: AdminTool<UpdateEventToolInput, SerializedEvent> =
  {
    name: "update_event",
    description:
      "Apply validated partial updates to an existing Planzo event by eventId.",
    inputSchema: UpdateEventToolInputSchema,
    async execute(
      input: UpdateEventToolInput,
      context: AdminContext,
    ): Promise<SerializedEvent> {
      assertValidAdminContext(context);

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

        if (input.categoryId !== undefined) {
          const category = await EventCategory.findById(input.categoryId);
          if (!category) {
            throw new ToolExecutionError({
              code: "INVALID_ARGUMENTS",
              message: "Validation failed.",
              fieldErrors: {
                categoryId: "Selected event category does not exist.",
              },
            });
          }
          if (category.isActive === false) {
            throw new ToolExecutionError({
              code: "INVALID_ARGUMENTS",
              message: "Validation failed.",
              fieldErrors: {
                categoryId:
                  "Selected event category is inactive. Please choose an active category.",
              },
            });
          }
        }

        const effectiveStartDate = new Date(
          input.startDate ?? existingEvent.startDate,
        );
        const effectiveEndDate = new Date(
          input.endDate ?? existingEvent.endDate,
        );
        const effectiveRegStart = new Date(
          input.registrationStartDate ?? existingEvent.registrationStartDate,
        );
        const effectiveRegEnd = new Date(
          input.registrationEndDate ?? existingEvent.registrationEndDate,
        );

        if (effectiveEndDate.getTime() <= effectiveStartDate.getTime()) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Validation failed.",
            fieldErrors: { endDate: "End date must be after start date." },
          });
        }
        if (effectiveRegEnd.getTime() <= effectiveRegStart.getTime()) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Validation failed.",
            fieldErrors: {
              registrationEndDate:
                "Registration end date must be after registration start date.",
            },
          });
        }
        if (effectiveRegStart.getTime() >= effectiveStartDate.getTime()) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Validation failed.",
            fieldErrors: {
              registrationStartDate:
                "Registration start date must be before event start date.",
            },
          });
        }
        if (effectiveRegEnd.getTime() > effectiveStartDate.getTime()) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Validation failed.",
            fieldErrors: {
              registrationEndDate:
                "Registration end date must be on or before event start date.",
            },
          });
        }

        const effectiveEventType = input.eventType ?? existingEvent.eventType;
        if (
          effectiveEventType === "OFFLINE" ||
          effectiveEventType === "HYBRID"
        ) {
          const venuePairs: Array<[string, string | undefined, string]> = [
            [
              "venueName",
              input.venueName ?? existingEvent.venueName,
              "Venue name",
            ],
            [
              "venueAddress",
              input.venueAddress ?? existingEvent.venueAddress,
              "Venue address",
            ],
            ["city", input.city ?? existingEvent.city, "City"],
            ["state", input.state ?? existingEvent.state, "State"],
            ["country", input.country ?? existingEvent.country, "Country"],
            [
              "postalCode",
              input.postalCode ?? existingEvent.postalCode,
              "Postal code",
            ],
          ];
          for (const [field, val, label] of venuePairs) {
            if (typeof val !== "string" || val.trim().length === 0) {
              throw new ToolExecutionError({
                code: "INVALID_ARGUMENTS",
                message: "Validation failed.",
                fieldErrors: {
                  [field]: `${label} is required for ${effectiveEventType} events.`,
                },
              });
            }
          }
        }

        if (
          effectiveEventType === "ONLINE" ||
          effectiveEventType === "HYBRID"
        ) {
          const effectiveUrl =
            input.onlineMeetingUrl ?? existingEvent.onlineMeetingUrl;
          if (
            typeof effectiveUrl !== "string" ||
            effectiveUrl.trim().length === 0
          ) {
            throw new ToolExecutionError({
              code: "INVALID_ARGUMENTS",
              message: "Validation failed.",
              fieldErrors: {
                onlineMeetingUrl: `Online meeting URL is required for ${effectiveEventType} events.`,
              },
            });
          }
        }

        const updateSetFields: Record<string, unknown> = {};
        if (input.categoryId !== undefined)
          updateSetFields.categoryId = input.categoryId;
        if (input.title !== undefined) updateSetFields.title = input.title;
        if (input.description !== undefined)
          updateSetFields.description = input.description;
        if (input.eventType !== undefined)
          updateSetFields.eventType = input.eventType;
        if (input.visibility !== undefined)
          updateSetFields.visibility = input.visibility;
        if (input.amount !== undefined) updateSetFields.amount = input.amount;
        if (input.startDate !== undefined)
          updateSetFields.startDate = input.startDate;
        if (input.endDate !== undefined)
          updateSetFields.endDate = input.endDate;
        if (input.registrationStartDate !== undefined) {
          updateSetFields.registrationStartDate = input.registrationStartDate;
        }
        if (input.registrationEndDate !== undefined) {
          updateSetFields.registrationEndDate = input.registrationEndDate;
        }
        if (input.venueName !== undefined)
          updateSetFields.venueName = input.venueName;
        if (input.venueAddress !== undefined)
          updateSetFields.venueAddress = input.venueAddress;
        if (input.city !== undefined) updateSetFields.city = input.city;
        if (input.state !== undefined) updateSetFields.state = input.state;
        if (input.country !== undefined)
          updateSetFields.country = input.country;
        if (input.postalCode !== undefined)
          updateSetFields.postalCode = input.postalCode;
        if (input.onlineMeetingUrl !== undefined) {
          updateSetFields.onlineMeetingUrl = input.onlineMeetingUrl;
        }
        if (input.bannerImage !== undefined)
          updateSetFields.bannerImage = input.bannerImage;
        if (input.termsAndConditions !== undefined) {
          updateSetFields.termsAndConditions = input.termsAndConditions;
        }
        if (input.cancellationPolicy !== undefined) {
          updateSetFields.cancellationPolicy = input.cancellationPolicy;
        }

        if (input.totalSpots !== undefined) {
          const bookedSpots = Math.max(
            0,
            existingEvent.totalSpots - existingEvent.availableSpots,
          );
          if (input.totalSpots < bookedSpots) {
            throw new ToolExecutionError({
              code: "INVALID_ARGUMENTS",
              message: "Validation failed.",
              fieldErrors: {
                totalSpots:
                  "Total spots cannot be less than already booked spots.",
              },
            });
          }
          updateSetFields.totalSpots = input.totalSpots;
          updateSetFields.availableSpots = input.totalSpots - bookedSpots;
        }

        if (input.status === "CANCELLED") {
          const cancelResult = await cancelEventAndActiveBookings(
            input.eventId,
            { eventSetFields: updateSetFields },
          );
          if (!cancelResult) {
            throw new ToolExecutionError({
              code: "INVALID_ARGUMENTS",
              message: "Event not found.",
            });
          }
          return serializeEvent(
            cancelResult.event as unknown as SerializableEvent,
          );
        }

        if (input.status !== undefined) {
          updateSetFields.status = input.status;
        }

        const updatedEvent = await Event.findByIdAndUpdate(
          input.eventId,
          { $set: updateSetFields },
          { new: true, runValidators: true },
        );

        if (!updatedEvent) {
          throw new ToolExecutionError({
            code: "INVALID_ARGUMENTS",
            message: "Event not found.",
          });
        }

        return serializeEvent(updatedEvent as unknown as SerializableEvent);
      } catch (error: unknown) {
        handleDatabaseToolError(error, "Unable to update event right now.");
      }
    },
  };
