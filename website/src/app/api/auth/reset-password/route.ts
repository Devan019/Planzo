import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { hashPasswordResetToken } from "@/lib/auth/password-reset";
import { validateResetPasswordInput } from "@/lib/auth/validation";
import { connectToDatabase } from "@/lib/db/mongoose";
import { User } from "@/models/user";

/**
 * POST /api/auth/reset-password
 * Atomically validates a single-use reset token hash and expiration, updates the user's
 * bcrypt password hash, records passwordChangedAt for session invalidation, and clears the token.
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

  const validation = validateResetPasswordInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { token, password } = validation.data;

  try {
    await connectToDatabase();

    const tokenHash = hashPasswordResetToken(token);
    const newPasswordHash = await hashPassword(password);
    const now = new Date();

    const updatedUser = await User.findOneAndUpdate(
      {
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: now },
        isActive: { $ne: false },
      },
      {
        $set: {
          passwordHash: newPasswordHash,
          passwordChangedAt: now,
        },
        $unset: {
          passwordResetTokenHash: 1,
          passwordResetExpiresAt: 1,
        },
      },
      { returnDocument: "after" },
    );

    if (!updatedUser) {
      // Opportunistically clean up an expired token if present.
      if (typeof User.updateOne === "function") {
        await User.updateOne(
          {
            passwordResetTokenHash: tokenHash,
            passwordResetExpiresAt: { $lte: now },
          },
          {
            $unset: {
              passwordResetTokenHash: 1,
              passwordResetExpiresAt: 1,
            },
          },
        ).catch(() => {});
      }

      return NextResponse.json(
        { error: "Invalid or expired password reset token." },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { message: "Password has been reset successfully." },
      { status: 200 },
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to reset password at this time." },
      { status: 500 },
    );
  }
}
