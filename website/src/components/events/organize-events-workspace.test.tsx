import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OrganizeEventsWorkspace } from "@/components/events/organize-events-workspace";
import type { SerializedEvent } from "@/lib/events/serialize";

const ORGANIZER_EVENTS: SerializedEvent[] = [
  {
    id: "6758c0010000000000000050",
    organizerId: "507f1f77bcf86cd799439011",
    title: "Organizer Draft Keynote",
    description: "Upcoming keynote in draft.",
    totalSpots: 100,
    availableSpots: 100,
    amount: 50,
    eventCode: "EVT-2026-ORG001",
    status: "DRAFT",
    startDate: "2026-12-27T09:00:00.000Z",
    endDate: "2026-12-27T17:00:00.000Z",
  },
  {
    id: "6758c0010000000000000051",
    organizerId: "507f1f77bcf86cd799439011",
    title: "Organizer Published Summit",
    description: "Already published summit.",
    totalSpots: 200,
    availableSpots: 120,
    amount: 99,
    eventCode: "EVT-2026-ORG002",
    status: "PUBLISHED",
    startDate: "2026-12-29T09:00:00.000Z",
    endDate: "2026-12-29T17:00:00.000Z",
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

  it("renders organizer events across statuses with a See All Events link to /events and supports retry", async () => {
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

    // Filter by DRAFT tab
    await user.click(screen.getByRole("button", { name: /^draft$/i }));
    await waitFor(() => {
      expect(globalThis.fetch).toHaveBeenCalledWith(
        "/api/events/organize?page=1&limit=10&status=DRAFT",
        { method: "GET" },
      );
    });

    // Inline status change from DRAFT -> PUBLISHED
    const statusSelect = screen.getByLabelText(
      /change status for organizer draft keynote/i,
    );
    await user.selectOptions(statusSelect, "PUBLISHED");

    expect(
      await screen.findByText(/status updated to PUBLISHED/i),
    ).toBeInTheDocument();
    expect(globalThis.fetch).toHaveBeenCalledWith(
      `/api/events/${ORGANIZER_EVENTS[0].id}`,
      expect.objectContaining({
        method: "PUT",
        body: JSON.stringify({ status: "PUBLISHED" }),
      }),
    );
  });

  it("allows organizer to edit and delete events with confirmation", async () => {
    const user = userEvent.setup();
    vi.mocked(globalThis.fetch)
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
          event: { ...ORGANIZER_EVENTS[0], title: "Updated CRM Title" },
        }),
      )
      .mockResolvedValueOnce(
        jsonResponse({
          events: [{ ...ORGANIZER_EVENTS[0], title: "Updated CRM Title" }],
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
          event: { ...ORGANIZER_EVENTS[0], title: "Updated CRM Title" },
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
});
