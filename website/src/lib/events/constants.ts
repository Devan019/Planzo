export const EVENT_STATUSES = [
  "DRAFT",
  "PUBLISHED",
  "CANCELLED",
  "COMPLETED",
] as const;

export type EventStatus = (typeof EVENT_STATUSES)[number];
