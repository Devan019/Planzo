import { z } from "zod";
import {
  DEFAULT_CURRENCY,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
} from "@/lib/events/constants";
import {
  DATA_IMAGE_REGEX,
  type EventValidationResult,
  MAX_AMOUNT_DECIMAL_10_2,
  MAX_BANNER_IMAGE_LENGTH,
  MAX_DESCRIPTION_LENGTH,
  MAX_EVENT_CODE_LENGTH,
  MAX_GEO_LENGTH,
  MAX_POLICY_LENGTH,
  MAX_POSTAL_CODE_LENGTH,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
  MAX_VENUE_ADDRESS_LENGTH,
  MAX_VENUE_NAME_LENGTH,
  isObjectIdString,
  isValidHttpUrl,
} from "@/lib/events/validation";

export const BACKEND_CONTROLLED_EVENT_FIELDS = [
  "organizerId",
  "eventCode",
  "status",
  "visibility",
  "availableSpots",
  "currency",
  "createdAt",
  "updatedAt",
] as const;

const BACKEND_CONTROLLED_FIELD_SET = new Set<string>(
  BACKEND_CONTROLLED_EVENT_FIELDS,
);

function requiredTextSchema(label: string, maxLength: number) {
  return z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, { message: `${label} is required.` })
    .max(maxLength, {
      message: `${label} must not exceed ${maxLength} characters.`,
    });
}

function optionalTextSchema(label: string, maxLength: number) {
  return z
    .string({ error: `${label} must be a string.` })
    .trim()
    .max(maxLength, {
      message: `${label} must not exceed ${maxLength} characters.`,
    })
    .transform((val) => (val.length === 0 ? undefined : val))
    .optional();
}

function requiredDateSchema(label: string) {
  return z.unknown().transform((val, ctx): Date => {
    if (
      val === undefined ||
      val === null ||
      (typeof val === "string" && val.trim().length === 0)
    ) {
      ctx.addIssue({
        code: "custom",
        message: `${label} is required.`,
      });
      return z.NEVER;
    }

    if (val instanceof Date) {
      if (Number.isNaN(val.getTime())) {
        ctx.addIssue({
          code: "custom",
          message: `${label} must be a valid date.`,
        });
        return z.NEVER;
      }
      return new Date(val.getTime());
    }

    if (typeof val === "string") {
      const parsed = new Date(val.trim());
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({
          code: "custom",
          message: `${label} must be a valid date.`,
        });
        return z.NEVER;
      }
      return parsed;
    }

    ctx.addIssue({
      code: "custom",
      message: `${label} must be a valid date.`,
    });
    return z.NEVER;
  });
}

const categoryIdSchema = requiredTextSchema("Category ID", 64).refine(
  (val) => isObjectIdString(val),
  { message: "Category ID must be a valid identifier." },
);

const eventTypeSchema = z.unknown().transform((val, ctx) => {
  if (typeof val !== "string" || val.trim().length === 0) {
    ctx.addIssue({
      code: "custom",
      message: "Event type is required.",
    });
    return z.NEVER;
  }

  const normalized = val.trim().toUpperCase();
  if (!EVENT_TYPES.includes(normalized as (typeof EVENT_TYPES)[number])) {
    ctx.addIssue({
      code: "custom",
      message: `Event type must be one of: ${EVENT_TYPES.join(", ")}.`,
    });
    return z.NEVER;
  }

  return normalized as (typeof EVENT_TYPES)[number];
});

const totalSpotsSchema = z.unknown().transform((val, ctx): number => {
  if (val === undefined || val === null) {
    ctx.addIssue({
      code: "custom",
      message: "Total spots is required.",
    });
    return z.NEVER;
  }

  if (typeof val !== "number" || !Number.isFinite(val)) {
    ctx.addIssue({
      code: "custom",
      message: "Total spots must be a valid number.",
    });
    return z.NEVER;
  }

  if (!Number.isInteger(val) || val <= 0) {
    ctx.addIssue({
      code: "custom",
      message: "Total spots must be a whole number greater than 0.",
    });
    return z.NEVER;
  }

  return val;
});

const availableSpotsSchema = z.unknown().transform((val, ctx): number => {
  if (val === undefined || val === null) {
    ctx.addIssue({
      code: "custom",
      message: "Available spots is required.",
    });
    return z.NEVER;
  }

  if (typeof val !== "number" || !Number.isFinite(val)) {
    ctx.addIssue({
      code: "custom",
      message: "Available spots must be a valid number.",
    });
    return z.NEVER;
  }

  if (!Number.isInteger(val) || val < 0) {
    ctx.addIssue({
      code: "custom",
      message: "Available spots must be a non-negative whole number.",
    });
    return z.NEVER;
  }

  return val;
});

