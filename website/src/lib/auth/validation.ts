export interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface ForgotPasswordInput {
  email: string;
}

export interface ResetPasswordInput {
  token: string;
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

function validatePasswordField(
  value: unknown,
  enforceLengthBounds: boolean,
): string | undefined {
  const rawPassword = typeof value === "string" ? value : "";
  if (rawPassword.length === 0 || rawPassword.trim().length === 0) {
    return "Password is required.";
  }

  if (enforceLengthBounds) {
    if (rawPassword.length < MIN_PASSWORD_LENGTH) {
      return `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`;
    }
    if (rawPassword.length > MAX_PASSWORD_LENGTH) {
      return `Password must not exceed ${MAX_PASSWORD_LENGTH} characters.`;
    }
  }

  return undefined;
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
  const passwordError = validatePasswordField(input.password, true);
  if (passwordError) {
    errors.password = passwordError;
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
  const passwordError = validatePasswordField(input.password, false);
  if (passwordError) {
    errors.password = passwordError;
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

/**
 * Validates and normalizes forgot-password email input.
 */
export function validateForgotPasswordInput(
  input: unknown,
): ValidationResult<ForgotPasswordInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid forgot-password payload." },
    };
  }

  const emailResult = validateEmailField(input.email);
  if (emailResult.error || !emailResult.email) {
    return {
      success: false,
      errors: { email: emailResult.error ?? "Email is required." },
    };
  }

  return {
    success: true,
    data: {
      email: emailResult.email,
    },
  };
}

/**
 * Validates password-reset payload and enforces password strength rules while stripping unexpected fields.
 */
export function validateResetPasswordInput(
  input: unknown,
): ValidationResult<ResetPasswordInput> {
  if (!isRecord(input)) {
    return {
      success: false,
      errors: { form: "Invalid password reset payload." },
    };
  }

  const errors: Record<string, string> = {};
  const rawToken = typeof input.token === "string" ? input.token.trim() : "";
  if (rawToken.length === 0 || rawToken.length > 512) {
    errors.token = "A valid password reset token is required.";
  }

  const rawPassword = typeof input.password === "string" ? input.password : "";
  const passwordError = validatePasswordField(input.password, true);
  if (passwordError) {
    errors.password = passwordError;
  }

  if (Object.keys(errors).length > 0) {
    return { success: false, errors };
  }

  return {
    success: true,
    data: {
      token: rawToken,
      password: rawPassword,
    },
  };
}
