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

export type EventValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: Record<string, string> };

const MAX_TITLE_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 5000;
const MAX_EVENT_CODE_LENGTH = 64;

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

  let validatedTotalSpots: number | undefined;
  if (input.totalSpots === undefined || input.totalSpots === null) {
    errors.totalSpots = "Total spots is required.";
  } else if (
    typeof input.totalSpots !== "number" ||
    !Number.isFinite(input.totalSpots)
  ) {
    errors.totalSpots = "Total spots must be a valid number.";
  } else if (!Number.isInteger(input.totalSpots) || input.totalSpots <= 0) {
    errors.totalSpots =
      "Total spots must be a whole number greater than 0.";
  } else {
    validatedTotalSpots = input.totalSpots;
  }

  let validatedAmount: number | undefined;
  if (input.amount === undefined || input.amount === null) {
    errors.amount = "Amount is required.";
  } else if (
    typeof input.amount !== "number" ||
    !Number.isFinite(input.amount)
  ) {
    errors.amount = "Amount must be a valid number.";
  } else if (input.amount < 0) {
    errors.amount = "Amount must be 0 or greater.";
  } else {
    validatedAmount = input.amount;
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
    validatedTotalSpots === undefined ||
    validatedAmount === undefined ||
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
      totalSpots: validatedTotalSpots,
      amount: validatedAmount,
      eventCode: eventCodeResult.value.toUpperCase(),
      startDate: startDateResult.date,
      endDate: endDateResult.date,
    },
  };
}
