import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import {
  ForbiddenError,
  requireAdmin,
  UnauthorizedError,
} from "@/lib/auth/session";
import { completeExpiredPublishedEvents } from "@/lib/events/completion-job";

function matchesBearerSecret(authHeader: string | null, secret: string): boolean {
  if (!authHeader) return false;
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;

  const provided = authHeader.slice(prefix.length).trim();
  const providedBuf = Buffer.from(provided, "utf8");
  const secretBuf = Buffer.from(secret, "utf8");

  if (providedBuf.length !== secretBuf.length) {
    return false;
  }

  return timingSafeEqual(providedBuf, secretBuf);
}

async function authorizeCronRequest(
  request: Request,
): Promise<NextResponse | null> {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const isAuthorized = matchesBearerSecret(
      request.headers.get("authorization"),
      cronSecret,
    );
    if (!isAuthorized) {
      return NextResponse.json(
        { error: "Unauthorized: Invalid cron secret." },
        { status: 401 },
      );
    }
    return null;
  }

  try {
    await requireAdmin();
    return null;
  } catch (error: unknown) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: error.message }, { status: 401 });
    }
    if (error instanceof ForbiddenError) {
      return NextResponse.json({ error: error.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: "Unable to verify authorization at this time." },
      { status: 500 },
    );
  }
}

async function handleCompleteEvents(request: Request): Promise<NextResponse> {
  const authError = await authorizeCronRequest(request);
  if (authError) {
    return authError;
  }

  try {
    const result = await completeExpiredPublishedEvents(new Date());
    return NextResponse.json(result, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Unable to run event completion job at this time." },
      { status: 500 },
    );
  }
}

/**
 * GET /api/cron/complete-events
 * Idempotently transitions expired PUBLISHED events to COMPLETED.
 */
export async function GET(request: Request): Promise<NextResponse> {
  return handleCompleteEvents(request);
}

/**
 * POST /api/cron/complete-events
 * Idempotently transitions expired PUBLISHED events to COMPLETED.
 */
export async function POST(request: Request): Promise<NextResponse> {
  return handleCompleteEvents(request);
}
