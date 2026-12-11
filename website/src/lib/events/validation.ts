import {
  DEFAULT_CURRENCY,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_VISIBILITIES,
  type EventStatus,
  type EventType,
  type EventVisibility,
} from "@/lib/events/constants";

export interface CreateEventInput {
  categoryId: string;
  title: string;
  description: string;
  eventCode: string;
  eventType: EventType;
  visibility: EventVisibility;
  totalSpots: number;
  amount: number;
  currency: string;
  startDate: Date;
  endDate: Date;
  registrationStartDate: Date;
  registrationEndDate: Date;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
}

export interface UpdateEventInput {
  categoryId?: string;
  title?: string;
  description?: string;
  eventCode?: string;
  eventType?: EventType;
  status?: EventStatus;
  visibility?: EventVisibility;
  totalSpots?: number;
  availableSpots?: number;
  amount?: number;
  currency?: string;
  startDate?: Date;
  endDate?: Date;
  registrationStartDate?: Date;
  registrationEndDate?: Date;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
}

export interface BookAttendeeInput {
  name: string;
  email: string;
  contactNo: string;
}

export interface BookEventInput {
  tickets: number;
  attendees: BookAttendeeInput[];
}

export interface AddSeatsInput {
  seats: number;
}

export type EventValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: Record<string, string> };

export const MAX_TITLE_LENGTH = 255;
export const MAX_DESCRIPTION_LENGTH = 5000;
export const MAX_EVENT_CODE_LENGTH = 50;
export const MAX_VENUE_NAME_LENGTH = 255;
export const MAX_VENUE_ADDRESS_LENGTH = 2000;
export const MAX_GEO_LENGTH = 100;
export const MAX_POSTAL_CODE_LENGTH = 20;
export const MAX_URL_LENGTH = 2000;
export const MAX_BANNER_IMAGE_LENGTH = 3_000_000;
export const MAX_POLICY_LENGTH = 10_000;
const MAX_ATTENDEE_NAME_LENGTH = 120;
const MAX_ATTENDEE_EMAIL_LENGTH = 255;
const MAX_ATTENDEE_CONTACT_LENGTH = 20;
export const MAX_AMOUNT_DECIMAL_10_2 = 99_999_999.99;

export const OBJECT_ID_REGEX = /^[a-fA-F0-9]{24}$/;
const ATTENDEE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const ATTENDEE_CONTACT_CHAR_REGEX = /^\+?[\d\s\-()]+$/;
export const DATA_IMAGE_REGEX =
  /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;

export const DEFAULT_EVENT_PAGE = 1;
export const DEFAULT_EVENT_LIMIT = 10;
export const MAX_EVENT_LIMIT = 100;

export const EVENT_SORT_FIELDS = [
  "startDate",
  "endDate",
  "amount",
  "title",
  "createdAt",
] as const;

export type EventSortField = (typeof EVENT_SORT_FIELDS)[number];
export type SortDirection = "asc" | "desc";

export interface ListEventsQuery {
  page: number;
  limit: number;
}

export interface OrganizeEventsQuery extends ListEventsQuery {
  status?: EventStatus;
}

export interface SearchEventsQuery extends ListEventsQuery {
  name?: string;
  category?: string;
  eventType?: EventType;
  venue?: string;
  startDate?: Date;
  endDate?: Date;
  minPrice?: number;
  maxPrice?: number;
  sortBy: EventSortField;
  sortOrder: SortDirection;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export function isObjectIdString(value: string): boolean {
  return OBJECT_ID_REGEX.test(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateRequiredText(
  value: unknown,
  fieldLabel: string,
  maxLength?: number,
): { value?: string; error?: string } {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { error: `${fieldLabel} is required.` };
  }

  const trimmed = value.trim();
  if (maxLength !== undefined && trimmed.length > maxLength) {
    return {
      error: `${fieldLabel} must not exceed ${maxLength} characters.`,
    };
  }

  return { value: trimmed };
}

function validateOptionalText(
  value: unknown,
  fieldLabel: string,
  maxLength?: number,
): { value?: string; error?: string } {
  if (value === undefined || value === null) {
    return { value: "" };
  }

  if (typeof value !== "string") {
    return { error: `${fieldLabel} must be a string.` };
  }

  const trimmed = value.trim();
  if (maxLength !== undefined && trimmed.length > maxLength) {
    return {
      error: `${fieldLabel} must not exceed ${maxLength} characters.`,
    };
  }

  return { value: trimmed };
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function validateOptionalHttpUrl(
  value: unknown,
  fieldLabel: string,
): { value?: string; error?: string } {
  const textResult = validateOptionalText(value, fieldLabel, MAX_URL_LENGTH);
  if (textResult.error) {
    return { error: textResult.error };
  }

  const trimmed = textResult.value ?? "";
  if (!trimmed) {
    return { value: "" };
  }

  if (!isValidHttpUrl(trimmed)) {
    return {
      error: `${fieldLabel} must be a valid http or https URL.`,
    };
  }

  return { value: trimmed };
}

function validateOptionalBannerImage(value: unknown): {
  value?: string;
  error?: string;
} {
  const textResult = validateOptionalText(
    value,
    "Banner image",
    MAX_BANNER_IMAGE_LENGTH,
  );
  if (textResult.error) {
    return { error: textResult.error };
  }

  const trimmed = textResult.value ?? "";
  if (!trimmed) {
    return { value: "" };
  }

  if (
    isValidHttpUrl(trimmed) ||
    trimmed.startsWith("/") ||
    DATA_IMAGE_REGEX.test(trimmed)
  ) {
    return { value: trimmed };
  }

  return {
    error:
      "Banner image must be a valid http/https URL, relative path, or base64 image.",
  };
}

function parseRequiredDate(
  value: unknown,
  fieldLabel: string,
): { date?: Date; error?: string } {
  if (
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim().length === 0)
  ) {
    return { error: `${fieldLabel} is required.` };
  }

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return { error: `${fieldLabel} must be a valid date.` };
    }
    return { date: new Date(value.getTime()) };
  }