const amountSchema = z.unknown().transform((val, ctx): number => {
  if (val === undefined || val === null) {
    ctx.addIssue({
      code: "custom",
      message: "Amount is required.",
    });
    return z.NEVER;
  }

  if (typeof val !== "number" || !Number.isFinite(val)) {
    ctx.addIssue({
      code: "custom",
      message: "Amount must be a valid number.",
    });
    return z.NEVER;
  }

  if (val < 0) {
    ctx.addIssue({
      code: "custom",
      message: "Amount cannot be negative.",
    });
    return z.NEVER;
  }

  if (val > MAX_AMOUNT_DECIMAL_10_2) {
    ctx.addIssue({
      code: "custom",
      message: `Amount must not exceed ${MAX_AMOUNT_DECIMAL_10_2}.`,
    });
    return z.NEVER;
  }

  const rounded = Math.round(val * 100) / 100;
  if (Math.abs(val - rounded) > 1e-6) {
    ctx.addIssue({
      code: "custom",
      message: "Amount can have at most 2 decimal places.",
    });
    return z.NEVER;
  }

  return rounded;
});

const optionalHttpUrlSchema = optionalTextSchema(
  "Online meeting URL",
  MAX_URL_LENGTH,
).refine((val) => val === undefined || isValidHttpUrl(val), {
  message: "Online meeting URL must be a valid http or https URL.",
});

const optionalBannerImageSchema = optionalTextSchema(
  "Banner image",
  MAX_BANNER_IMAGE_LENGTH,
).refine(
  (val) =>
    val === undefined ||
    isValidHttpUrl(val) ||
    val.startsWith("/") ||
    DATA_IMAGE_REGEX.test(val),
  {
    message:
      "Banner image must be a valid http/https URL, relative path, or base64 image.",
  },
);

const eventCreateInputShape = {
  categoryId: categoryIdSchema,
  title: requiredTextSchema("Title", MAX_TITLE_LENGTH),
  description: requiredTextSchema("Description", MAX_DESCRIPTION_LENGTH),
  eventType: eventTypeSchema,
  totalSpots: totalSpotsSchema,
  amount: amountSchema,
  startDate: requiredDateSchema("Start date"),
  endDate: requiredDateSchema("End date"),
  registrationStartDate: requiredDateSchema("Registration start date"),
  registrationEndDate: requiredDateSchema("Registration end date"),
  venueName: optionalTextSchema("Venue name", MAX_VENUE_NAME_LENGTH),
  venueAddress: optionalTextSchema("Venue address", MAX_VENUE_ADDRESS_LENGTH),
  city: optionalTextSchema("City", MAX_GEO_LENGTH),
  state: optionalTextSchema("State", MAX_GEO_LENGTH),
  country: optionalTextSchema("Country", MAX_GEO_LENGTH),
  postalCode: optionalTextSchema("Postal code", MAX_POSTAL_CODE_LENGTH),
  onlineMeetingUrl: optionalHttpUrlSchema,
  bannerImage: optionalBannerImageSchema,
  termsAndConditions: optionalTextSchema(
    "Terms and conditions",
    MAX_POLICY_LENGTH,
  ),
  cancellationPolicy: optionalTextSchema(
    "Cancellation policy",
    MAX_POLICY_LENGTH,
  ),
} as const;

const ALLOWED_INPUT_KEYS = new Set(Object.keys(eventCreateInputShape));

const PHYSICAL_VENUE_FIELDS: Array<
  [
    keyof Pick<
      EventCreateInput,
      "venueName" | "venueAddress" | "city" | "state" | "country" | "postalCode"
    >,
    string,
  ]
> = [
  ["venueName", "Venue name"],
  ["venueAddress", "Venue address"],
  ["city", "City"],
  ["state", "State"],
  ["country", "Country"],
  ["postalCode", "Postal code"],
];

export type EventCreateInput = z.infer<
  z.ZodObject<typeof eventCreateInputShape>
>;

function applyEventCrossFieldRules(
  data: EventCreateInput,
  ctx: z.RefinementCtx,
): void {
  if (data.endDate.getTime() <= data.startDate.getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["endDate"],
      message: "End date must be after start date.",
    });
  }

  if (
    data.registrationEndDate.getTime() <= data.registrationStartDate.getTime()
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["registrationEndDate"],
      message: "Registration end date must be after registration start date.",
    });
  }

  if (data.registrationStartDate.getTime() >= data.startDate.getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["registrationStartDate"],
      message: "Registration start date must be before event start date.",
    });
  }

  if (data.registrationEndDate.getTime() > data.endDate.getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["registrationEndDate"],
      message: "Registration end date must be on or before event end date.",
    });
  }

  if (data.registrationEndDate.getTime() > data.startDate.getTime()) {
    ctx.addIssue({
      code: "custom",
      path: ["registrationEndDate"],
      message: "Registration end date must be on or before event start date.",
    });
  }

  if (data.eventType === "OFFLINE" || data.eventType === "HYBRID") {
    for (const [field, label] of PHYSICAL_VENUE_FIELDS) {
      if (!data[field]) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: `${label} is required for ${data.eventType} events.`,
        });
      }
    }
  }

  if (data.eventType === "ONLINE" || data.eventType === "HYBRID") {
    if (!data.onlineMeetingUrl) {
      ctx.addIssue({
        code: "custom",
        path: ["onlineMeetingUrl"],
        message: `Online meeting URL is required for ${data.eventType} events.`,
      });
    }
  }
}

