import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventDetailView } from "@/components/events/event-detail-view";
import type { SerializedEvent } from "@/lib/events/serialize";

const UPCOMING_EVENT: SerializedEvent = {
  id: "6758c0010000000000000010",
  organizerId: "507f1f77bcf86cd799439011",
  categoryId: "6758c0010000000000000001",
  category: {
    id: "6758c0010000000000000001",
    name: "Technology",
    isActive: true,
  },
  title: "India Cloud & AI Summit 2026",
  description: "Full-day virtual summit.",
  eventCode: "EVT-2026-CLDAI1",
  eventType: "ONLINE",
  status: "PUBLISHED",
  visibility: "PUBLIC",
  totalSpots: 100,
  availableSpots: 5,
  amount: 500,
  currency: "INR",
  startDate: new Date(Date.now() + 7 * 86_400_000).toISOString(),
  endDate: new Date(Date.now() + 8 * 86_400_000).toISOString(),
  registrationStartDate: new Date(Date.now() - 86_400_000).toISOString(),
  registrationEndDate: new Date(Date.now() + 6 * 86_400_000).toISOString(),
  onlineMeetingUrl: "https://meet.planzo.in/cloud-ai",
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("EventDetailView & EventBookingPanel", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("displays dynamic total calculation, validates seat limits, books tickets, and shows generated ticket codes", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse({ event: UPCOMING_EVENT }))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            booking: {
              id: "6758c0020000000000000001",
              userId: "user_1",
              eventId: UPCOMING_EVENT.id,
              totalTickets: 3,
              totalAmount: 1500,
              currency: "INR",
              status: "CONFIRMED",
            },
            tickets: [
              {
                id: "tkt_1",
                bookingId: "6758c0020000000000000001",
                eventId: UPCOMING_EVENT.id,
                userId: "user_1",
                ticketCode: "TKT-2026-ABC00001",
                status: "CONFIRMED",
              },
              {
                id: "tkt_2",
                bookingId: "6758c0020000000000000001",
                eventId: UPCOMING_EVENT.id,
                userId: "user_1",
                ticketCode: "TKT-2026-ABC00002",
                status: "CONFIRMED",
              },
              {
                id: "tkt_3",
                bookingId: "6758c0020000000000000001",
                eventId: UPCOMING_EVENT.id,
                userId: "user_1",
                ticketCode: "TKT-2026-ABC00003",
                status: "CONFIRMED",
              },
            ],
            event: {
              id: UPCOMING_EVENT.id,
              availableSpots: 2,
              totalSpots: 100,
            },
          },
          201,
        ),
      );

    render(<EventDetailView eventId={UPCOMING_EVENT.id} isAuthenticated />);

    expect(
      await screen.findByRole("heading", { name: "India Cloud & AI Summit 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/5 \/ 100 spots available/i)).toBeInTheDocument();
    expect(screen.getByTestId("booking-total-amount")).toHaveTextContent("₹500");

    // Exceed available spots -> client validation blocks API call
    const quantityInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, "6");
    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    expect(
      await screen.findByText(/exceed available seats/i),
    ).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Select 3 tickets -> dynamic total updates to ₹1,500
    await user.clear(quantityInput);
    await user.type(quantityInput, "3");
    expect(screen.getByTestId("booking-total-amount")).toHaveTextContent(
      "₹1,500",
    );

    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        `/api/events/${UPCOMING_EVENT.id}/book`,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({ tickets: 3 }),
        }),
      );
    });

    expect(await screen.findByTestId("booking-confirmation")).toBeInTheDocument();
    expect(screen.getAllByText("CONFIRMED")).toHaveLength(4);
    expect(screen.getByText("TKT-2026-ABC00001")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-ABC00002")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-ABC00003")).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 100 spots available/i)).toBeInTheDocument();
  });

  it("requires authentication before booking when unauthenticated", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({ event: UPCOMING_EVENT }),
    );

    render(
      <EventDetailView eventId={UPCOMING_EVENT.id} isAuthenticated={false} />,
    );

    await screen.findByRole("heading", { name: "India Cloud & AI Summit 2026" });

    expect(
      screen.getByRole("link", { name: /sign in to book tickets/i }),
    ).toHaveAttribute("href", "/login");
    expect(
      screen.queryByRole("button", { name: /book tickets/i }),
    ).not.toBeInTheDocument();
  });

  it("displays error alert when booking API returns 409 conflict", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(jsonResponse({ event: UPCOMING_EVENT }))
      .mockResolvedValueOnce(
        jsonResponse(
          { error: "Insufficient available spots for this event." },
          409,
        ),
      );

    render(<EventDetailView eventId={UPCOMING_EVENT.id} isAuthenticated />);
    await screen.findByRole("heading", { name: "India Cloud & AI Summit 2026" });

    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    expect(
      await screen.findByText(/insufficient available spots/i),
    ).toBeInTheDocument();
  });
});
