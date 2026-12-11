import { NextResponse } from "next/server";
import {
  buildPasswordResetUrl,
  consumePasswordResetRateLimit,
  generatePasswordResetToken,
} from "@/lib/auth/password-reset";
import { validateForgotPasswordInput } from "@/lib/auth/validation";
import { connectToDatabase } from "@/lib/db/mongoose";
import { sendPasswordResetEmail } from "@/lib/email/resend";
import { User } from "@/models/user";

const SUCCESS_FORGOT_PASSWORD_MESSAGE =
  "A password reset link has been sent to your email.";

function extractClientIp(request: Request): string | null {
  const forwardedFor = request.headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = request.headers.get("x-real-ip")?.trim();
  return realIp && realIp.length > 0 ? realIp : null;
}

/**
 * POST /api/auth/forgot-password
 * Rate-limits reset requests, stores a hashed expiring single-use token for credentials users,
 * emails a reset link via Resend, and returns a generic response to prevent email enumeration.
 */
export async function POST(request: Request): Promise<NextResponse> {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const validation = validateForgotPasswordInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { email } = validation.data;
  const clientIp = extractClientIp(request);
  const rateLimitKeys = [
    `email:${email}`,
    ...(clientIp ? [`ip:${clientIp}`] : []),
  ];
  const rateLimit = consumePasswordResetRateLimit(rateLimitKeys);

  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        error: "Too many password reset requests. Please try again later.",
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      },
    );
  }

  try {
    await connectToDatabase();

    const userRecord = await User.findOne({ email });
    if (!userRecord || userRecord.isActive === false) {
      return NextResponse.json(
        { error: "No account exists with this email address." },
        { status: 404 },
      );
    }

    const hasPasswordCredential =
      typeof userRecord.passwordHash === "string" &&
      userRecord.passwordHash.length > 0;

    if (!hasPasswordCredential) {
      return NextResponse.json(
        {
          error:
            "This account uses Google sign-in and does not have a password.",
        },
        { status: 400 },
      );
    }

    const { rawToken, tokenHash, expiresAt, expiresInMinutes } =
      generatePasswordResetToken();

    const updatedUser = await User.findByIdAndUpdate(
      userRecord._id.toString(),
      {
        $set: {
          passwordResetTokenHash: tokenHash,
          passwordResetExpiresAt: expiresAt,
        },
      },
      { returnDocument: "after" },
    );

    if (!updatedUser) {
      return NextResponse.json(
        { error: "Unable to process password reset request at this time." },
        { status: 500 },
      );
    }

    const resetUrl = buildPasswordResetUrl(rawToken);
    const emailResult = await sendPasswordResetEmail({
      email: userRecord.email,
      name: userRecord.name,
      resetUrl,
      expiresInMinutes,
    }).catch(() => ({
      success: false,
    }));

    if (!emailResult.success) {
      return NextResponse.json(
        {
          error:
            "Unable to send password reset email right now. Please try again.",
        },
        { status: 503 },
      );
    }

    return NextResponse.json(
      { message: SUCCESS_FORGOT_PASSWORD_MESSAGE },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to process password reset request at this time." },
      { status: 500 },
    );
  }
}