  if (typeof value === "string") {
    const parsed = new Date(value.trim());
    if (Number.isNaN(parsed.getTime())) {
      return { error: `${fieldLabel} must be a valid date.` };
    }
    return { date: parsed };
  }

  return { error: `${fieldLabel} must be a valid date.` };
}

function validateTotalSpotsField(value: unknown): {
  value?: number;
  error?: string;
} {
  if (value === undefined || value === null) {
    return { error: "Total spots is required." };
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { error: "Total spots must be a valid number." };
  }
  if (!Number.isInteger(value) || value <= 0) {
    return { error: "Total spots must be a whole number greater than 0." };
  }
  return { value };
}

function validateAvailableSpotsField(value: unknown): {
  value?: number;
  error?: string;
} {
  if (value === undefined || value === null) {
    return { error: "Available spots is required." };
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { error: "Available spots must be a valid number." };
  }
  if (!Number.isInteger(value) || value < 0) {
    return {
      error: "Available spots must be a whole number of 0 or greater.",
    };
  }
  return { value };
}

function validateAmountField(value: unknown): {
  value?: number;
  error?: string;
} {
  if (value === undefined || value === null) {
    return { error: "Amount is required." };
  }
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return { error: "Amount must be a valid number." };
  }
  if (value < 0) {
    return { error: "Amount must be 0 or greater." };
  }
  if (value > MAX_AMOUNT_DECIMAL_10_2) {
    return { error: "Amount exceeds maximum allowed value." };
  }
  if (Math.abs(value * 100 - Math.round(value * 100)) > 1e-6) {
    return { error: "Amount must have at most 2 decimal places." };
  }
  return { value: Math.round(value * 100) / 100 };
}

function validateCurrencyField(
  value: unknown,
  required = false,
): { value?: string; error?: string } {
  if (value === undefined) {
    return required
      ? { error: "Currency is required." }
      : { value: DEFAULT_CURRENCY };
  }
  if (typeof value !== "string" || value.trim().length === 0) {
    return { error: "Only INR (Indian Rupees) currency is supported." };
  }
  const normalized = value.trim().toUpperCase();
  if (normalized !== DEFAULT_CURRENCY) {
    return { error: "Only INR (Indian Rupees) currency is supported." };
  }
  return { value: DEFAULT_CURRENCY };
}

function validateEnumField<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fieldLabel: string,
  required: boolean,
  defaultValue?: T,
): { value?: T; error?: string } {
  if (value === undefined) {
    if (required) {
      return { error: `${fieldLabel} is required.` };
    }
    return { value: defaultValue };
  }

  if (typeof value !== "string" || value.trim().length === 0) {
    return {
      error: `${fieldLabel} must be one of: ${allowed.join(", ")}.`,
    };
  }

  const normalized = value.trim().toUpperCase();
  if ((allowed as readonly string[]).includes(normalized)) {
    return { value: normalized as T };
  }

  return {
    error: `${fieldLabel} must be one of: ${allowed.join(", ")}.`,
  };
}

/**
 * Validates and normalizes event creation input while stripping unexpected or immutable fields.
 */
