import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { mockCheckDatabaseHealth } = vi.hoisted(() => ({
  mockCheckDatabaseHealth: vi.fn(),
}));

vi.mock("@/lib/db/mongoose", () => ({
  checkDatabaseHealth: mockCheckDatabaseHealth,
}));

import { GET } from "@/app/api/health/route";
import HomePage from "@/app/page";
import type { HealthCheckResponse } from "@/types/health";

describe("Health check feature (E2E)", () => {
  it("renders the Planzo landing page and serves a valid health payload", async () => {
    mockCheckDatabaseHealth.mockResolvedValue({
      status: "connected",
      readyState: 1,
      latencyMs: 3,
    });

    render(<HomePage />);
    expect(
      screen.getByRole("heading", { name: /^PLANZO$/ }),
    ).toBeInTheDocument();

    const response = await GET();
    const body = (await response.json()) as HealthCheckResponse;

    expect(response.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.checks.app).toBe("up");
    expect(body.checks.database.status).toBe("connected");
  });
});
