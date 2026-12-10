import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRedirect, mockGetCurrentUser } = vi.hoisted(() => ({
  mockRedirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  mockGetCurrentUser: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { OrganizeEventsPageContent } from "@/app/events/organize/page";
import { EventsPageContent } from "@/app/events/page";

describe("Events UI page (E2E)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockRedirect.mockClear();
    mockGetCurrentUser.mockReset();
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          events: [
            {
              id: "evt_e2e_1",
              organizerId: "org_1",
              title: "Planzo E2E Conference",
              description: "Verified end-to-end event listing.",
              totalSpots: 100,
              availableSpots: 75,
              amount: 40,
              eventCode: "E2E-2026",
              status: "PUBLISHED",
              startDate: "2026-12-25T09:00:00.000Z",
              endDate: "2026-12-25T17:00:00.000Z",
            },
          ],
          pagination: {
            page: 1,
            limit: 10,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200 },
      ),
    );
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("redirects unauthenticated visitors to /login", async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    await expect(EventsPageContent()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mockRedirect).toHaveBeenCalledWith("/login");
  });

  it("renders events listing without admin actions for standard users", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Alex Rivera",
      email: "alex@example.com",
      role: "user",
    });

    render(await EventsPageContent());

    expect(
      await screen.findByRole("heading", { name: "Planzo E2E Conference" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /create event/i }),
    ).not.toBeInTheDocument();
  });

  it("renders events listing with admin controls for admin users", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "admin_1",
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
    });

    render(await EventsPageContent());

    expect(
      await screen.findByRole("heading", { name: "Planzo E2E Conference" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /create event/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /organize my events/i }),
    ).toHaveAttribute("href", "/events/organize");
    expect(screen.getByRole("button", { name: /^edit$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^delete$/i }),
    ).toBeInTheDocument();
  });

  it("redirects admin users from DashboardContent directly to /events/organize", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "admin_1",
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
    });

    await expect(DashboardContent()).rejects.toThrow(
      "NEXT_REDIRECT:/events/organize",
    );
    expect(mockRedirect).toHaveBeenCalledWith("/events/organize");
  });

  it("redirects non-admin users away from OrganizeEventsPageContent to /events and unauthenticated users to /login", async () => {
    mockGetCurrentUser.mockResolvedValue(null);
    await expect(OrganizeEventsPageContent()).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );

    mockGetCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Alex Rivera",
      email: "alex@example.com",
      role: "user",
    });
    await expect(OrganizeEventsPageContent()).rejects.toThrow(
      "NEXT_REDIRECT:/events",
    );
  });

  it("renders OrganizeEventsPageContent for authenticated admin users with See All Events link", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "admin_1",
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
    });

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          events: [
            {
              id: "evt_org_1",
              organizerId: "admin_1",
              title: "Organizer E2E Summit",
              description: "Organizer CRM event listing.",
              totalSpots: 80,
              availableSpots: 80,
              amount: 25,
              eventCode: "EVT-2026-ORG001",
              status: "DRAFT",
              startDate: "2026-12-28T09:00:00.000Z",
              endDate: "2026-12-28T17:00:00.000Z",
            },
          ],
          pagination: {
            page: 1,
            limit: 10,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
        { status: 200 },
      ),
    );

    render(await OrganizeEventsPageContent());

    expect(
      await screen.findByRole("heading", { name: "Organizer E2E Summit" }),
    ).toBeInTheDocument();
    expect(screen.getByText("EVT-2026-ORG001")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /see all events/i }),
    ).toHaveAttribute("href", "/events");
  });
});