export function validateCreateEventInput(
  input: unknown,
): EventValidationResult<CreateEventInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid event payload." },
    };
  }

  const errors: Record<string, string> = {};

  const categoryResult = validateRequiredText(input.categoryId, "Category");
  if (categoryResult.error) {
    errors.categoryId = categoryResult.error;
  } else if (
    categoryResult.value &&
    !isObjectIdString(categoryResult.value)
  ) {
    errors.categoryId = "Category ID must be a valid identifier.";
  }

  const titleResult = validateRequiredText(
    input.title,
    "Title",
    MAX_TITLE_LENGTH,
  );
  if (titleResult.error) {
    errors.title = titleResult.error;
  }

  const descriptionResult = validateRequiredText(
    input.description,
    "Description",
    MAX_DESCRIPTION_LENGTH,
  );
  if (descriptionResult.error) {
    errors.description = descriptionResult.error;
  }

  const eventCodeResult = validateRequiredText(
    input.eventCode,
    "Event code",
    MAX_EVENT_CODE_LENGTH,
  );
  if (eventCodeResult.error) {
    errors.eventCode = eventCodeResult.error;
  }

  const eventTypeResult = validateEnumField(
    input.eventType,
    EVENT_TYPES,
    "Event type",
    true,
  );
  if (eventTypeResult.error) {
    errors.eventType = eventTypeResult.error;
  }

  const visibilityResult = validateEnumField(
    input.visibility,
    EVENT_VISIBILITIES,
    "Visibility",
    false,
    "PUBLIC",
  );
  if (visibilityResult.error) {
    errors.visibility = visibilityResult.error;
  }

  const totalSpotsResult = validateTotalSpotsField(input.totalSpots);
  if (totalSpotsResult.error) {
    errors.totalSpots = totalSpotsResult.error;
  }

  const amountResult = validateAmountField(input.amount);
  if (amountResult.error) {
    errors.amount = amountResult.error;
  }

  const currencyResult = validateCurrencyField(input.currency);
  if (currencyResult.error) {
    errors.currency = currencyResult.error;
  }

  const startDateResult = parseRequiredDate(input.startDate, "Start date");
  if (startDateResult.error) {
    errors.startDate = startDateResult.error;
  }

  const endDateResult = parseRequiredDate(input.endDate, "End date");
  if (endDateResult.error) {
    errors.endDate = endDateResult.error;
  }

  if (
    startDateResult.date &&
    endDateResult.date &&
    endDateResult.date.getTime() <= startDateResult.date.getTime()
  ) {
    errors.endDate = "End date must be after start date.";
  }

  const regStartResult = parseRequiredDate(
    input.registrationStartDate,
    "Registration start date",
  );
  if (regStartResult.error) {
    errors.registrationStartDate = regStartResult.error;
  }

  const regEndResult = parseRequiredDate(
    input.registrationEndDate,
    "Registration end date",
  );
  if (regEndResult.error) {
    errors.registrationEndDate = regEndResult.error;
  }

  if (
    regStartResult.date &&
    regEndResult.date &&
    regEndResult.date.getTime() <= regStartResult.date.getTime()
  ) {
    errors.registrationEndDate =
      "Registration end date must be after registration start date.";
  }

  if (
    regStartResult.date &&
    startDateResult.date &&
    regStartResult.date.getTime() >= startDateResult.date.getTime()
  ) {
    errors.registrationStartDate =
      "Registration start date must be before event start date.";
  }

  if (
    regEndResult.date &&
    endDateResult.date &&
    regEndResult.date.getTime() > endDateResult.date.getTime()
  ) {
    errors.registrationEndDate =
      "Registration end date must be on or before event end date.";
  }

  if (
    regEndResult.date &&
    startDateResult.date &&
    regEndResult.date.getTime() > startDateResult.date.getTime()
  ) {
    errors.registrationEndDate =
      "Registration end date must be on or before event start date.";
  }

  const eventType = eventTypeResult.value;
  const requiresVenue = eventType === "OFFLINE" || eventType === "HYBRID";
  const requiresOnlineUrl = eventType === "ONLINE" || eventType === "HYBRID";

  const venueNameRes = requiresVenue
    ? validateRequiredText(input.venueName, "Venue name", MAX_VENUE_NAME_LENGTH)
    : validateOptionalText(
        input.venueName,
        "Venue name",
        MAX_VENUE_NAME_LENGTH,
      );
  if (venueNameRes.error) errors.venueName = venueNameRes.error;

  const venueAddressRes = requiresVenue
    ? validateRequiredText(
        input.venueAddress,
        "Venue address",
        MAX_VENUE_ADDRESS_LENGTH,
      )
    : validateOptionalText(
        input.venueAddress,
        "Venue address",
        MAX_VENUE_ADDRESS_LENGTH,
      );
  if (venueAddressRes.error) errors.venueAddress = venueAddressRes.error;

  const cityRes = requiresVenue
    ? validateRequiredText(input.city, "City", MAX_GEO_LENGTH)
    : validateOptionalText(input.city, "City", MAX_GEO_LENGTH);
  if (cityRes.error) errors.city = cityRes.error;

  const stateRes = requiresVenue
    ? validateRequiredText(input.state, "State", MAX_GEO_LENGTH)
    : validateOptionalText(input.state, "State", MAX_GEO_LENGTH);
  if (stateRes.error) errors.state = stateRes.error;

  const countryRes = requiresVenue
    ? validateRequiredText(input.country, "Country", MAX_GEO_LENGTH)
    : validateOptionalText(input.country, "Country", MAX_GEO_LENGTH);
  if (countryRes.error) errors.country = countryRes.error;

  const postalCodeRes = requiresVenue
    ? validateRequiredText(
        input.postalCode,
        "Postal code",
        MAX_POSTAL_CODE_LENGTH,
      )
    : validateOptionalText(
        input.postalCode,
        "Postal code",
        MAX_POSTAL_CODE_LENGTH,
      );
  if (postalCodeRes.error) errors.postalCode = postalCodeRes.error;

  const onlineMeetingUrlRes = validateOptionalHttpUrl(
    input.onlineMeetingUrl,
    "Online meeting URL",
  );
  if (onlineMeetingUrlRes.error) {
    errors.onlineMeetingUrl = onlineMeetingUrlRes.error;
  } else if (requiresOnlineUrl && !onlineMeetingUrlRes.value) {
    errors.onlineMeetingUrl = `Online meeting URL is required for ${eventType} events.`;
  }

  const bannerImageRes = validateOptionalBannerImage(input.bannerImage);
  if (bannerImageRes.error) {
    errors.bannerImage = bannerImageRes.error;
  }

  const termsRes = validateOptionalText(
    input.termsAndConditions,
    "Terms and conditions",
    MAX_POLICY_LENGTH,
  );
  if (termsRes.error) {
    errors.termsAndConditions = termsRes.error;
  }

  const cancellationRes = validateOptionalText(
    input.cancellationPolicy,
    "Cancellation policy",
    MAX_POLICY_LENGTH,
  );
  if (cancellationRes.error) {
    errors.cancellationPolicy = cancellationRes.error;
  }

  if (
    Object.keys(errors).length > 0 ||
    !categoryResult.value ||
    !titleResult.value ||
    !descriptionResult.value ||
    !eventCodeResult.value ||
    !eventTypeResult.value ||
    !visibilityResult.value ||
    totalSpotsResult.value === undefined ||
    amountResult.value === undefined ||
    !currencyResult.value ||
    !startDateResult.date ||
    !endDateResult.date ||
    !regStartResult.date ||
    !regEndResult.date
  ) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      categoryId: categoryResult.value,
      title: titleResult.value,
      description: descriptionResult.value,
      eventCode: eventCodeResult.value.toUpperCase(),
      eventType: eventTypeResult.value,
      visibility: visibilityResult.value,
      totalSpots: totalSpotsResult.value,
      amount: amountResult.value,
      currency: currencyResult.value,
      startDate: startDateResult.date,
      endDate: endDateResult.date,
      registrationStartDate: regStartResult.date,
      registrationEndDate: regEndResult.date,
      ...(venueNameRes.value ? { venueName: venueNameRes.value } : {}),
      ...(venueAddressRes.value ? { venueAddress: venueAddressRes.value } : {}),
      ...(cityRes.value ? { city: cityRes.value } : {}),
      ...(stateRes.value ? { state: stateRes.value } : {}),
      ...(countryRes.value ? { country: countryRes.value } : {}),
      ...(postalCodeRes.value ? { postalCode: postalCodeRes.value } : {}),
      ...(onlineMeetingUrlRes.value
        ? { onlineMeetingUrl: onlineMeetingUrlRes.value }
        : {}),
      ...(bannerImageRes.value ? { bannerImage: bannerImageRes.value } : {}),
      ...(termsRes.value ? { termsAndConditions: termsRes.value } : {}),
      ...(cancellationRes.value
        ? { cancellationPolicy: cancellationRes.value }
        : {}),
    },
  };
}

