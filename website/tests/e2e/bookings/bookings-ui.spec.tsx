import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

import { MyBookingsPageContent } from "@/app/bookings/page";
import { EventDetailPageContent } from "@/app/events/[id]/page";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Bookings & Event Booking UI pages (E2E)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mockRedirect.mockClear();
    mockGetCurrentUser.mockReset();
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("redirects unauthenticated visitors on /bookings and /events/:id to /login", async () => {
    mockGetCurrentUser.mockResolvedValue(null);

    await expect(MyBookingsPageContent()).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    await expect(
      EventDetailPageContent({
        params: Promise.resolve({ id: "6758c0010000000000000010" }),
      }),
    ).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("renders MyBookingsPageContent for authenticated users", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Aarav Sharma",
      email: "aarav@planzo.in",
      role: "user",
    });

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({
        bookings: [
          {
            id: "bk_1",
            userId: "user_1",
            eventId: "evt_1",
            totalTickets: 2,
            totalAmount: 1000,
            currency: "INR",
            status: "PENDING",
            createdAt: "2026-12-11T04:00:00.000Z",
            event: {
              id: "evt_1",
              title: "Planzo AI Summit",
              eventCode: "EVT-2026-AI01",
              eventType: "ONLINE",
              status: "PUBLISHED",
              startDate: new Date(Date.now() + 86_400_000).toISOString(),
              endDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
            },
            tickets: [
              {
                id: "tkt_1",
                bookingId: "bk_1",
                eventId: "evt_1",
                userId: "user_1",
                ticketCode: "TKT-2026-E2E001",
                status: "PENDING",
              },
            ],
          },
        ],
      }),
    );

    render(await MyBookingsPageContent());

    expect(
      await screen.findByRole("link", { name: "Planzo AI Summit" }),
    ).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-E2E001")).toBeInTheDocument();
  });

  it("renders EventDetailPageContent with Book Tickets button for authenticated users", async () => {
    mockGetCurrentUser.mockResolvedValue({
      id: "user_1",
      name: "Aarav Sharma",
      email: "aarav@planzo.in",
      role: "user",
    });

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({
        event: {
          id: "evt_1",
          organizerId: "org_1",
          categoryId: "cat_1",
          title: "Planzo AI Summit",
          description: "Conference",
          eventCode: "EVT-2026-AI01",
          eventType: "ONLINE",
          status: "PUBLISHED",
          visibility: "PUBLIC",
          totalSpots: 50,
          availableSpots: 20,
          amount: 500,
          currency: "INR",
          startDate: new Date(Date.now() + 86_400_000).toISOString(),
          endDate: new Date(Date.now() + 2 * 86_400_000).toISOString(),
          registrationStartDate: new Date(Date.now() - 86_400_000).toISOString(),
          registrationEndDate: new Date(Date.now() + 86_400_000).toISOString(),
          onlineMeetingUrl: "https://meet.planzo.in/ai",
        },
      }),
    );

    render(
      await EventDetailPageContent({
        params: Promise.resolve({ id: "evt_1" }),
      }),
    );

    const user = userEvent.setup();
    await user.click(
      await screen.findByRole("button", { name: /book tickets/i }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: /attendee details/i,
    });
    expect(within(dialog).getByLabelText(/full name/i)).toHaveValue(
      "Aarav Sharma",
    );
    expect(within(dialog).getByLabelText(/email address/i)).toHaveValue(
      "aarav@planzo.in",
    );
  });
});
