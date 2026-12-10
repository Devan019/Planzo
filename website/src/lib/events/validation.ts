import { EVENT_STATUSES, type EventStatus } from "@/lib/events/constants";

export interface CreateEventInput {
  organizerId: string;
  title: string;
  description: string;
  totalSpots: number;
  amount: number;
  eventCode: string;
  startDate: Date;
  endDate: Date;
}

export interface UpdateEventInput {
  title?: string;
  description?: string;
  totalSpots?: number;
  availableSpots?: number;
  amount?: number;
  eventCode?: string;
  status?: EventStatus;
  startDate?: Date;
  endDate?: Date;
}

export type EventValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: Record<string, string> };

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_EVENT_CODE_LENGTH = 64;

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
  return { value };
}

/**
 * Validates and normalizes event creation input while stripping unexpected fields.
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

  const organizerIdResult = validateRequiredText(
    input.organizerId,
    "Organizer ID",
  );
  if (organizerIdResult.error) {
    errors.organizerId = organizerIdResult.error;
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

  const totalSpotsResult = validateTotalSpotsField(input.totalSpots);
  if (totalSpotsResult.error) {
    errors.totalSpots = totalSpotsResult.error;
  }

  const amountResult = validateAmountField(input.amount);
  if (amountResult.error) {
    errors.amount = amountResult.error;
  }

  const eventCodeResult = validateRequiredText(
    input.eventCode,
    "Event code",
    MAX_EVENT_CODE_LENGTH,
  );
  if (eventCodeResult.error) {
    errors.eventCode = eventCodeResult.error;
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

  if (
    Object.keys(errors).length > 0 ||
    !organizerIdResult.value ||
    !titleResult.value ||
    !descriptionResult.value ||
    totalSpotsResult.value === undefined ||
    amountResult.value === undefined ||
    !eventCodeResult.value ||
    !startDateResult.date ||
    !endDateResult.date
  ) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      organizerId: organizerIdResult.value,
      title: titleResult.value,
      description: descriptionResult.value,
      totalSpots: totalSpotsResult.value,
      amount: amountResult.value,
      eventCode: eventCodeResult.value.toUpperCase(),
      startDate: startDateResult.date,
      endDate: endDateResult.date,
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
    if (typeof input.status !== "string") {
      errors.status = `Status must be one of: ${EVENT_STATUSES.join(", ")}.`;
    } else {
      const trimmedStatus = input.status.trim();
      if ((EVENT_STATUSES as readonly string[]).includes(trimmedStatus)) {
        data.status = trimmedStatus as EventStatus;
      } else {
        errors.status = `Status must be one of: ${EVENT_STATUSES.join(", ")}.`;
      }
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
 * Validates pagination query parameters for listing upcoming published events.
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
 * Validates query parameters for searching upcoming published events against existing Event schema fields.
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

  const rawVenue = searchParams.get("venue");
  if (rawVenue !== null && rawVenue.trim().length > 0) {
    errors.venue =
      "Unsupported filter: 'venue' does not exist on the Event schema.";
  }

  const rawCategory = searchParams.get("category");
  if (rawCategory !== null && rawCategory.trim().length > 0) {
    errors.category =
      "Unsupported filter: 'category' does not exist on the Event schema.";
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
