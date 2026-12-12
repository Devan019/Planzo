export const EVENT_STATUSES = [
  "DRAFT",
  "PUBLISHED",
  "CANCELLED",
  "COMPLETED",
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_TYPES = ["ONLINE", "OFFLINE", "HYBRID"] as const;

export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_VISIBILITIES = ["PUBLIC", "PRIVATE"] as const;

export type EventVisibility = (typeof EVENT_VISIBILITIES)[number];

export const TICKET_STATUSES = [
  "PENDING",
  "CONFIRMED",
  "CANCELLED",
  "EXPIRED",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const DEFAULT_CURRENCY = "INR" as const;

export const SUPPORTED_CURRENCIES = ["INR"] as const;

export const DEFAULT_SEED_CATEGORIES = [
  {
    name: "Technology",
    description: "Conferences, hackathons, and engineering workshops.",
    isActive: true,
  },
  {
    name: "Business",
    description: "Leadership summits, networking, and startup forums.",
    isActive: true,
  },
  {
    name: "Workshop",
    description: "Hands-on training sessions and interactive bootcamps.",
    isActive: true,
  },
  {
    name: "Community",
    description: "Local meetups, cultural gatherings, and social events.",
    isActive: true,
  },
  {
    name: "General",
    description: "General events and uncategorized gatherings.",
    isActive: true,
  },
] as const;
