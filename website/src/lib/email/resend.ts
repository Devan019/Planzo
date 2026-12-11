import { Resend } from "resend";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const DEFAULT_FROM_EMAIL = "Planzo <onboarding@resend.dev>";

export interface WelcomeEmailInput {
  name: string;
  email: string;
}

export interface SendWelcomeEmailResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

export interface PasswordResetEmailInput {
  email: string;
  resetUrl: string;
  name?: string;
  expiresInMinutes?: number;
}

export interface BookingTicketEmailItem {
  ticketId?: string;
  ticketCode: string;
  attendeeName: string;
  attendeeEmail: string;
  attendeeContactNo?: string;
}

export interface SendBookingConfirmationEmailsInput {
  bookingId: string;
  eventName: string;
  eventCode?: string;
  eventType?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  venueSummary?: string;
  onlineMeetingUrl?: string;
  totalAmount?: number;
  currency?: string;
  idempotencyKey?: string;
  tickets: BookingTicketEmailItem[];
}

export interface SendBookingConfirmationEmailsResult {
  sentCount: number;
  failedCount: number;
  skippedDuplicatesCount: number;
  messageIds: string[];
  errors: Array<{ recipient: string; error: string }>;
}

const globalForEmailDedupe = globalThis as typeof globalThis & {
  __planzoSentEmailDedupeKeys?: Set<string>;
};

function getDeduplicationCache(): Set<string> {
  if (!globalForEmailDedupe.__planzoSentEmailDedupeKeys) {
    globalForEmailDedupe.__planzoSentEmailDedupeKeys = new Set<string>();
  }
  return globalForEmailDedupe.__planzoSentEmailDedupeKeys;
}

/**
 * Clears the in-memory email deduplication cache (for test isolation).
 */
export function clearSentEmailDeduplicationCache(): void {
  getDeduplicationCache().clear();
}

function resolveResendClient(): { client: Resend; from: string } | null {
  const apiKey =
    process.env.RESEND_API_KEY?.trim() || process.env.RESEND_KEY?.trim();
  if (!apiKey) {
    return null;
  }

  const from = process.env.RESEND_FROM_EMAIL?.trim() || DEFAULT_FROM_EMAIL;
  return {
    client: new Resend(apiKey),
    from,
  };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeValidEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  if (!normalized || !EMAIL_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
}

function formatEventDate(value?: Date | string): string | null {
  if (!value) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toUTCString();
}

function formatErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message?: unknown }).message === "string"
  ) {
    return (error as { message: string }).message;
  }
  return "Unknown email delivery failure.";
}

/**
 * Sends a personalized welcome email to a newly registered user via Resend.
 */
export async function sendWelcomeEmail(
  input: WelcomeEmailInput,
): Promise<SendWelcomeEmailResult> {
  const normalizedEmail = normalizeValidEmail(input.email);
  if (!normalizedEmail) {
    return {
      success: false,
      error: "Invalid or missing recipient email address.",
    };
  }

  const resendConfig = resolveResendClient();
  if (!resendConfig) {
    return {
      success: false,
      error: "Resend API key is not configured.",
    };
  }

  const displayName =
    typeof input.name === "string" && input.name.trim().length > 0
      ? input.name.trim()
      : "there";
  const safeName = escapeHtml(displayName);
  const subject = `Welcome to Planzo, ${displayName}!`;
  const text = `Hi ${displayName},\n\nWelcome to Planzo! Your account has been created and you are ready to discover and book events.\n\nBest regards,\nThe Planzo Team`;
  const html = `<div style="font-family:sans-serif;line-height:1.6;color:#1c1917;">
  <h1 style="font-size:20px;margin-bottom:12px;">Welcome to Planzo, ${safeName}!</h1>
  <p>Hi ${safeName},</p>
  <p>Welcome to Planzo! Your account has been created successfully, and you can now browse upcoming events and reserve tickets.</p>
  <p style="margin-top:20px;color:#57534e;">Best regards,<br/>The Planzo Team</p>
</div>`;

  try {
    const response = await resendConfig.client.emails.send({
      from: resendConfig.from,
      to: normalizedEmail,
      subject,
      html,
      text,
    });

    if (response.error) {
      return {
        success: false,
        error: formatErrorMessage(response.error),
      };
    }

    return {
      success: true,
      ...(response.data?.id ? { messageId: response.data.id } : {}),
    };
  } catch (error: unknown) {
    return {
      success: false,
      error: formatErrorMessage(error),
    };
  }
}

function isValidHttpUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0) {
    return false;
  }

  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Sends a single-use password reset email via Resend containing the reset link and expiration notice.
 */
export async function sendPasswordResetEmail(
  input: PasswordResetEmailInput,
): Promise<SendWelcomeEmailResult> {
  const normalizedEmail = normalizeValidEmail(input.email);
  if (!normalizedEmail) {
    return {
      success: false,
      error: "Invalid or missing recipient email address.",
    };
  }

  if (!isValidHttpUrl(input.resetUrl)) {
    return {
      success: false,
      error: "Invalid or missing password reset URL.",
    };
  }

  const resendConfig = resolveResendClient();
  if (!resendConfig) {
    return {
      success: false,
      error: "Resend API key is not configured.",
    };
  }

  const expiresInMinutes =
    typeof input.expiresInMinutes === "number" &&
    Number.isFinite(input.expiresInMinutes) &&
    input.expiresInMinutes > 0
      ? Math.floor(input.expiresInMinutes)
      : 30;
  const displayName =
    typeof input.name === "string" && input.name.trim().length > 0
      ? input.name.trim()
      : "there";
  const safeName = escapeHtml(displayName);
  const cleanResetUrl = input.resetUrl.trim();
  const safeResetUrl = escapeHtml(cleanResetUrl);

  const subject = "Reset your Planzo password";
  const text = `Hi ${displayName},\n\nWe received a request to reset your Planzo password.\n\nReset your password using the link below:\n${cleanResetUrl}\n\nThis link will expire in ${expiresInMinutes} minutes. If you did not request a password reset, you can safely ignore this email.\n\nBest regards,\nThe Planzo Team`;
  const html = `<div style="font-family:sans-serif;line-height:1.6;color:#1c1917;">
  <h1 style="font-size:20px;margin-bottom:12px;">Reset Your Planzo Password</h1>
  <p>Hi ${safeName},</p>
  <p>We received a request to reset the password for your Planzo account. Click the link below to choose a new password:</p>
  <p style="margin:20px 0;"><a href="${safeResetUrl}" style="display:inline-block;background:#1c1917;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;">Reset Password</a></p>
  <p style="font-size:13px;color:#57534e;">Or copy and paste this URL into your browser:<br/>${safeResetUrl}</p>
  <p style="font-size:13px;color:#57534e;"><strong>Note:</strong> This password reset link will expire in ${expiresInMinutes} minutes.</p>
  <p style="margin-top:20px;color:#57534e;">If you did not request a password reset, you can safely ignore this email.</p>
</div>`;

  try {
    const response = await resendConfig.client.emails.send({
      from: resendConfig.from,
      to: normalizedEmail,
      subject,
      html,
      text,
    });

    if (response.error) {
      return {
        success: false,
        error: formatErrorMessage(response.error),
      };
    }

    return {
      success: true,
      ...(response.data?.id ? { messageId: response.data.id } : {}),
    };
  } catch (error: unknown) {
    return {
      success: false,
      error: formatErrorMessage(error),
    };
  }
}

/**
 * Sends one individual booking confirmation email per attendee containing only their
 * matching ticket details, attendee name, booking reference, and event details.
 * Deduplicates retried/duplicate booking requests using in-memory locking + Resend idempotencyKey.
 */
