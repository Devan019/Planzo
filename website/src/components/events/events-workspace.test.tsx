import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventsWorkspace } from "@/components/events/events-workspace";
import type { SerializedEvent } from "@/lib/events/serialize";

const SAMPLE_EVENTS: SerializedEvent[] = [
  {
    id: "6758c0010000000000000010",
    organizerId: "507f1f77bcf86cd799439011",
    title: "Planzo Winter Summit",
    description: "Engineering keynote and workshops.",
    totalSpots: 120,
    availableSpots: 45,
    amount: 75,
    eventCode: "WINTER-2026",
    status: "PUBLISHED",
    startDate: "2026-12-25T09:00:00.000Z",
    endDate: "2026-12-25T17:00:00.000Z",
  },
  {
    id: "6758c0010000000000000011",
    organizerId: "507f1f77bcf86cd799439011",
    title: "Community Open Meetup",
    description: "Free community networking session.",
    totalSpots: 50,
    availableSpots: 0,
    amount: 0,
    eventCode: "MEETUP-FREE",
    status: "PUBLISHED",
    startDate: "2026-12-28T18:00:00.000Z",
    endDate: "2026-12-28T20:00:00.000Z",
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("EventsWorkspace", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("displays loading state then renders upcoming published events without admin controls for regular users", async () => {
    vi.mocked(globalThis.fetch).mockResolvedValueOnce(
      jsonResponse({
        events: SAMPLE_EVENTS,
        pagination: {
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      }),
    );

    render(<EventsWorkspace userRole="user" />);

    expect(
      screen.getByRole("status", { name: /loading events/i }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole("heading", { name: "Planzo Winter Summit" }),
    ).toBeInTheDocument();
    expect(screen.getByText("$75")).toBeInTheDocument();
    expect(screen.getByText("45 / 120 spots")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("0 / 50 spots")).toBeInTheDocument();

    // Ensure no MongoDB ObjectIds are rendered on the frontend
    expect(
      screen.queryByText(/6758c0010000000000000010/i),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/507f1f77bcf86cd799439011/i),
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole("button", { name: /create event/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: /organize my events/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^edit$/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /^delete$/i }),
    ).not.toBeInTheDocument();
  });

  it("displays empty state when no upcoming events exist and error state with retry on failure", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({ error: "Database temporarily unavailable." }, 500),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [],
          pagination: {
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      );

    render(<EventsWorkspace userRole="user" />);

    expect(
      await screen.findByText(/database temporarily unavailable/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByRole("heading", {
        name: /no upcoming published events/i,
      }),
    ).toBeInTheDocument();
  });

  it("supports searching with filters, client-side validation, pagination, and resetting filters", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          events: SAMPLE_EVENTS,
          pagination: {
            page: 1,
            limit: 10,
            total: 12,
            totalPages: 2,
            hasNextPage: true,
            hasPrevPage: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [SAMPLE_EVENTS[0]],
          pagination: {
            page: 1,
            limit: 10,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: SAMPLE_EVENTS,
          pagination: {
            page: 2,
            limit: 10,
            total: 12,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
          },
        }),
      );

    render(<EventsWorkspace userRole="user" />);
    await screen.findByText("Planzo Winter Summit");

    // Client-side validation: minPrice > maxPrice
    await user.type(screen.getByLabelText(/min price/i), "100");
    await user.type(screen.getByLabelText(/max price/i), "20");
    await user.click(screen.getByRole("button", { name: /search events/i }));

    expect(
      screen.getByText(/maximum price must be greater than or equal/i),
    ).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    // Fix price range and search by name
    await user.clear(screen.getByLabelText(/min price/i));
    await user.clear(screen.getByLabelText(/max price/i));
    await user.type(screen.getByLabelText(/event name/i), "Winter");
    await user.type(screen.getByLabelText(/min price/i), "10");
    await user.type(screen.getByLabelText(/max price/i), "100");
    await user.click(screen.getByRole("button", { name: /search events/i }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          "/api/events/search?name=Winter&minPrice=10&maxPrice=100",
        ),
        { method: "GET" },
      );
    });

    // Reset filters and advance to page 2
    await user.click(screen.getByRole("button", { name: /^reset$/i }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenLastCalledWith(
        "/api/events?page=1&limit=10",
        { method: "GET" },
      );
    });
  });

  it("paginates through results when Next and Previous are clicked", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          events: [SAMPLE_EVENTS[0]],
          pagination: {
            page: 1,
            limit: 10,
            total: 15,
            totalPages: 2,
            hasNextPage: true,
            hasPrevPage: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [SAMPLE_EVENTS[1]],
          pagination: {
            page: 2,
            limit: 10,
            total: 15,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
          },
        }),
      );

    render(<EventsWorkspace userRole="user" />);
    await screen.findByText("Planzo Winter Summit");

    const prevButton = screen.getByRole("button", { name: /previous/i });
    const nextButton = screen.getByRole("button", { name: /next/i });
    expect(prevButton).toBeDisabled();
    expect(nextButton).toBeEnabled();

    await user.click(nextButton);

    expect(
      await screen.findByText("Community Open Meetup"),
    ).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenLastCalledWith(
      "/api/events?page=2&limit=10",
      { method: "GET" },
    );
  });

  it("allows admins to create an event, shows validation/backend errors, and renders success state", async () => {
    const user = userEvent.setup();

    const createdDraft: SerializedEvent = {
      id: "6758c0010000000000000099",
      organizerId: "507f1f77bcf86cd799439011",
      title: "Admin Created Conference",
      description: "Conference description",
      totalSpots: 80,
      availableSpots: 80,
      amount: 50,
      eventCode: "EVT-2026-A8K92F",
      status: "DRAFT",
      startDate: "2026-12-29T09:00:00.000Z",
      endDate: "2026-12-29T17:00:00.000Z",
    };

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          events: SAMPLE_EVENTS,
          pagination: {
            page: 1,
            limit: 10,
            total: 2,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: "An event with this eventCode already exists." },
          409,
        ),
      )
      .mockResolvedValueOnce(jsonResponse({ event: createdDraft }, 201))
      .mockResolvedValueOnce(
        jsonResponse({
          events: SAMPLE_EVENTS,
          pagination: {
            page: 1,
            limit: 10,
            total: 2,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      );

    render(<EventsWorkspace userRole="admin" />);
    await screen.findByText("Planzo Winter Summit");

    expect(
      screen.getByRole("link", { name: /organize my events/i }),
    ).toHaveAttribute("href", "/events/organize");

    await user.click(screen.getByRole("button", { name: /create event/i }));
    const dialog = screen.getByRole("dialog");

    // Organizer ID and Event Code are not shown on the client before event creation
    expect(
      within(dialog).queryByLabelText(/organizer id/i),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText(/event code/i),
    ).not.toBeInTheDocument();

    // Client-side validation prevents submit when required fields are empty
    await user.click(
      within(dialog).getByRole("button", { name: /create event/i }),
    );
    expect(within(dialog).getByRole("alert")).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    await user.type(
      within(dialog).getByLabelText(/^title$/i),
      "Admin Created Conference",
    );
    await user.type(
      within(dialog).getByLabelText(/description/i),
      "Conference description",
    );
    await user.type(within(dialog).getByLabelText(/total spots/i), "80");
    await user.clear(within(dialog).getByLabelText(/amount/i));
    await user.type(within(dialog).getByLabelText(/amount/i), "50");
    await user.type(
      within(dialog).getByLabelText(/start date/i),
      "2026-12-29T09:00",
    );
    await user.type(
      within(dialog).getByLabelText(/end date/i),
      "2026-12-29T17:00",
    );

    // First submit triggers 409 backend error
    await user.click(
      within(dialog).getByRole("button", { name: /create event/i }),
    );
    expect(
      await within(dialog).findByText(
        /an event with this eventCode already exists/i,
      ),
    ).toBeInTheDocument();

    // Retry succeeds with 201 and displays backend-generated eventCode
    await user.click(
      within(dialog).getByRole("button", { name: /create event/i }),
    );
    expect(
      await screen.findByText(/EVT-2026-A8K92F.*created in DRAFT status/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /edit \/ publish draft/i }),
    ).toBeInTheDocument();

    const postCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(([url, init]) => url === "/api/events" && init?.method === "POST");
    const sentPayload = JSON.parse(String(postCall?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(sentPayload.eventCode).toBeUndefined();
    expect(sentPayload.organizerId).toBeUndefined();
  });

  it("allows admins to edit and delete events with confirmation", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          events: [SAMPLE_EVENTS[0]],
          pagination: {
            page: 1,
            limit: 10,
            total: 1,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          event: {
            ...SAMPLE_EVENTS[0],
            title: "Planzo Winter Summit Edited",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [
            {
              ...SAMPLE_EVENTS[0],
              title: "Planzo Winter Summit Edited",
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
      )
      .mockResolvedValueOnce(
        jsonResponse({
          message: "Event deleted successfully.",
          event: {
            ...SAMPLE_EVENTS[0],
            title: "Planzo Winter Summit Edited",
          },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [],
          pagination: {
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
        }),
      );

    render(<EventsWorkspace userRole="admin" />);
    await screen.findByText("Planzo Winter Summit");

    // Edit flow
    const card = screen.getByTestId(`event-card-${SAMPLE_EVENTS[0].eventCode}`);
    await user.click(within(card).getByRole("button", { name: /^edit$/i }));

    const editDialog = screen.getByRole("dialog");
    const titleInput = within(editDialog).getByLabelText(/^title$/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Planzo Winter Summit Edited");
    await user.click(
      within(editDialog).getByRole("button", { name: /save changes/i }),
    );

    expect(
      await screen.findByText(/Planzo Winter Summit Edited.*updated/i),
    ).toBeInTheDocument();

    // Delete confirmation flow: cancel first, then confirm
    const updatedCard = screen.getByTestId(
      `event-card-${SAMPLE_EVENTS[0].eventCode}`,
    );
    await user.click(
      within(updatedCard).getByRole("button", { name: /^delete$/i }),
    );

    const deleteDialog = screen.getByRole("dialog");
    expect(
      within(deleteDialog).getByText(/permanently delete/i),
    ).toBeInTheDocument();

    await user.click(
      within(deleteDialog).getByRole("button", { name: /cancel/i }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    await user.click(
      within(updatedCard).getByRole("button", { name: /^delete$/i }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /confirm delete/i,
      }),
    );

    expect(
      await screen.findByText(/Planzo Winter Summit Edited.*deleted/i),
    ).toBeInTheDocument();
  });
});
