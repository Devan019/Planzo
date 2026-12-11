import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyBookingsWorkspace } from "@/components/bookings/my-bookings-workspace";
import type { SerializedBookingWithDetails } from "@/lib/events/serialize";

const CURRENT_USER_ID = "6758c0010000000000000101";

const SAMPLE_BOOKINGS: SerializedBookingWithDetails[] = [
  {
    id: "6758c0020000000000000001",
    userId: CURRENT_USER_ID,
    eventId: "evt_1",
    totalTickets: 2,
    totalAmount: 1598,
    currency: "INR",
    status: "CONFIRMED",
    createdAt: "2026-12-11T04:00:00.000Z",
    event: {
      id: "evt_1",
      title: "Bengaluru Design Workshop",
      eventCode: "EVT-2026-BLRDS1",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      startDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 8 * 86_400_000).toISOString(),
      bannerImage: "/banners/workshop-studio.svg",
    },
    tickets: [
      {
        id: "tkt_1",
        bookingId: "6758c0020000000000000001",
        eventId: "evt_1",
        userId: CURRENT_USER_ID,
        ticketCode: "TKT-2026-CONF0001",
        status: "CONFIRMED",
        attendeeName: "John Doe",
        attendeeEmail: "john@example.com",
        attendeeContactNo: "9876543210",
      },
      {
        id: "tkt_2",
        bookingId: "6758c0020000000000000001",
        eventId: "evt_1",
        userId: CURRENT_USER_ID,
        ticketCode: "TKT-2026-CONF0002",
        status: "CONFIRMED",
      },
    ],
  },
  {
    id: "6758c0020000000000000002",
    userId: CURRENT_USER_ID,
    eventId: "evt_2",
    totalTickets: 1,
    totalAmount: 499,
    currency: "INR",
    status: "EXPIRED",
    createdAt: "2026-12-10T04:00:00.000Z",
    event: {
      id: "evt_2",
      title: "Expired Pass Event",
      eventCode: "EVT-2026-EXP002",
      eventType: "ONLINE",
      status: "PUBLISHED",
      startDate: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      endDate: new Date(Date.now() + 11 * 86_400_000).toISOString(),
    },
    tickets: [
      {
        id: "tkt_3",
        bookingId: "6758c0020000000000000002",
        eventId: "evt_2",
        userId: CURRENT_USER_ID,
        ticketCode: "TKT-2026-EXP00001",
        status: "EXPIRED",
      },
    ],
  },
  {
    id: "6758c0020000000000000003",
    userId: CURRENT_USER_ID,
    eventId: "evt_3",
    totalTickets: 1,
    totalAmount: 999,
    currency: "INR",
    status: "PENDING",
    createdAt: "2026-12-09T04:00:00.000Z",
    event: {
      id: "evt_3",
      title: "Already Started Summit",
      eventCode: "EVT-2026-STR003",
      eventType: "ONLINE",
      status: "PUBLISHED",
      startDate: new Date(Date.now() - 3_600_000).toISOString(),
      endDate: new Date(Date.now() + 3_600_000).toISOString(),
    },
    tickets: [
      {
        id: "tkt_4",
        bookingId: "6758c0020000000000000003",
        eventId: "evt_3",
        userId: CURRENT_USER_ID,
        ticketCode: "TKT-2026-STR00001",
        status: "PENDING",
      },
    ],
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("MyBookingsWorkspace", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("displays loading, error+retry, and empty states cleanly", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({ error: "Bookings service unavailable." }, 500),
      )
      .mockResolvedValueOnce(jsonResponse({ bookings: [] }));

    render(<MyBookingsWorkspace currentUserId={CURRENT_USER_ID} />);

    expect(
      screen.getByRole("status", { name: /loading your bookings/i }),
    ).toBeInTheDocument();

    expect(
      await screen.findByText(/bookings service unavailable/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByRole("heading", { name: /no bookings yet/i }),
    ).toBeInTheDocument();
  });

  it("renders bookings, ticket codes, eligibility rules, and updates UI on cancellation without page reload", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse({ bookings: SAMPLE_BOOKINGS }))
      .mockResolvedValueOnce(
        jsonResponse({
          message: "Booking cancelled successfully.",
          restoredSeats: 2,
          booking: {
            ...SAMPLE_BOOKINGS[0],
            status: "CANCELLED",
          },
          event: {
            id: "evt_1",
            availableSpots: 22,
            totalSpots: 80,
          },
        }),
      );

    render(<MyBookingsWorkspace currentUserId={CURRENT_USER_ID} />);

    expect(
      await screen.findByRole("link", { name: "Bengaluru Design Workshop" }),
    ).toBeInTheDocument();

    // Banner image and booking details displayed
    expect(
      screen.getByAltText("Bengaluru Design Workshop banner"),
    ).toHaveAttribute("src", "/banners/workshop-studio.svg");
    expect(screen.getByText("₹1,598")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-CONF0001")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-CONF0002")).toBeInTheDocument();
    expect(screen.getByText("John Doe")).toBeInTheDocument();

    // EXPIRED booking has no Cancel Booking button
    const expiredCard = screen.getByTestId(
      "booking-card-6758c0020000000000000002",
    );
    expect(
      within(expiredCard).queryByRole("button", { name: /cancel booking/i }),
    ).not.toBeInTheDocument();

    // Started event booking has no Cancel Booking button
    const startedCard = screen.getByTestId(
      "booking-card-6758c0020000000000000003",
    );
    expect(
      within(startedCard).queryByRole("button", { name: /cancel booking/i }),
    ).not.toBeInTheDocument();

    // Eligible booking opens confirmation dialog and cancels without page reload
    const eligibleCard = screen.getByTestId(
      "booking-card-6758c0020000000000000001",
    );
    await user.click(
      within(eligibleCard).getByRole("button", { name: /cancel booking/i }),
    );

    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText(/cancel your booking/i),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole("button", { name: /confirm cancellation/i }),
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/bookings/6758c0020000000000000001/cancel",
        { method: "POST" },
      );
    });

    expect(
      await screen.findByText(/cancelled successfully \(2 seat\(s\) restored\)/i),
    ).toBeInTheDocument();

    const updatedCard = screen.getByTestId(
      "booking-card-6758c0020000000000000001",
    );
    expect(
      within(updatedCard).queryByRole("button", { name: /cancel booking/i }),
    ).not.toBeInTheDocument();
    expect(
      within(updatedCard).getAllByText("CANCELLED").length,
    ).toBeGreaterThanOrEqual(3);
  });
});