export async function sendBookingConfirmationEmails(
  input: SendBookingConfirmationEmailsInput,
): Promise<SendBookingConfirmationEmailsResult> {
  const result: SendBookingConfirmationEmailsResult = {
    sentCount: 0,
    failedCount: 0,
    skippedDuplicatesCount: 0,
    messageIds: [],
    errors: [],
  };

  if (!Array.isArray(input.tickets) || input.tickets.length === 0) {
    return result;
  }

  const resendConfig = resolveResendClient();
  if (!resendConfig) {
    return {
      ...result,
      failedCount: input.tickets.length,
      errors: input.tickets.map((ticket) => ({
        recipient: ticket.attendeeEmail || "unknown",
        error: "Resend API key is not configured.",
      })),
    };
  }

  const dedupeCache = getDeduplicationCache();
  const formattedStartDate = formatEventDate(input.startDate);
  const safeEventName = escapeHtml(input.eventName);
  const safeBookingId = escapeHtml(input.bookingId);
  const safeEventCode = input.eventCode ? escapeHtml(input.eventCode) : null;
  const safeVenue = input.venueSummary ? escapeHtml(input.venueSummary) : null;
  const safeMeetingUrl = input.onlineMeetingUrl
    ? escapeHtml(input.onlineMeetingUrl)
    : null;
  const batchKeyPrefix = input.idempotencyKey
    ? `idem:${input.idempotencyKey}`
    : `booking:${input.bookingId}`;

  for (let index = 0; index < input.tickets.length; index += 1) {
    const ticket = input.tickets[index];
    const normalizedEmail = normalizeValidEmail(ticket.attendeeEmail);
    if (!normalizedEmail) {
      result.failedCount += 1;
      result.errors.push({
        recipient: String(ticket.attendeeEmail ?? ""),
        error: "Invalid or missing attendee email address.",
      });
      continue;
    }

    const ticketScope = input.idempotencyKey
      ? `idx:${index}:${normalizedEmail}`
      : `tkt:${ticket.ticketId ?? ticket.ticketCode}:${normalizedEmail}`;
    const dedupeKey = `${batchKeyPrefix}:${ticketScope}`;

    if (dedupeCache.has(dedupeKey)) {
      result.skippedDuplicatesCount += 1;
      continue;
    }

    // Reserve key synchronously before awaiting send so concurrent identical calls do not double-send
    dedupeCache.add(dedupeKey);

    const attendeeName =
      ticket.attendeeName?.trim().length > 0
        ? ticket.attendeeName.trim()
        : "Attendee";
    const safeAttendeeName = escapeHtml(attendeeName);
    const safeTicketCode = escapeHtml(ticket.ticketCode);
    const subject = `Ticket Confirmation: ${input.eventName} (${ticket.ticketCode})`;

    const detailLines = [
      `Attendee: ${attendeeName}`,
      `Ticket Code: ${ticket.ticketCode}`,
      `Booking Reference: ${input.bookingId}`,
      `Event: ${input.eventName}${input.eventCode ? ` (${input.eventCode})` : ""}`,
      ...(formattedStartDate ? [`Date: ${formattedStartDate}`] : []),
      ...(input.venueSummary ? [`Venue: ${input.venueSummary}`] : []),
      ...(input.onlineMeetingUrl
        ? [`Online Meeting URL: ${input.onlineMeetingUrl}`]
        : []),
    ];

    const text = `Hi ${attendeeName},\n\nYour ticket for ${input.eventName} is confirmed.\n\n${detailLines.join("\n")}\n\nThank you for booking with Planzo!`;
    const html = `<div style="font-family:sans-serif;line-height:1.6;color:#1c1917;">
  <h1 style="font-size:20px;margin-bottom:12px;">Your Ticket Is Confirmed</h1>
  <p>Hi ${safeAttendeeName},</p>
  <p>Thank you for booking with Planzo. Here are your ticket details for <strong>${safeEventName}</strong>:</p>
  <ul style="padding-left:18px;">
    <li><strong>Attendee:</strong> ${safeAttendeeName}</li>
    <li><strong>Ticket Code:</strong> ${safeTicketCode}</li>
    <li><strong>Booking Reference:</strong> ${safeBookingId}</li>
    <li><strong>Event:</strong> ${safeEventName}${safeEventCode ? ` (${safeEventCode})` : ""}</li>
    ${formattedStartDate ? `<li><strong>Starts:</strong> ${escapeHtml(formattedStartDate)}</li>` : ""}
    ${safeVenue ? `<li><strong>Venue:</strong> ${safeVenue}</li>` : ""}
    ${safeMeetingUrl ? `<li><strong>Meeting Link:</strong> ${safeMeetingUrl}</li>` : ""}
  </ul>
  <p style="margin-top:20px;color:#57534e;">Please present your ticket code at check-in.</p>
</div>`;

    try {
      const response = await resendConfig.client.emails.send(
        {
          from: resendConfig.from,
          to: normalizedEmail,
          subject,
          html,
          text,
        },
        { idempotencyKey: dedupeKey },
      );

      if (response.error) {
        dedupeCache.delete(dedupeKey);
        result.failedCount += 1;
        result.errors.push({
          recipient: normalizedEmail,
          error: formatErrorMessage(response.error),
        });
        continue;
      }

      result.sentCount += 1;
      if (response.data?.id) {
        result.messageIds.push(response.data.id);
      }
    } catch (error: unknown) {
      dedupeCache.delete(dedupeKey);
      result.failedCount += 1;
      result.errors.push({
        recipient: normalizedEmail,
        error: formatErrorMessage(error),
      });
    }
  }

  return result;
}