function stripUndefinedOptionals(data: EventCreateInput): EventCreateInput {
  return {
    categoryId: data.categoryId,
    title: data.title,
    description: data.description,
    eventType: data.eventType,
    totalSpots: data.totalSpots,
    amount: data.amount,
    startDate: data.startDate,
    endDate: data.endDate,
    registrationStartDate: data.registrationStartDate,
    registrationEndDate: data.registrationEndDate,
    ...(data.venueName !== undefined ? { venueName: data.venueName } : {}),
    ...(data.venueAddress !== undefined
      ? { venueAddress: data.venueAddress }
      : {}),
    ...(data.city !== undefined ? { city: data.city } : {}),
    ...(data.state !== undefined ? { state: data.state } : {}),
    ...(data.country !== undefined ? { country: data.country } : {}),
    ...(data.postalCode !== undefined ? { postalCode: data.postalCode } : {}),
    ...(data.onlineMeetingUrl !== undefined
      ? { onlineMeetingUrl: data.onlineMeetingUrl }
      : {}),
    ...(data.bannerImage !== undefined
      ? { bannerImage: data.bannerImage }
      : {}),
    ...(data.termsAndConditions !== undefined
      ? { termsAndConditions: data.termsAndConditions }
      : {}),
    ...(data.cancellationPolicy !== undefined
      ? { cancellationPolicy: data.cancellationPolicy }
      : {}),
  };
}

/**
 * Schema defining what an admin or AI tool is allowed to provide when creating an event.
 * Explicitly rejects backend-controlled fields and unexpected properties without silently discarding them.
 */
export const EventCreateInputSchema: z.ZodType<EventCreateInput> = z
  .looseObject(eventCreateInputShape, {
    error: "Invalid event payload.",
  })
  .superRefine((data, ctx) => {
    for (const key of Object.keys(data)) {
      if (ALLOWED_INPUT_KEYS.has(key)) continue;
      if ((data as Record<string, unknown>)[key] === undefined) continue;

      if (BACKEND_CONTROLLED_FIELD_SET.has(key)) {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `${key} is managed by the backend and cannot be provided by clients.`,
        });
      } else {
        ctx.addIssue({
          code: "custom",
          path: [key],
          message: `Unexpected field '${key}' is not allowed.`,
        });
      }
    }

    applyEventCrossFieldRules(data, ctx);
  })
  .transform((data) => stripUndefinedOptionals(data));

/**
 * Schema defining trusted, complete backend event creation data after deriving server-controlled fields.
 */
export const EventCreateSchema = z
  .strictObject(
    {
      ...eventCreateInputShape,
      organizerId: requiredTextSchema("Organizer ID", 128),
      eventCode: requiredTextSchema("Event code", MAX_EVENT_CODE_LENGTH).transform(
        (val) => val.toUpperCase(),
      ),
      status: z.literal("DRAFT", {
        error: "New events must be created in DRAFT status.",
      }).default("DRAFT"),
      visibility: z.enum(EVENT_VISIBILITIES, {
        error: `Visibility must be one of: ${EVENT_VISIBILITIES.join(", ")}.`,
      }).default("PUBLIC"),
      availableSpots: availableSpotsSchema,
      currency: z.literal(DEFAULT_CURRENCY, {
        error: `Currency must be ${DEFAULT_CURRENCY}.`,
      }).default(DEFAULT_CURRENCY),
    },
    { error: "Invalid trusted event creation payload." },
  )
  .superRefine((data, ctx) => {
    applyEventCrossFieldRules(data, ctx);

    if (data.availableSpots > data.totalSpots) {
      ctx.addIssue({
        code: "custom",
        path: ["availableSpots"],
        message: "Available spots cannot exceed total spots.",
      });
    } else if (data.availableSpots !== data.totalSpots) {
      ctx.addIssue({
        code: "custom",
        path: ["availableSpots"],
        message: "Available spots must equal total spots on creation.",
      });
    }
  });

export type EventCreate = z.infer<typeof EventCreateSchema>;

export function formatEventZodErrors(error: z.ZodError): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? String(issue.path[0]) : "form";
    if (!errors[key]) {
      errors[key] = issue.message;
    }
  }
  return errors;
}

export function validateEventCreateInput(
  input: unknown,
): EventValidationResult<EventCreateInput> {
  const parsed = EventCreateInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      errors: formatEventZodErrors(parsed.error),
    };
  }
  return {
    success: true,
    data: parsed.data,
  };
}

export function validateEventCreateTrusted(
  input: unknown,
): EventValidationResult<EventCreate> {
  const parsed = EventCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      errors: formatEventZodErrors(parsed.error),
    };
  }
  return {
    success: true,
    data: parsed.data,
  };
}
