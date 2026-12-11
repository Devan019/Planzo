import { NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth/password";
import { validateRegisterInput } from "@/lib/auth/validation";
import { connectToDatabase } from "@/lib/db/mongoose";
import { sendWelcomeEmail } from "@/lib/email/resend";
import { User } from "@/models/user";

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * POST /api/auth/register
 * Validates registration payload, hashes password with bcrypt, and creates a user record.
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

  const validation = validateRegisterInput(rawBody);
  if (!validation.success) {
    return NextResponse.json(
      { error: "Validation failed.", errors: validation.errors },
      { status: 400 },
    );
  }

  const { name, email, password } = validation.data;

  try {
    await connectToDatabase();

    const existingUser = await User.findOne({ email });
    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    const passwordHash = await hashPassword(password);
    const createdUser = await User.create({
      name,
      email,
      passwordHash,
      role: "user",
    });

    await sendWelcomeEmail({
      name: createdUser.name,
      email: createdUser.email,
    }).catch((emailError: unknown) => {
      console.error("[Register] Welcome email failed:", emailError);
    });

    return NextResponse.json(
      {
        user: {
          id: createdUser._id.toString(),
          name: createdUser.name,
          email: createdUser.email,
          role: createdUser.role,
        },
      },
      { status: 201 },
    );
  } catch (error: unknown) {
    if (isDuplicateKeyError(error)) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 },
      );
    }

    return NextResponse.json(
      { error: "Unable to register account at this time." },
      { status: 500 },
    );
  }
}
