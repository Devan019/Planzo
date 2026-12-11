import type { EventValidationResult } from "@/lib/events/validation";

export interface CreateCategoryInput {
  name: string;
  description?: string;
  isActive: boolean;
}

export interface UpdateCategoryInput {
  name?: string;
  description?: string;
  isActive?: boolean;
}

export interface ListCategoriesQuery {
  isActive?: boolean;
}

const MAX_CATEGORY_NAME_LENGTH = 100;
const MAX_CATEGORY_DESCRIPTION_LENGTH = 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Validates and normalizes EventCategory creation input.
 */
export function validateCreateCategoryInput(
  input: unknown,
): EventValidationResult<CreateCategoryInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid category payload." },
    };
  }

  const errors: Record<string, string> = {};

  let name = "";
  if (typeof input.name !== "string" || input.name.trim().length === 0) {
    errors.name = "Category name is required.";
  } else {
    name = input.name.trim();
    if (name.length > MAX_CATEGORY_NAME_LENGTH) {
      errors.name = `Category name must not exceed ${MAX_CATEGORY_NAME_LENGTH} characters.`;
    }
  }

  let description: string | undefined;
  if ("description" in input && input.description !== undefined) {
    if (input.description === null) {
      description = undefined;
    } else if (typeof input.description !== "string") {
      errors.description = "Category description must be a string.";
    } else {
      const trimmed = input.description.trim();
      if (trimmed.length > MAX_CATEGORY_DESCRIPTION_LENGTH) {
        errors.description = `Category description must not exceed ${MAX_CATEGORY_DESCRIPTION_LENGTH} characters.`;
      } else if (trimmed.length > 0) {
        description = trimmed;
      }
    }
  }

  let isActive = true;
  if ("isActive" in input && input.isActive !== undefined) {
    if (typeof input.isActive !== "boolean") {
      errors.isActive = "isActive must be a boolean.";
    } else {
      isActive = input.isActive;
    }
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      name,
      ...(description !== undefined ? { description } : {}),
      isActive,
    },
  };
}

/**
 * Validates and normalizes partial EventCategory update input.
 */
export function validateUpdateCategoryInput(
  input: unknown,
): EventValidationResult<UpdateCategoryInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid category payload." },
    };
  }

  const errors: Record<string, string> = {};
  const data: UpdateCategoryInput = {};
  let hasUpdatableField = false;

  if ("name" in input && input.name !== undefined) {
    hasUpdatableField = true;
    if (typeof input.name !== "string" || input.name.trim().length === 0) {
      errors.name = "Category name is required.";
    } else {
      const trimmed = input.name.trim();
      if (trimmed.length > MAX_CATEGORY_NAME_LENGTH) {
        errors.name = `Category name must not exceed ${MAX_CATEGORY_NAME_LENGTH} characters.`;
      } else {
        data.name = trimmed;
      }
    }
  }

  if ("description" in input && input.description !== undefined) {
    hasUpdatableField = true;
    if (input.description === null) {
      data.description = "";
    } else if (typeof input.description !== "string") {
      errors.description = "Category description must be a string.";
    } else {
      const trimmed = input.description.trim();
      if (trimmed.length > MAX_CATEGORY_DESCRIPTION_LENGTH) {
        errors.description = `Category description must not exceed ${MAX_CATEGORY_DESCRIPTION_LENGTH} characters.`;
      } else {
        data.description = trimmed;
      }
    }
  }

  if ("isActive" in input && input.isActive !== undefined) {
    hasUpdatableField = true;
    if (typeof input.isActive !== "boolean") {
      errors.isActive = "isActive must be a boolean.";
    } else {
      data.isActive = input.isActive;
    }
  }

  if (!hasUpdatableField) {
    return {
      success: false,
      errors: { form: "At least one updatable field must be provided." },
    };
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return { success: true, data };
}

/**
 * Validates query parameters for listing EventCategory records.
 */
export function validateListCategoriesQuery(
  searchParams: URLSearchParams,
): EventValidationResult<ListCategoriesQuery> {
  const rawIsActive = searchParams.get("isActive");
  if (rawIsActive === null || rawIsActive.trim().length === 0) {
    return { success: true, data: {} };
  }

  const normalized = rawIsActive.trim().toLowerCase();
  if (normalized === "all") {
    return { success: true, data: {} };
  }
  if (normalized === "true") {
    return { success: true, data: { isActive: true } };
  }
  if (normalized === "false") {
    return { success: true, data: { isActive: false } };
  }

  return {
    success: false,
    errors: { isActive: "isActive filter must be true, false, or all." },
  };
}