/**
 * Validates and normalizes partial event update input while stripping immutable or unexpected fields.
 */
export function validateUpdateEventInput(
  input: unknown,
): EventValidationResult<UpdateEventInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid event payload." },
    };
  }

  const errors: Record<string, string> = {};
  const data: UpdateEventInput = {};
  let hasUpdatableField = false;

  if ("categoryId" in input && input.categoryId !== undefined) {
    hasUpdatableField = true;
    const result = validateRequiredText(input.categoryId, "Category");
    if (result.error) {
      errors.categoryId = result.error;
    } else if (result.value && !isObjectIdString(result.value)) {
      errors.categoryId = "Category ID must be a valid identifier.";
    } else if (result.value) {
      data.categoryId = result.value;
    }
  }

  if ("title" in input && input.title !== undefined) {
    hasUpdatableField = true;
    const result = validateRequiredText(input.title, "Title", MAX_TITLE_LENGTH);
    if (result.error) {
      errors.title = result.error;
    } else if (result.value !== undefined) {
      data.title = result.value;
    }
  }

  if ("description" in input && input.description !== undefined) {
    hasUpdatableField = true;
    const result = validateRequiredText(
      input.description,
      "Description",
      MAX_DESCRIPTION_LENGTH,
    );
    if (result.error) {
      errors.description = result.error;
    } else if (result.value !== undefined) {
      data.description = result.value;
    }
  }

  if ("eventType" in input && input.eventType !== undefined) {
    hasUpdatableField = true;
    const result = validateEnumField(
      input.eventType,
      EVENT_TYPES,
      "Event type",
      true,
    );
    if (result.error) {
      errors.eventType = result.error;
    } else if (result.value !== undefined) {
      data.eventType = result.value;
    }
  }

  if ("visibility" in input && input.visibility !== undefined) {
    hasUpdatableField = true;
    const result = validateEnumField(
      input.visibility,
      EVENT_VISIBILITIES,
      "Visibility",
      true,
    );
    if (result.error) {
      errors.visibility = result.error;
    } else if (result.value !== undefined) {
      data.visibility = result.value;
    }
  }

  if ("totalSpots" in input && input.totalSpots !== undefined) {
    hasUpdatableField = true;
    const result = validateTotalSpotsField(input.totalSpots);
    if (result.error) {
      errors.totalSpots = result.error;
    } else if (result.value !== undefined) {
      data.totalSpots = result.value;
    }
  }

  if ("availableSpots" in input && input.availableSpots !== undefined) {
    hasUpdatableField = true;
    const result = validateAvailableSpotsField(input.availableSpots);
    if (result.error) {
      errors.availableSpots = result.error;
    } else if (result.value !== undefined) {
      data.availableSpots = result.value;
    }
  }

  if ("amount" in input && input.amount !== undefined) {
    hasUpdatableField = true;
    const result = validateAmountField(input.amount);
    if (result.error) {
      errors.amount = result.error;
    } else if (result.value !== undefined) {
      data.amount = result.value;
    }
  }

  if ("currency" in input && input.currency !== undefined) {
    hasUpdatableField = true;
    const result = validateCurrencyField(input.currency, true);
    if (result.error) {
      errors.currency = result.error;
    } else if (result.value !== undefined) {
      data.currency = result.value;
    }
  }

  if ("eventCode" in input && input.eventCode !== undefined) {
    hasUpdatableField = true;
    const result = validateRequiredText(
      input.eventCode,
      "Event code",
      MAX_EVENT_CODE_LENGTH,
    );
    if (result.error) {
      errors.eventCode = result.error;
    } else if (result.value !== undefined) {
      data.eventCode = result.value.toUpperCase();
    }
  }

  if ("status" in input && input.status !== undefined) {
    hasUpdatableField = true;
    const result = validateEnumField(
      input.status,
      EVENT_STATUSES,
      "Status",
      true,
    );
    if (result.error) {
      errors.status = result.error;
    } else if (result.value !== undefined) {
      data.status = result.value;
    }
  }

  if ("startDate" in input && input.startDate !== undefined) {
    hasUpdatableField = true;
    const result = parseRequiredDate(input.startDate, "Start date");
    if (result.error) {
      errors.startDate = result.error;
    } else if (result.date) {
      data.startDate = result.date;
    }
  }

  if ("endDate" in input && input.endDate !== undefined) {
    hasUpdatableField = true;
    const result = parseRequiredDate(input.endDate, "End date");
    if (result.error) {
      errors.endDate = result.error;
    } else if (result.date) {
      data.endDate = result.date;
    }
  }

  if (
    "registrationStartDate" in input &&
    input.registrationStartDate !== undefined
  ) {
    hasUpdatableField = true;
    const result = parseRequiredDate(
      input.registrationStartDate,
      "Registration start date",
    );
    if (result.error) {
      errors.registrationStartDate = result.error;
    } else if (result.date) {
      data.registrationStartDate = result.date;
    }
  }

  if (
    "registrationEndDate" in input &&
    input.registrationEndDate !== undefined
  ) {
    hasUpdatableField = true;
    const result = parseRequiredDate(
      input.registrationEndDate,
      "Registration end date",
    );
    if (result.error) {
      errors.registrationEndDate = result.error;
    } else if (result.date) {
      data.registrationEndDate = result.date;
    }
  }

  const optionalVenueUpdates: Array<
    [keyof UpdateEventInput, string, number]
  > = [
    ["venueName", "Venue name", MAX_VENUE_NAME_LENGTH],
    ["venueAddress", "Venue address", MAX_VENUE_ADDRESS_LENGTH],
    ["city", "City", MAX_GEO_LENGTH],
    ["state", "State", MAX_GEO_LENGTH],
    ["country", "Country", MAX_GEO_LENGTH],
    ["postalCode", "Postal code", MAX_POSTAL_CODE_LENGTH],
  ];

  for (const [field, label, maxLen] of optionalVenueUpdates) {
    if (field in input && input[field] !== undefined) {
      hasUpdatableField = true;
      const result = validateOptionalText(input[field], label, maxLen);
      if (result.error) {
        errors[field] = result.error;
      } else if (result.value !== undefined) {
        data[field] = result.value as never;
      }
    }
  }

  if ("onlineMeetingUrl" in input && input.onlineMeetingUrl !== undefined) {
    hasUpdatableField = true;
    const result = validateOptionalHttpUrl(
      input.onlineMeetingUrl,
      "Online meeting URL",
    );
    if (result.error) {
      errors.onlineMeetingUrl = result.error;
    } else if (result.value !== undefined) {
      data.onlineMeetingUrl = result.value;
    }
  }

  if ("bannerImage" in input && input.bannerImage !== undefined) {
    hasUpdatableField = true;
    const result = validateOptionalBannerImage(input.bannerImage);
    if (result.error) {
      errors.bannerImage = result.error;
    } else if (result.value !== undefined) {
      data.bannerImage = result.value;
    }
  }

  if ("termsAndConditions" in input && input.termsAndConditions !== undefined) {
    hasUpdatableField = true;
    const result = validateOptionalText(
      input.termsAndConditions,
      "Terms and conditions",
      MAX_POLICY_LENGTH,
    );
    if (result.error) {
      errors.termsAndConditions = result.error;
    } else if (result.value !== undefined) {
      data.termsAndConditions = result.value;
    }
  }

  if ("cancellationPolicy" in input && input.cancellationPolicy !== undefined) {
    hasUpdatableField = true;
    const result = validateOptionalText(
      input.cancellationPolicy,
      "Cancellation policy",
      MAX_POLICY_LENGTH,
    );
    if (result.error) {
      errors.cancellationPolicy = result.error;
    } else if (result.value !== undefined) {
      data.cancellationPolicy = result.value;
    }
  }

  if (!hasUpdatableField) {
    return {
      success: false,
      errors: { form: "At least one updatable field must be provided." },
    };
  }

  if (
    data.startDate &&
    data.endDate &&
    data.endDate.getTime() <= data.startDate.getTime()
  ) {
    errors.endDate = "End date must be after start date.";
  }

  if (
    data.registrationStartDate &&
    data.registrationEndDate &&
    data.registrationEndDate.getTime() <= data.registrationStartDate.getTime()
  ) {
    errors.registrationEndDate =
      "Registration end date must be after registration start date.";
  }

  if (
    data.totalSpots !== undefined &&
    data.availableSpots !== undefined &&
    data.availableSpots > data.totalSpots
  ) {
    errors.availableSpots = "Available spots cannot exceed total spots.";
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return { success: true, data };
}

