import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EventsWorkspace } from "@/components/events/events-workspace";
import type {
  SerializedEvent,
  SerializedEventCategory,
} from "@/lib/events/serialize";

const SAMPLE_CATEGORIES: SerializedEventCategory[] = [
  {
    id: "6758c0010000000000000001",
    name: "Technology",
    description: "Tech conferences",
    isActive: true,
  },
  {
    id: "6758c0010000000000000002",
    name: "Community",
    description: "Community meetups",
    isActive: true,
  },
];

const SAMPLE_EVENTS: SerializedEvent[] = [
  {
    id: "6758c0010000000000000010",
    organizerId: "507f1f77bcf86cd799439011",
    categoryId: "6758c0010000000000000001",
    category: {
      id: "6758c0010000000000000001",
      name: "Technology",
      isActive: true,
    },
    title: "Planzo Winter Summit",
    description: "Engineering keynote and workshops.",
    eventCode: "WINTER-2026",
    eventType: "OFFLINE",
    status: "PUBLISHED",
    visibility: "PUBLIC",
    totalSpots: 120,
    availableSpots: 45,
    amount: 75,
    currency: "INR",
    startDate: "2026-12-25T09:00:00.000Z",
    endDate: "2026-12-25T17:00:00.000Z",
    registrationStartDate: "2026-12-12T00:00:00.000Z",
    registrationEndDate: "2026-12-24T23:59:59.000Z",
    venueName: "Convention Center",
    venueAddress: "123 Main St",
    city: "Bengaluru",
    state: "Karnataka",
    country: "India",
    postalCode: "560001",
    bannerImage: "https://example.com/banner.jpg",
  },
  {
    id: "6758c0010000000000000011",
    organizerId: "507f1f77bcf86cd799439011",
    categoryId: "6758c0010000000000000002",
    category: {
      id: "6758c0010000000000000002",
      name: "Community",
      isActive: true,
    },
    title: "Community Open Meetup",
    description: "Free community networking session.",
    eventCode: "MEETUP-FREE",
    eventType: "ONLINE",
    status: "PUBLISHED",
    visibility: "PUBLIC",
    totalSpots: 50,
    availableSpots: 0,
    amount: 0,
    currency: "INR",
    startDate: "2026-12-28T18:00:00.000Z",
    endDate: "2026-12-28T20:00:00.000Z",
    registrationStartDate: "2026-12-12T00:00:00.000Z",
    registrationEndDate: "2026-12-27T23:59:59.000Z",
    onlineMeetingUrl: "https://meet.planzo.test/meetup",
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

  it("displays loading state then renders upcoming published public events with banner, category, type, venue, and price", async () => {
    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      return jsonResponse({
        events: SAMPLE_EVENTS,
        pagination: {
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    });

    render(<EventsWorkspace userRole="user" />);

    expect(
      screen.getByRole("status", { name: /loading events/i }),
    ).toBeInTheDocument();

    expect(
      await screen.findByRole("heading", { name: "Planzo Winter Summit" }),
    ).toBeInTheDocument();
    expect(screen.getByAltText("Planzo Winter Summit banner")).toHaveAttribute(
      "src",
      "https://example.com/banner.jpg",
    );
    expect(screen.getByText("₹75")).toBeInTheDocument();
    expect(screen.getByText("45 / 120 spots")).toBeInTheDocument();
    expect(
      screen.getByText("Convention Center, Bengaluru, India"),
    ).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
    expect(screen.getByText("Online Event")).toBeInTheDocument();
    expect(screen.getByText("0 / 50 spots")).toBeInTheDocument();

    // Ensure no MongoDB ObjectIds are rendered in visible text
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
      screen.queryByRole("button", { name: /^edit$/i }),
    ).not.toBeInTheDocument();
  });

  it("displays error state with retry and empty state cleanly", async () => {
    const user = userEvent.setup();
    let eventsAttempt = 0;

    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      eventsAttempt += 1;
      if (eventsAttempt === 1) {
        return jsonResponse(
          { error: "Database temporarily unavailable." },
          500,
        );
      }
      return jsonResponse({
        events: [],
        pagination: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    });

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

  it("supports searching with category, eventType, venue, price, and resetting filters", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      if (url.startsWith("/api/events/search")) {
        return jsonResponse({
          events: [SAMPLE_EVENTS[0]],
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
        events: SAMPLE_EVENTS,
        pagination: {
          page: 1,
          limit: 10,
          total: 12,
          totalPages: 2,
          hasNextPage: true,
          hasPrevPage: false,
        },
      });
    });

    render(<EventsWorkspace userRole="user" />);
    await screen.findByText("Planzo Winter Summit");

    // Client-side validation: minPrice > maxPrice
    await user.type(screen.getByLabelText(/min price/i), "100");
    await user.type(screen.getByLabelText(/max price/i), "20");
    await user.click(screen.getByRole("button", { name: /search events/i }));

    expect(
      screen.getByText(/maximum price must be greater than or equal/i),
    ).toBeInTheDocument();

    // Fix filters and search by category, eventType, venue, name, and price
    await user.clear(screen.getByLabelText(/min price/i));
    await user.clear(screen.getByLabelText(/max price/i));
    await user.type(screen.getByLabelText(/event name/i), "Winter");
    await user.selectOptions(
      screen.getByLabelText(/^category$/i),
      "6758c0010000000000000001",
    );
    await user.selectOptions(screen.getByLabelText(/event type/i), "OFFLINE");
    await user.type(screen.getByLabelText(/venue \/ city/i), "Bengaluru");
    await user.type(screen.getByLabelText(/min price/i), "10");
    await user.type(screen.getByLabelText(/max price/i), "100");
    await user.click(screen.getByRole("button", { name: /search events/i }));

    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        expect.stringContaining(
          "/api/events/search?name=Winter&category=6758c0010000000000000001&eventType=OFFLINE&venue=Bengaluru&minPrice=10&maxPrice=100",
        ),
        { method: "GET" },
      );
    });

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

    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      if (url.includes("page=2")) {
        return jsonResponse({
          events: [SAMPLE_EVENTS[1]],
          pagination: {
            page: 2,
            limit: 10,
            total: 15,
            totalPages: 2,
            hasNextPage: false,
            hasPrevPage: true,
          },
        });
      }
      return jsonResponse({
        events: [SAMPLE_EVENTS[0]],
        pagination: {
          page: 1,
          limit: 10,
          total: 15,
          totalPages: 2,
          hasNextPage: true,
          hasPrevPage: false,
        },
      });
    });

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

  it("allows admins to create an event with conditional fields without exposing id, organizerId, or eventCode inputs", async () => {
    const user = userEvent.setup();
    let postCount = 0;

    const createdDraft: SerializedEvent = {
      ...SAMPLE_EVENTS[1],
      id: "6758c0010000000000000099",
      title: "Admin Online Workshop",
      eventCode: "EVT-2026-A8K92F",
      status: "DRAFT",
    };

    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      if (url === "/api/events" && init?.method === "POST") {
        postCount += 1;
        if (postCount === 1) {
          return jsonResponse(
            { error: "An event with this eventCode already exists." },
            409,
          );
        }
        return jsonResponse({ event: createdDraft }, 201);
      }
      return jsonResponse({
        events: SAMPLE_EVENTS,
        pagination: {
          page: 1,
          limit: 10,
          total: 2,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    });

    render(<EventsWorkspace userRole="admin" />);
    await screen.findByText("Planzo Winter Summit");

    await user.click(screen.getByRole("button", { name: /create event/i }));
    const dialog = screen.getByRole("dialog");

    // id, organizerId, and eventCode must not be exposed as editable fields
    expect(
      within(dialog).queryByLabelText(/organizer id/i),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).queryByLabelText(/event code/i),
    ).not.toBeInTheDocument();

    const currencySelect = within(dialog).getByLabelText(
      /currency/i,
    ) as HTMLSelectElement;
    expect(currencySelect).toBeDisabled();
    expect(currencySelect.value).toBe("INR");
    expect(currencySelect.options).toHaveLength(1);

    // Validation alert on empty submit
    await user.click(
      within(dialog).getByRole("button", { name: /create event/i }),
    );
    expect(within(dialog).getByRole("alert")).toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/^title$/i),
      "Admin Online Workshop",
    );
    await user.selectOptions(
      within(dialog).getByLabelText(/^category$/i),
      "6758c0010000000000000001",
    );
    // Switch from OFFLINE (default) to ONLINE -> venue fields hide, onlineMeetingUrl appears
    expect(
      within(dialog).getByLabelText(/venue name/i),
    ).toBeInTheDocument();
    await user.selectOptions(
      within(dialog).getByLabelText(/event type/i),
      "ONLINE",
    );
    expect(
      within(dialog).queryByLabelText(/venue name/i),
    ).not.toBeInTheDocument();

    await user.type(
      within(dialog).getByLabelText(/online meeting url/i),
      "https://meet.planzo.test/workshop",
    );
    await user.type(
      within(dialog).getByLabelText(/^description$/i),
      "Online session description",
    );
    await user.type(within(dialog).getByLabelText(/total spots/i), "80");
    await user.clear(within(dialog).getByLabelText(/ticket price/i));
    await user.type(within(dialog).getByLabelText(/ticket price/i), "50");
    await user.type(
      within(dialog).getByLabelText(/^start date$/i),
      "2026-12-29T09:00",
    );
    await user.type(
      within(dialog).getByLabelText(/^end date$/i),
      "2026-12-29T17:00",
    );
    await user.type(
      within(dialog).getByLabelText(/registration start date/i),
      "2026-12-12T00:00",
    );
    await user.type(
      within(dialog).getByLabelText(/registration end date/i),
      "2026-12-28T23:59",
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

    // Retry succeeds with 201
    await user.click(
      within(dialog).getByRole("button", { name: /create event/i }),
    );
    expect(
      await screen.findByText(/EVT-2026-A8K92F.*created in DRAFT status/i),
    ).toBeInTheDocument();

    const postCall = vi
      .mocked(globalThis.fetch)
      .mock.calls.find(
        ([url, init]) => url === "/api/events" && init?.method === "POST",
      );
    const sentPayload = JSON.parse(String(postCall?.[1]?.body)) as Record<
      string,
      unknown
    >;
    expect(sentPayload.eventCode).toBeUndefined();
    expect(sentPayload.organizerId).toBeUndefined();
    expect(sentPayload.eventType).toBe("ONLINE");
    expect(sentPayload.currency).toBe("INR");
  }, 15000);

  it("allows admins to edit and delete events with confirmation", async () => {
    const user = userEvent.setup();
    let isDeleted = false;
    let isEdited = false;

    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: SAMPLE_CATEGORIES });
      }
      if (url === `/api/events/${SAMPLE_EVENTS[0].id}` && init?.method === "PUT") {
        isEdited = true;
        return jsonResponse({
          event: { ...SAMPLE_EVENTS[0], title: "Planzo Winter Summit Edited" },
        });
      }
      if (
        url === `/api/events/${SAMPLE_EVENTS[0].id}` &&
        init?.method === "DELETE"
      ) {
        isDeleted = true;
        return jsonResponse({
          message: "Event deleted successfully.",
          event: { ...SAMPLE_EVENTS[0], title: "Planzo Winter Summit Edited" },
        });
      }
      return jsonResponse({
        events: isDeleted
          ? []
          : [
              isEdited
                ? { ...SAMPLE_EVENTS[0], title: "Planzo Winter Summit Edited" }
                : SAMPLE_EVENTS[0],
            ],
        pagination: {
          page: 1,
          limit: 10,
          total: isDeleted ? 0 : 1,
          totalPages: isDeleted ? 0 : 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
      });
    });

    render(<EventsWorkspace userRole="admin" />);
    await screen.findByText("Planzo Winter Summit");

    const card = screen.getByTestId(`event-card-${SAMPLE_EVENTS[0].eventCode}`);
    await user.click(within(card).getByRole("button", { name: /^edit$/i }));

    const editDialog = screen.getByRole("dialog");
    expect(
      within(editDialog).queryByLabelText(/event code/i),
    ).not.toBeInTheDocument();
    expect(
      within(editDialog).getByText(/45 of 120 spots available/i),
    ).toBeInTheDocument();

    const titleInput = within(editDialog).getByLabelText(/^title$/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Planzo Winter Summit Edited");
    await user.click(
      within(editDialog).getByRole("button", { name: /save changes/i }),
    );

    expect(
      await screen.findByText(/Planzo Winter Summit Edited.*updated/i),
    ).toBeInTheDocument();

    const updatedCard = screen.getByTestId(
      `event-card-${SAMPLE_EVENTS[0].eventCode}`,
    );
    await user.click(
      within(updatedCard).getByRole("button", { name: /^delete$/i }),
    );

    const deleteDialog = screen.getByRole("dialog");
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
