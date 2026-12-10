export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export type ValidationResult<T> =
  | { success: true; data: T }
  | { success: false; errors: Record<string, string> };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MIN_NAME_LENGTH = 2;
const MAX_NAME_LENGTH = 100;
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 128;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateEmailField(value: unknown): {
  email?: string;
  error?: string;
} {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { error: "Email is required." };
  }

  const normalized = value.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(normalized)) {
    return { error: "Please provide a valid email address." };
  }

  return { email: normalized };
}

/**
 * Validates and normalizes user registration input while stripping unexpected fields.
 */
export function validateRegisterInput(
  input: unknown,
): ValidationResult<RegisterInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid registration payload." },
    };
  }

  const errors: Record<string, string> = {};

  const rawName = typeof input.name === "string" ? input.name.trim() : "";
  if (rawName.length < MIN_NAME_LENGTH) {
    errors.name = `Name must be at least ${MIN_NAME_LENGTH} characters long.`;
  } else if (rawName.length > MAX_NAME_LENGTH) {
    errors.name = `Name must not exceed ${MAX_NAME_LENGTH} characters.`;
  }

  const emailResult = validateEmailField(input.email);
  if (emailResult.error) {
    errors.email = emailResult.error;
  }

  const rawPassword = typeof input.password === "string" ? input.password : "";
  if (rawPassword.trim().length === 0) {
    errors.password = "Password is required.";
  } else if (rawPassword.length < MIN_PASSWORD_LENGTH) {
    errors.password = `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
  } else if (rawPassword.length > MAX_PASSWORD_LENGTH) {
    errors.password = `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`;
  }

  if (Object.keys(errors).length > 0 || !emailResult.email) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      name: rawName,
      email: emailResult.email,
      password: rawPassword,
    },
  };
}

/**
 * Validates and normalizes login credentials.
 */
export function validateLoginInput(
  input: unknown,
): ValidationResult<LoginInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid login payload." },
    };
  }

  const errors: Record<string, string> = {};

  const emailResult = validateEmailField(input.email);
  if (emailResult.error) {
    errors.email = emailResult.error;
  }

  const rawPassword = typeof input.password === "string" ? input.password : "";
  if (rawPassword.length === 0 || rawPassword.trim().length === 0) {
    errors.password = "Password is required.";
  }

  if (Object.keys(errors).length > 0 || !emailResult.email) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      email: emailResult.email,
      password: rawPassword,
    },
  };
}