/**
 * Escapes special regular expression characters so user search text is treated literally.
 */
export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds consistent pagination metadata from the current page, limit, and total item count.
 */
export function buildPaginationMeta(
  page: number,
  limit: number,
  total: number,
): PaginationMeta {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

  return {
    page,
    limit,
    total,
    totalPages,
    hasNextPage: page < totalPages,
    hasPrevPage: totalPages > 0 && page > 1,
  };
}

function parsePositiveIntegerParam(
  raw: string | null,
  defaultValue: number,
  fieldLabel: string,
  maxValue?: number,
): { value?: number; error?: string } {
  if (raw === null) {
    return { value: defaultValue };
  }

  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return {
      error: maxValue
        ? `${fieldLabel} must be an integer between 1 and ${maxValue}.`
        : `${fieldLabel} must be a positive integer.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return {
      error: maxValue
        ? `${fieldLabel} must be an integer between 1 and ${maxValue}.`
        : `${fieldLabel} must be a positive integer.`,
    };
  }

  if (maxValue !== undefined && parsed > maxValue) {
    return {
      error: `${fieldLabel} must be an integer between 1 and ${maxValue}.`,
    };
  }

  return { value: parsed };
}

function parseOptionalDateParam(
  raw: string | null,
  fieldLabel: string,
): { date?: Date; error?: string } {
  if (raw === null || raw.trim().length === 0) {
    return {};
  }

  const parsed = new Date(raw.trim());
  if (Number.isNaN(parsed.getTime())) {
    return { error: `${fieldLabel} must be a valid date.` };
  }

  return { date: parsed };
}

function parseOptionalNonNegativeNumberParam(
  raw: string | null,
  fieldLabel: string,
): { value?: number; error?: string } {
  if (raw === null || raw.trim().length === 0) {
    return {};
  }

  const trimmed = raw.trim();
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return { error: `${fieldLabel} must be a valid number of 0 or greater.` };
  }

  return { value: parsed };
}

/**
 * Validates pagination query parameters for listing upcoming published public events.
 */
export function validateListEventsQuery(
  searchParams: URLSearchParams,
): EventValidationResult<ListEventsQuery> {
  const errors: Record<string, string> = {};

  const pageResult = parsePositiveIntegerParam(
    searchParams.get("page"),
    DEFAULT_EVENT_PAGE,
    "Page",
  );
  if (pageResult.error) {
    errors.page = pageResult.error;
  }

  const limitResult = parsePositiveIntegerParam(
    searchParams.get("limit"),
    DEFAULT_EVENT_LIMIT,
    "Limit",
    MAX_EVENT_LIMIT,
  );
  if (limitResult.error) {
    errors.limit = limitResult.error;
  }

  if (
    Object.keys(errors).length > 0 ||
    pageResult.value === undefined ||
    limitResult.value === undefined
  ) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      page: pageResult.value,
      limit: limitResult.value,
    },
  };
}

/**
 * Validates pagination and optional status filter parameters for organizer CRM event listing.
 */
export function validateOrganizeEventsQuery(
  searchParams: URLSearchParams,
): EventValidationResult<OrganizeEventsQuery> {
  const errors: Record<string, string> = {};

  const paginationResult = validateListEventsQuery(searchParams);
  if (!paginationResult.success) {
    Object.assign(errors, paginationResult.errors);
  }

  const rawStatus = searchParams.get("status");
  let status: EventStatus | undefined;
  if (rawStatus !== null && rawStatus.trim().length > 0) {
    const candidate = rawStatus.trim().toUpperCase();
    if (candidate !== "ALL") {
      if ((EVENT_STATUSES as readonly string[]).includes(candidate)) {
        status = candidate as EventStatus;
      } else {
        errors.status = `Status must be one of: ${EVENT_STATUSES.join(", ")}.`;
      }
    }
  }

  if (Object.keys(errors).length > 0 || !paginationResult.success) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      page: paginationResult.data.page,
      limit: paginationResult.data.limit,
      ...(status ? { status } : {}),
    },
  };
}

/**
 * Validates query parameters for searching upcoming published public events.
 */
export function validateSearchEventsQuery(
  searchParams: URLSearchParams,
): EventValidationResult<SearchEventsQuery> {
  const errors: Record<string, string> = {};

  const paginationResult = validateListEventsQuery(searchParams);
  if (!paginationResult.success) {
    Object.assign(errors, paginationResult.errors);
  }

  const rawName = searchParams.get("name");
  let name: string | undefined;
  if (rawName !== null && rawName.trim().length > 0) {
    const trimmedName = rawName.trim();
    if (trimmedName.length > MAX_TITLE_LENGTH) {
      errors.name = `Name must not exceed ${MAX_TITLE_LENGTH} characters.`;
    } else {
      name = trimmedName;
    }
  }

  const rawCategory =
    searchParams.get("category") ?? searchParams.get("categoryId");
  let category: string | undefined;
  if (rawCategory !== null && rawCategory.trim().length > 0) {
    const trimmedCategory = rawCategory.trim();
    if (trimmedCategory.length > MAX_GEO_LENGTH) {
      errors.category = `Category filter must not exceed ${MAX_GEO_LENGTH} characters.`;
    } else {
      category = trimmedCategory;
    }
  }

  const rawEventType = searchParams.get("eventType");
  let eventType: EventType | undefined;
  if (rawEventType !== null && rawEventType.trim().length > 0) {
    const candidate = rawEventType.trim().toUpperCase();
    if (candidate !== "ALL") {
      if ((EVENT_TYPES as readonly string[]).includes(candidate)) {
        eventType = candidate as EventType;
      } else {
        errors.eventType = `Event type must be one of: ${EVENT_TYPES.join(", ")}.`;
      }
    }
  }

  const rawVenue = searchParams.get("venue");
  let venue: string | undefined;
  if (rawVenue !== null && rawVenue.trim().length > 0) {
    const trimmedVenue = rawVenue.trim();
    if (trimmedVenue.length > MAX_VENUE_NAME_LENGTH) {
      errors.venue = `Venue filter must not exceed ${MAX_VENUE_NAME_LENGTH} characters.`;
    } else {
      venue = trimmedVenue;
    }
  }

  const startDateResult = parseOptionalDateParam(
    searchParams.get("startDate"),
    "Start date",
  );
  if (startDateResult.error) {
    errors.startDate = startDateResult.error;
  }

  const endDateResult = parseOptionalDateParam(
    searchParams.get("endDate"),
    "End date",
  );
  if (endDateResult.error) {
    errors.endDate = endDateResult.error;
  }

  if (
    startDateResult.date &&
    endDateResult.date &&
    endDateResult.date.getTime() < startDateResult.date.getTime()
  ) {
    errors.endDate = "End date must not be earlier than start date.";
  }

  const minPriceResult = parseOptionalNonNegativeNumberParam(
    searchParams.get("minPrice"),
    "minPrice",
  );
  if (minPriceResult.error) {
    errors.minPrice = minPriceResult.error;
  }

  const maxPriceResult = parseOptionalNonNegativeNumberParam(
    searchParams.get("maxPrice"),
    "maxPrice",
  );
  if (maxPriceResult.error) {
    errors.maxPrice = maxPriceResult.error;
  }

  if (
    minPriceResult.value !== undefined &&
    maxPriceResult.value !== undefined &&
    minPriceResult.value > maxPriceResult.value
  ) {
    errors.maxPrice = "maxPrice must be greater than or equal to minPrice.";
  }

  const rawSortBy = searchParams.get("sortBy");
  let sortBy: EventSortField = "startDate";
  if (rawSortBy !== null && rawSortBy.trim().length > 0) {
    const candidate = rawSortBy.trim();
    if ((EVENT_SORT_FIELDS as readonly string[]).includes(candidate)) {
      sortBy = candidate as EventSortField;
    } else {
      errors.sortBy = `Invalid sort field. Allowed values: ${EVENT_SORT_FIELDS.join(", ")}.`;
    }
  }

  const rawSortOrder = searchParams.get("sortOrder");
  let sortOrder: SortDirection = "asc";
  if (rawSortOrder !== null && rawSortOrder.trim().length > 0) {
    const candidate = rawSortOrder.trim().toLowerCase();
    if (candidate === "asc" || candidate === "desc") {
      sortOrder = candidate;
    } else {
      errors.sortOrder = "Invalid sort order. Allowed values: asc, desc.";
    }
  }

  if (Object.keys(errors).length > 0 || !paginationResult.success) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      page: paginationResult.data.page,
      limit: paginationResult.data.limit,
      ...(name !== undefined ? { name } : {}),
      ...(category !== undefined ? { category } : {}),
      ...(eventType !== undefined ? { eventType } : {}),
      ...(venue !== undefined ? { venue } : {}),
      ...(startDateResult.date ? { startDate: startDateResult.date } : {}),
      ...(endDateResult.date ? { endDate: endDateResult.date } : {}),
      ...(minPriceResult.value !== undefined
        ? { minPrice: minPriceResult.value }
        : {}),
      ...(maxPriceResult.value !== undefined
        ? { maxPrice: maxPriceResult.value }
        : {}),
      sortBy,
      sortOrder,
    },
  };
}

/**
 * Validates ticket quantity alone (used for client quantity pre-checks).
 */
export function validateBookTicketCount(
  rawTickets: unknown,
): EventValidationResult<{ tickets: number }> {
  if (rawTickets === undefined || rawTickets === null) {
    return {
      success: false,
      errors: { tickets: "Ticket count is required." },
    };
  }

  if (typeof rawTickets !== "number" || !Number.isFinite(rawTickets)) {
    return {
      success: false,
      errors: { tickets: "Ticket count must be a valid number." },
    };
  }

  if (!Number.isInteger(rawTickets) || rawTickets < 1) {
    return {
      success: false,
      errors: { tickets: "Ticket count must be a whole number of at least 1." },
    };
  }

  return {
    success: true,
    data: { tickets: rawTickets },
  };
}

/**
 * Validates ticket booking request payload including per-ticket attendee details
 * while stripping any client-supplied userId or status.
 */
export function validateBookEventInput(
  input: unknown,
): EventValidationResult<BookEventInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid booking payload." },
    };
  }

  const countValidation = validateBookTicketCount(input.tickets);
  if (!countValidation.success) {
    return countValidation;
  }

  const tickets = countValidation.data.tickets;
  const rawAttendees = input.attendees;

  if (!Array.isArray(rawAttendees)) {
    return {
      success: false,
      errors: { attendees: "Attendee details are required for each ticket." },
    };
  }

  if (rawAttendees.length !== tickets) {
    return {
      success: false,
      errors: {
        attendees: `Attendee details must be provided for all ${tickets} ticket(s).`,
      },
    };
  }

  const errors: Record<string, string> = {};
  const attendees: BookAttendeeInput[] = [];

  for (let i = 0; i < rawAttendees.length; i += 1) {
    const rawAttendee = rawAttendees[i];
    if (!isRecord(rawAttendee)) {
      errors[`attendees.${i}`] = `Attendee #${i + 1} details must be an object.`;
      continue;
    }

    const name =
      typeof rawAttendee.name === "string" ? rawAttendee.name.trim() : "";
    if (!name) {
      errors[`attendees.${i}.name`] =
        `Attendee #${i + 1} full name is required.`;
    } else if (name.length > MAX_ATTENDEE_NAME_LENGTH) {
      errors[`attendees.${i}.name`] =
        `Attendee #${i + 1} full name must be at most ${MAX_ATTENDEE_NAME_LENGTH} characters.`;
    }

    const email =
      typeof rawAttendee.email === "string"
        ? rawAttendee.email.trim().toLowerCase()
        : "";
    if (!email) {
      errors[`attendees.${i}.email`] =
        `Attendee #${i + 1} email address is required.`;
    } else if (
      email.length > MAX_ATTENDEE_EMAIL_LENGTH ||
      !ATTENDEE_EMAIL_REGEX.test(email)
    ) {
      errors[`attendees.${i}.email`] =
        `Attendee #${i + 1} email address is invalid.`;
    }

    const contactNo =
      typeof rawAttendee.contactNo === "string"
        ? rawAttendee.contactNo.trim()
        : "";
    const contactDigits = contactNo.replace(/\D/g, "");
    if (!contactNo) {
      errors[`attendees.${i}.contactNo`] =
        `Attendee #${i + 1} contact number is required.`;
    } else if (
      contactNo.length > MAX_ATTENDEE_CONTACT_LENGTH ||
      !ATTENDEE_CONTACT_CHAR_REGEX.test(contactNo) ||
      contactDigits.length < 10 ||
      contactDigits.length > 15
    ) {
      errors[`attendees.${i}.contactNo`] =
        `Attendee #${i + 1} contact number must contain 10 to 15 digits.`;
    }

    attendees.push({ name, email, contactNo });
  }

  if (Object.keys(errors).length > 0) {
    errors.attendees =
      Object.values(errors)[0] ?? "Invalid attendee details provided.";
    return {
      success: false,
      errors,
    };
  }

  return {
    success: true,
    data: {
      tickets,
      attendees,
    },
  };
}

/**
 * Validates add-seats request payload requiring a whole integer seats >= 1.
 */
export function validateAddSeatsInput(
  input: unknown,
): EventValidationResult<AddSeatsInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid add-seats payload." },
    };
  }

  const rawSeats = input.seats;
  if (rawSeats === undefined || rawSeats === null) {
    return {
      success: false,
      errors: { seats: "Seats count is required." },
    };
  }

  if (typeof rawSeats !== "number" || !Number.isFinite(rawSeats)) {
    return {
      success: false,
      errors: { seats: "Seats must be a valid number." },
    };
  }

  if (!Number.isInteger(rawSeats) || rawSeats < 1) {
    return {
      success: false,
      errors: { seats: "Seats must be a whole number of at least 1." },
    };
  }

  return {
    success: true,
    data: {
      seats: rawSeats,
    },
  };
}
