import { NextResponse } from "next/server";
import { checkDatabaseHealth } from "@/lib/db/mongoose";
import type { HealthCheckResponse } from "@/types/health";

/**
 * GET /api/health
 * Verifies application availability and MongoDB connectivity.
 */
export async function GET(): Promise<NextResponse<HealthCheckResponse>> {
  const database = await checkDatabaseHealth();
  const isHealthy = database.status === "connected";

  const payload: HealthCheckResponse = {
    status: isHealthy ? "ok" : "degraded",
    service: "event-management-system",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
    checks: {
      app: "up",
      database,
    },
  };

  return NextResponse.json(payload, {
    status: isHealthy ? 200 : 503,
    headers: {
      "Cache-Control": "no-store, max-age=0",
    },
  });
}
