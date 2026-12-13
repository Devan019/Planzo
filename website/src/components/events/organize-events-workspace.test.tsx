import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    forward: vi.fn(),
    prefetch: vi.fn(),
  }),
}));

import { OrganizeEventsWorkspace } from "@/components/events/organize-events-workspace";
import { dispatchAdminDataChangedEvent } from "@/lib/admin/ai-events";
import type {
  SerializedEvent,
  SerializedEventCategory,
} from "@/lib/events/serialize";

const ORGANIZER_CATEGORIES: SerializedEventCategory[] = [
  {
    id: "6758c0010000000000000001",
    name: "Technology",
    description: "Tech conferences",
    isActive: true,
  },
];

const ORGANIZER_EVENTS: SerializedEvent[] = [
  {
    id: "6758c0010000000000000050",
    organizerId: "507f1f77bcf86cd799439011",
    categoryId: "6758c0010000000000000001",
    category: {
      id: "6758c0010000000000000001",
      name: "Technology",
      isActive: true,
    },
    title: "Organizer Draft Keynote",
    description: "Upcoming keynote in draft.",
    eventCode: "EVT-2026-ORG001",
    eventType: "ONLINE",
    status: "DRAFT",
    visibility: "PRIVATE",
    totalSpots: 100,
    availableSpots: 100,
    amount: 50,
    currency: "INR",
    startDate: "2026-12-27T09:00:00.000Z",
    endDate: "2026-12-27T17:00:00.000Z",
    registrationStartDate: "2026-12-12T00:00:00.000Z",
    registrationEndDate: "2026-12-26T23:59:59.000Z",
    onlineMeetingUrl: "https://meet.planzo.test/keynote",
  },
  {
    id: "6758c0010000000000000051",
    organizerId: "507f1f77bcf86cd799439011",
    categoryId: "6758c0010000000000000001",
    category: {
      id: "6758c0010000000000000001",
      name: "Technology",
      isActive: true,
    },
    title: "Organizer Published Summit",
    description: "Already published summit.",
    eventCode: "EVT-2026-ORG002",
    eventType: "OFFLINE",
    status: "PUBLISHED",
    visibility: "PUBLIC",
    totalSpots: 200,
    availableSpots: 120,
    amount: 99,
    currency: "INR",
    startDate: "2026-12-29T09:00:00.000Z",
    endDate: "2026-12-29T17:00:00.000Z",
    registrationStartDate: "2026-12-12T00:00:00.000Z",
    registrationEndDate: "2026-12-28T23:59:59.000Z",
    venueName: "Main Hall",
    venueAddress: "10 Park Ave",
    city: "Mumbai",
    state: "Maharashtra",
    country: "India",
    postalCode: "400001",
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("OrganizeEventsWorkspace", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    globalThis.fetch = vi.fn();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("renders organizer events across statuses with a See All Events link and supports retry", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({ error: "Unable to load organizer events." }, 500),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: ORGANIZER_EVENTS,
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

    render(<OrganizeEventsWorkspace />);

    expect(
      await screen.findByText(/unable to load organizer events/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /retry/i }));

    expect(
      await screen.findByRole("heading", { name: "Organizer Draft Keynote" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Organizer Published Summit" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /see all events/i }),
    ).toHaveAttribute("href", "/events");
  });

  it("supports CRM status filtering and inline status updates", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch)
      .mockResolvedValueOnce(
        jsonResponse({
          events: ORGANIZER_EVENTS,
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
        jsonResponse({
          events: [ORGANIZER_EVENTS[0]],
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
          event: { ...ORGANIZER_EVENTS[0], status: "PUBLISHED" },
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

    render(<OrganizeEventsWorkspace />);
    await screen.findByText("Organizer Draft Keynote");

    await user.click(screen.getByRole("button", { name: /^draft$/i }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/events/organize?page=1&limit=10&status=DRAFT",
        { method: "GET" },
      );
    });

    const statusSelect = screen.getByLabelText(
      /change status for organizer draft keynote/i,
    );
    await user.selectOptions(statusSelect, "PUBLISHED");

    expect(
      await screen.findByText(/status updated to PUBLISHED/i),
    ).toBeInTheDocument();
  });

  it("allows organizer to edit and delete events with confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: ORGANIZER_CATEGORIES });
      }
      if (
        url === `/api/events/${ORGANIZER_EVENTS[0].id}` &&
        init?.method === "PUT"
      ) {
        return jsonResponse({
          event: { ...ORGANIZER_EVENTS[0], title: "Updated CRM Title" },
        });
      }
      if (
        url === `/api/events/${ORGANIZER_EVENTS[0].id}` &&
        init?.method === "DELETE"
      ) {
        return jsonResponse({
          message: "Event deleted successfully.",
          event: { ...ORGANIZER_EVENTS[0], title: "Updated CRM Title" },
        });
      }
      return jsonResponse({
        events: [ORGANIZER_EVENTS[0]],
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

    render(<OrganizeEventsWorkspace />);
    await screen.findByText("Organizer Draft Keynote");

    const card = screen.getByTestId("event-card-EVT-2026-ORG001");
    await user.click(within(card).getByRole("button", { name: /^edit$/i }));

    const editDialog = screen.getByRole("dialog");
    const titleInput = within(editDialog).getByLabelText(/^title$/i);
    await user.clear(titleInput);
    await user.type(titleInput, "Updated CRM Title");
    await user.click(
      within(editDialog).getByRole("button", { name: /save changes/i }),
    );

    expect(
      await screen.findByText(/Updated CRM Title.*updated/i),
    ).toBeInTheDocument();

    const updatedCard = screen.getByTestId("event-card-EVT-2026-ORG001");
    await user.click(
      within(updatedCard).getByRole("button", { name: /^delete$/i }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /confirm delete/i,
      }),
    );

    expect(
      await screen.findByText(/Updated CRM Title.*deleted/i),
    ).toBeInTheDocument();
  });

  it("supports managing event categories including creation and deactivation on delete conflict", async () => {
    const user = userEvent.setup();
    let categoriesState = [...ORGANIZER_CATEGORIES];

    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/events/organize")) {
        return jsonResponse({
          events: ORGANIZER_EVENTS,
          pagination: {
            page: 1,
            limit: 10,
            total: 2,
            totalPages: 1,
            hasNextPage: false,
            hasPrevPage: false,
          },
        });
      }
      if (url.startsWith("/api/event-categories") && !init?.method) {
        return jsonResponse({ categories: categoriesState });
      }
      if (url === "/api/event-categories" && init?.method === "POST") {
        const created: SerializedEventCategory = {
          id: "6758c0010000000000000009",
          name: "Music",
          description: "Live concerts",
          isActive: true,
        };
        categoriesState = [...categoriesState, created];
        return jsonResponse({ category: created }, 201);
      }
      if (
        url === "/api/event-categories/6758c0010000000000000001" &&
        init?.method === "DELETE"
      ) {
        return jsonResponse(
          {
            error:
              "Cannot delete category because it is referenced by existing events. Deactivate it instead.",
          },
          409,
        );
      }
      if (
        url === "/api/event-categories/6758c0010000000000000001" &&
        init?.method === "PUT"
      ) {
        categoriesState = categoriesState.map((cat) =>
          cat.id === "6758c0010000000000000001"
            ? { ...cat, isActive: false }
            : cat,
        );
        return jsonResponse({
          category: { ...ORGANIZER_CATEGORIES[0], isActive: false },
        });
      }
      return jsonResponse({ categories: categoriesState });
    });

    render(<OrganizeEventsWorkspace />);
    await screen.findByText("Organizer Draft Keynote");

    await user.click(screen.getByRole("tab", { name: /manage categories/i }));
    expect(await screen.findByText("Technology")).toBeInTheDocument();

    // Create category
    await user.type(screen.getByLabelText(/category name/i), "Music");
    await user.type(
      screen.getByLabelText(/description \(optional\)/i),
      "Live concerts",
    );
    await user.click(screen.getByRole("button", { name: /create category/i }));
    expect(
      await screen.findByText(/Category "Music" created successfully/i),
    ).toBeInTheDocument();

    // Attempt to delete Technology (referenced by events) -> 409 -> Deactivate Instead
    const techCard = screen.getByTestId("category-card-Technology");
    await user.click(
      within(techCard).getByRole("button", { name: /^delete$/i }),
    );
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /confirm delete/i,
      }),
    );

    expect(
      await within(screen.getByRole("dialog")).findByText(
        /referenced by existing events/i,
      ),
    ).toBeInTheDocument();

    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /deactivate instead/i,
      }),
    );

    expect(
      await screen.findByText(/Category "Technology" deactivated/i),
    ).toBeInTheDocument();
  });

  it("shows soft-cancellation feedback when deleting an event with existing bookings", async () => {
    const user = userEvent.setup();

    vi.mocked(globalThis.fetch).mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.startsWith("/api/events/organize")) {
        return jsonResponse({
          events: ORGANIZER_EVENTS,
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
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: ORGANIZER_CATEGORIES });
      }
      if (
        url === `/api/events/${ORGANIZER_EVENTS[0].id}` &&
        init?.method === "DELETE"
      ) {
        return jsonResponse({
          action: "CANCELLED",
          cancelledBookingsCount: 2,
          cancelledTicketsCount: 3,
          message:
            "Event has existing bookings; it has been cancelled and active tickets/bookings were cancelled while preserving booking history.",
          event: { ...ORGANIZER_EVENTS[0], status: "CANCELLED" },
        });
      }
      return jsonResponse({}, 404);
    });

    render(<OrganizeEventsWorkspace />);

    const card = await screen.findByTestId(
      `event-card-${ORGANIZER_EVENTS[0].eventCode}`,
    );
    await user.click(within(card).getByRole("button", { name: /^delete$/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /confirm delete/i,
      }),
    );

    expect(
      await screen.findByText(
        /had existing bookings and was cancelled \(2 active booking\(s\) cancelled, history preserved\)/i,
      ),
    ).toBeInTheDocument();
  });

  it("refreshes organizer events in place without page reload when Admin AI tools update capacity or delete events", async () => {
    let organizeFetches = 0;

    vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/events/organize")) {
        organizeFetches += 1;
        const updatedList =
          organizeFetches === 1
            ? [ORGANIZER_EVENTS[0]]
            : [
                {
                  ...ORGANIZER_EVENTS[0],
                  totalSpots: 180,
                  availableSpots: 180,
                },
              ];

        return jsonResponse({
          events: updatedList,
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
      if (url.startsWith("/api/event-categories")) {
        return jsonResponse({ categories: ORGANIZER_CATEGORIES });
      }
      return jsonResponse({}, 404);
    });

    render(<OrganizeEventsWorkspace />);

    expect(
      await screen.findByText("100 / 100 spots"),
    ).toBeInTheDocument();

    act(() => {
      dispatchAdminDataChangedEvent({ toolName: "manage_event_capacity" });
    });

    expect(
      await screen.findByText("180 / 180 spots"),
    ).toBeInTheDocument();
    expect(organizeFetches).toBeGreaterThanOrEqual(2);
  });
});
