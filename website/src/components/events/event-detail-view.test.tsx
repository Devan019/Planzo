import { render, screen, waitFor, within } from "@testing-library/react";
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

  it("opens attendee details form when clicking Book Tickets, validates inputs, books tickets, and shows generated ticket codes", async () => {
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
                attendeeName: "John Doe",
                attendeeEmail: "john@example.com",
                attendeeContactNo: "9876543210",
              },
              {
                id: "tkt_2",
                bookingId: "6758c0020000000000000001",
                eventId: UPCOMING_EVENT.id,
                userId: "user_1",
                ticketCode: "TKT-2026-ABC00002",
                status: "CONFIRMED",
                attendeeName: "Jane Doe",
                attendeeEmail: "jane@example.com",
                attendeeContactNo: "9876543211",
              },
              {
                id: "tkt_3",
                bookingId: "6758c0020000000000000001",
                eventId: UPCOMING_EVENT.id,
                userId: "user_1",
                ticketCode: "TKT-2026-ABC00003",
                status: "CONFIRMED",
                attendeeName: "Riya Patel",
                attendeeEmail: "riya@example.com",
                attendeeContactNo: "9876543212",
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

    // Exceed available spots -> client validation blocks opening form or API call
    const quantityInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, "6");
    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    expect(
      await screen.findByText(/exceed available seats/i),
    ).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Select 3 tickets -> dynamic total updates to ₹1,500
    await user.clear(quantityInput);
    await user.type(quantityInput, "3");
    expect(screen.getByTestId("booking-total-amount")).toHaveTextContent(
      "₹1,500",
    );

    // Click Book Tickets -> opens Attendee Details modal with 3 attendee fieldsets
    await user.click(screen.getByRole("button", { name: /book tickets/i }));
    const dialog = await screen.findByRole("dialog", {
      name: /attendee details/i,
    });
    expect(
      within(dialog).getByText(/enter details for 3 tickets/i),
    ).toBeInTheDocument();

    // Submitting blank attendees shows validation errors without calling /book
    await user.click(
      within(dialog).getByRole("button", { name: /confirm & book tickets/i }),
    );
    expect(
      await within(dialog).findByRole("alert"),
    ).toHaveTextContent(/attendee #1 full name is required/i);
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Fill details for all 3 attendees
    const nameInputs = within(dialog).getAllByLabelText(/full name/i);
    const emailInputs = within(dialog).getAllByLabelText(/email address/i);
    const contactInputs = within(dialog).getAllByLabelText(/contact number/i);
    expect(nameInputs).toHaveLength(3);

    const expectedAttendees = [
      {
        name: "John Doe",
        email: "john@example.com",
        contactNo: "9876543210",
      },
      {
        name: "Jane Doe",
        email: "jane@example.com",
        contactNo: "9876543211",
      },
      {
        name: "Riya Patel",
        email: "riya@example.com",
        contactNo: "9876543212",
      },
    ];

    for (let i = 0; i < 3; i += 1) {
      await user.type(nameInputs[i], expectedAttendees[i].name);
      await user.type(emailInputs[i], expectedAttendees[i].email);
      await user.type(contactInputs[i], expectedAttendees[i].contactNo);
    }

    await user.click(
      within(dialog).getByRole("button", { name: /confirm & book tickets/i }),
    );

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        `/api/events/${UPCOMING_EVENT.id}/book`,
        expect.objectContaining({
          method: "POST",
          body: JSON.stringify({
            tickets: 3,
            attendees: expectedAttendees,
          }),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(await screen.findByTestId("booking-confirmation")).toBeInTheDocument();
    expect(screen.getAllByText("CONFIRMED")).toHaveLength(4);
    expect(screen.getByText("TKT-2026-ABC00001")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-ABC00002")).toBeInTheDocument();
    expect(screen.getByText("TKT-2026-ABC00003")).toBeInTheDocument();
    expect(screen.getByText("John Doe")).toBeInTheDocument();
    expect(screen.getByText(/2 \/ 100 spots available/i)).toBeInTheDocument();
  }, 15000);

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

  it("displays error alert inside attendee dialog when booking API returns 409 conflict", async () => {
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

    const dialog = await screen.findByRole("dialog", {
      name: /attendee details/i,
    });
    await user.type(within(dialog).getByLabelText(/full name/i), "John Doe");
    await user.type(
      within(dialog).getByLabelText(/email address/i),
      "john@example.com",
    );
    await user.type(
      within(dialog).getByLabelText(/contact number/i),
      "9876543210",
    );
    await user.click(
      within(dialog).getByRole("button", { name: /confirm & book tickets/i }),
    );

    expect(
      await within(dialog).findByText(/insufficient available spots/i),
    ).toBeInTheDocument();
  });

  it("prefills first attendee name and email from defaultAttendee while leaving remaining fields empty", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({ event: UPCOMING_EVENT }),
    );

    render(
      <EventDetailView
        eventId={UPCOMING_EVENT.id}
        isAuthenticated
        defaultAttendee={{ name: "Aarav Sharma", email: "aarav@planzo.in" }}
      />,
    );

    await screen.findByRole("heading", { name: "India Cloud & AI Summit 2026" });

    const quantityInput = screen.getByLabelText(/number of tickets/i);
    await user.clear(quantityInput);
    await user.type(quantityInput, "2");
    await user.click(screen.getByRole("button", { name: /book tickets/i }));

    const dialog = await screen.findByRole("dialog", {
      name: /attendee details/i,
    });
    const nameInputs = within(dialog).getAllByLabelText(/full name/i);
    const emailInputs = within(dialog).getAllByLabelText(/email address/i);
    const contactInputs = within(dialog).getAllByLabelText(/contact number/i);

    expect(nameInputs[0]).toHaveValue("Aarav Sharma");
    expect(emailInputs[0]).toHaveValue("aarav@planzo.in");
    expect(contactInputs[0]).toHaveValue("");

    expect(nameInputs[1]).toHaveValue("");
    expect(emailInputs[1]).toHaveValue("");
    expect(contactInputs[1]).toHaveValue("");
  });

  it("hides online meeting link and prevents booking for CANCELLED events", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({
        event: {
          ...UPCOMING_EVENT,
          status: "CANCELLED",
        },
      }),
    );

    render(<EventDetailView eventId={UPCOMING_EVENT.id} isAuthenticated />);

    await screen.findByRole("heading", { name: "India Cloud & AI Summit 2026" });
    expect(
      screen.queryByRole("link", { name: UPCOMING_EVENT.onlineMeetingUrl }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/meeting link unavailable — this event has been cancelled/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /book tickets/i }),
    ).not.toBeInTheDocument();
  });
});
