import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { mockRedirect, mockGetCurrentUser, mockRouterPush } = vi.hoisted(
  () => ({
    mockRedirect: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
    mockGetCurrentUser: vi.fn(),
    mockRouterPush: vi.fn(),
  }),
);

vi.mock("next/navigation", () => ({
  redirect: mockRedirect,
  useRouter: () => ({
    push: mockRouterPush,
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

vi.mock("@/lib/auth/session", () => ({
  getCurrentUser: mockGetCurrentUser,
}));

import { DashboardContent } from "@/components/dashboard/dashboard-content";
import { OrganizeEventsPageContent } from "@/app/organize/page";
import { EventsPageContent } from "@/app/events/page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Events UI page (E2E)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockRedirect.mockClear();
    mockGetCurrentUser.mockReset();
    globalThis.fetch = vi.fn().mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({
          categories: [
            { id: "cat_1", name: "Technology", isActive: true },
          ],
        });
      }
      if (url.startsWith("/api/events/organize")) {
        return jsonResponse({
          events: [
            {
              id: "evt_org_1",
              organizerId: "admin_1",
              categoryId: "cat_1",
              category: { id: "cat_1", name: "Technology", isActive: true },
              title: "Organizer E2E Summit",
              description: "Organizer CRM event listing.",
              eventCode: "EVT-2026-ORG001",
              eventType: "ONLINE",
              status: "DRAFT",
              visibility: "PRIVATE",
              totalSpots: 80,
              availableSpots: 80,
              amount: 25,
              currency: "INR",
              startDate: "2026-12-28T09:00:00.000Z",
              endDate: "2026-12-28T17:00:00.000Z",
              registrationStartDate: "2026-12-12T00:00:00.000Z",
              registrationEndDate: "2026-12-27T23:59:59.000Z",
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
        });
      }
      return jsonResponse({
        events: [
          {
            id: "evt_e2e_1",
            organizerId: "org_1",
            categoryId: "cat_1",
            category: { id: "cat_1", name: "Technology", isActive: true },
            title: "Planzo E2E Conference",
            description: "Verified end-to-end event listing.",
            eventCode: "E2E-2026",
            eventType: "OFFLINE",
            status: "PUBLISHED",
            visibility: "PUBLIC",
            totalSpots: 100,
            availableSpots: 75,
            amount: 40,
            currency: "INR",
            startDate: "2026-12-25T09:00:00.000Z",
            endDate: "2026-12-25T17:00:00.000Z",
            registrationStartDate: "2026-12-12T00:00:00.000Z",
            registrationEndDate: "2026-12-24T23:59:59.000Z",
            venueName: "Main Auditorium",
            city: "Pune",
            country: "India",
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
      });
    });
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
    ).toHaveAttribute("href", "/organize");
    expect(screen.getByRole("button", { name: /^edit$/i })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /^delete$/i }),
    ).toBeInTheDocument();
  });

  it("redirects admin users from DashboardContent directly to /organize", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "admin_1",
      name: "Admin User",
      email: "admin@example.com",
      role: "admin",
    });

    await expect(DashboardContent()).rejects.toThrow(
      "NEXT_REDIRECT:/organize",
    );
    expect(mockRedirect).toHaveBeenCalledWith("/organize");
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

    render(await OrganizeEventsPageContent());

    expect(
      await screen.findByRole("heading", { name: "Organizer E2E Summit" }),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("event-card-EVT-2026-ORG001"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /see all events/i }),
    ).toHaveAttribute("href", "/events");
  });
});
