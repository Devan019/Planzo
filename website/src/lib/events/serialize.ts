import { DEFAULT_CURRENCY } from "@/lib/events/constants";

export interface SerializableEventCategory {
  _id?: { toString(): string };
  id?: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SerializedEventCategory {
  id: string;
  name: string;
  description?: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface EventCategorySummary {
  id: string;
  name: string;
  isActive: boolean;
}

interface PopulatedCategoryLike {
  _id?: { toString(): string };
  id?: string;
  name?: string;
  isActive?: boolean;
}

export interface SerializableEvent {
  _id?: { toString(): string };
  id?: string;
  organizerId: { toString(): string } | string;
  categoryId: { toString(): string } | PopulatedCategoryLike | string;
  title: string;
  description: string;
  eventCode: string;
  eventType: string;
  status: string;
  visibility: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  currency?: string;
  startDate: Date | string;
  endDate: Date | string;
  registrationStartDate: Date | string;
  registrationEndDate: Date | string;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SerializedEvent {
  id: string;
  organizerId: string;
  categoryId: string;
  category?: EventCategorySummary;
  title: string;
  description: string;
  eventCode: string;
  eventType: string;
  status: string;
  visibility: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  currency: string;
  startDate: string;
  endDate: string;
  registrationStartDate: string;
  registrationEndDate: string;
  venueName?: string;
  venueAddress?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  onlineMeetingUrl?: string;
  bannerImage?: string;
  termsAndConditions?: string;
  cancellationPolicy?: string;
  createdAt?: string;
  updatedAt?: string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

function isPopulatedCategory(
  value: SerializableEvent["categoryId"],
): value is PopulatedCategoryLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "name" in value &&
    typeof value.name === "string"
  );
}

/**
 * Serializes a Mongoose EventCategory document or lean object into a clean API response shape.
 */
export function serializeEventCategory(
  category: SerializableEventCategory,
): SerializedEventCategory {
  const id = category._id ? category._id.toString() : (category.id ?? "");

  return {
    id,
    name: category.name,
    ...(category.description !== undefined && category.description !== ""
      ? { description: category.description }
      : {}),
    isActive: Boolean(category.isActive),
    ...(category.createdAt
      ? { createdAt: toIsoString(category.createdAt) }
      : {}),
    ...(category.updatedAt
      ? { updatedAt: toIsoString(category.updatedAt) }
      : {}),
  };
}

/**
 * Serializes a Mongoose Event document or lean object into a clean API response shape.
 */
export function serializeEvent(event: SerializableEvent): SerializedEvent {
  const id = event._id ? event._id.toString() : (event.id ?? "");

  let categoryId = "";
  let categorySummary: EventCategorySummary | undefined;

  if (typeof event.categoryId === "string") {
    categoryId = event.categoryId;
  } else if (isPopulatedCategory(event.categoryId)) {
    categoryId = event.categoryId._id
      ? event.categoryId._id.toString()
      : (event.categoryId.id ?? "");
    categorySummary = {
      id: categoryId,
      name: event.categoryId.name ?? "",
      isActive: event.categoryId.isActive ?? true,
    };
  } else if (event.categoryId) {
    categoryId = event.categoryId.toString();
  }

  return {
    id,
    organizerId:
      typeof event.organizerId === "string"
        ? event.organizerId
        : event.organizerId.toString(),
    categoryId,
    ...(categorySummary ? { category: categorySummary } : {}),
    title: event.title,
    description: event.description,
    eventCode: event.eventCode,
    eventType: event.eventType,
    status: event.status,
    visibility: event.visibility,
    totalSpots: event.totalSpots,
    availableSpots: event.availableSpots,
    amount: event.amount,
    currency: event.currency ?? DEFAULT_CURRENCY,
    startDate: toIsoString(event.startDate),
    endDate: toIsoString(event.endDate),
    registrationStartDate: toIsoString(event.registrationStartDate),
    registrationEndDate: toIsoString(event.registrationEndDate),
    ...(event.venueName ? { venueName: event.venueName } : {}),
    ...(event.venueAddress ? { venueAddress: event.venueAddress } : {}),
    ...(event.city ? { city: event.city } : {}),
    ...(event.state ? { state: event.state } : {}),
    ...(event.country ? { country: event.country } : {}),
    ...(event.postalCode ? { postalCode: event.postalCode } : {}),
    ...(event.onlineMeetingUrl
      ? { onlineMeetingUrl: event.onlineMeetingUrl }
      : {}),
    ...(event.bannerImage ? { bannerImage: event.bannerImage } : {}),
    ...(event.termsAndConditions
      ? { termsAndConditions: event.termsAndConditions }
      : {}),
    ...(event.cancellationPolicy
      ? { cancellationPolicy: event.cancellationPolicy }
      : {}),
    ...(event.createdAt ? { createdAt: toIsoString(event.createdAt) } : {}),
    ...(event.updatedAt ? { updatedAt: toIsoString(event.updatedAt) } : {}),
  };
}

interface PopulatedBookingEventLike {
  _id?: { toString(): string };
  id?: string;
  title?: string;
  eventCode?: string;
  eventType?: string;
  status?: string;
  startDate?: Date | string;
  endDate?: Date | string;
  venueName?: string;
  city?: string;
  onlineMeetingUrl?: string;
  amount?: number;
  currency?: string;
  bannerImage?: string;
}

export interface BookingEventSummary {
  id: string;
  title: string;
  eventCode: string;
  eventType: string;
  status: string;
  startDate: string;
  endDate: string;
  venueName?: string;
  city?: string;
  onlineMeetingUrl?: string;
  amount?: number;
  currency?: string;
  bannerImage?: string;
}

export interface SerializableBooking {
  _id?: { toString(): string };
  id?: string;
  userId: { toString(): string } | string;
  eventId: { toString(): string } | PopulatedBookingEventLike | string;
  totalTickets: number;
  totalAmount: number;
  currency?: string;
  status: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SerializedBooking {
  id: string;
  userId: string;
  eventId: string;
  totalTickets: number;
  totalAmount: number;
  currency: string;
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface SerializedBookingWithDetails extends SerializedBooking {
  event: BookingEventSummary | null;
  tickets: SerializedTicket[];
}

export interface SerializableTicket {
  _id?: { toString(): string };
  id?: string;
  bookingId: { toString(): string } | string;
  eventId: { toString(): string } | string;
  userId: { toString(): string } | string;
  ticketCode: string;
  status: string;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeContactNo?: string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SerializedTicket {
  id: string;
  bookingId: string;
  eventId: string;
  userId: string;
  ticketCode: string;
  status: string;
  attendeeName?: string;
  attendeeEmail?: string;
  attendeeContactNo?: string;
  createdAt?: string;
  updatedAt?: string;
}

function isPopulatedBookingEvent(
  value: SerializableBooking["eventId"],
): value is PopulatedBookingEventLike {
  return (
    typeof value === "object" &&
    value !== null &&
    "title" in value &&
    typeof value.title === "string"
  );
}

/**
 * Extracts a concise event summary from a populated Booking.eventId reference.
 */
export function serializeBookingEventSummary(
  eventRef: SerializableBooking["eventId"],
): BookingEventSummary | null {
  if (!isPopulatedBookingEvent(eventRef)) {
    return null;
  }

  const id = eventRef._id ? eventRef._id.toString() : (eventRef.id ?? "");

  return {
    id,
    title: eventRef.title ?? "",
    eventCode: eventRef.eventCode ?? "",
    eventType: eventRef.eventType ?? "",
    status: eventRef.status ?? "",
    startDate: eventRef.startDate ? toIsoString(eventRef.startDate) : "",
    endDate: eventRef.endDate ? toIsoString(eventRef.endDate) : "",
    ...(eventRef.venueName ? { venueName: eventRef.venueName } : {}),
    ...(eventRef.city ? { city: eventRef.city } : {}),
    ...(eventRef.onlineMeetingUrl
      ? { onlineMeetingUrl: eventRef.onlineMeetingUrl }
      : {}),
    ...(eventRef.amount !== undefined ? { amount: eventRef.amount } : {}),
    ...(eventRef.currency ? { currency: eventRef.currency } : {}),
    ...(eventRef.bannerImage ? { bannerImage: eventRef.bannerImage } : {}),
  };
}

/**
 * Serializes a Mongoose Booking document or lean object into a clean API response shape.
 */
export function serializeBooking(
  booking: SerializableBooking,
): SerializedBooking {
  const id = booking._id ? booking._id.toString() : (booking.id ?? "");

  let eventId = "";
  if (typeof booking.eventId === "string") {
    eventId = booking.eventId;
  } else if (isPopulatedBookingEvent(booking.eventId)) {
    eventId = booking.eventId._id
      ? booking.eventId._id.toString()
      : (booking.eventId.id ?? "");
  } else if (booking.eventId) {
    eventId = booking.eventId.toString();
  }

  return {
    id,
    userId:
      typeof booking.userId === "string"
        ? booking.userId
        : booking.userId.toString(),
    eventId,
    totalTickets: booking.totalTickets,
    totalAmount: booking.totalAmount,
    currency: booking.currency ?? DEFAULT_CURRENCY,
    status: booking.status,
    ...(booking.createdAt ? { createdAt: toIsoString(booking.createdAt) } : {}),
    ...(booking.updatedAt ? { updatedAt: toIsoString(booking.updatedAt) } : {}),
  };
}

/**
 * Serializes a Mongoose Ticket document or lean object into a clean API response shape.
 */
export function serializeTicket(ticket: SerializableTicket): SerializedTicket {
  const id = ticket._id ? ticket._id.toString() : (ticket.id ?? "");

  return {
    id,
    bookingId:
      typeof ticket.bookingId === "string"
        ? ticket.bookingId
        : ticket.bookingId.toString(),
    eventId:
      typeof ticket.eventId === "string"
        ? ticket.eventId
        : ticket.eventId.toString(),
    userId:
      typeof ticket.userId === "string"
        ? ticket.userId
        : ticket.userId.toString(),
    ticketCode: ticket.ticketCode,
    status: ticket.status,
    ...(ticket.attendeeName !== undefined
      ? { attendeeName: ticket.attendeeName }
      : {}),
    ...(ticket.attendeeEmail !== undefined
      ? { attendeeEmail: ticket.attendeeEmail }
      : {}),
    ...(ticket.attendeeContactNo !== undefined
      ? { attendeeContactNo: ticket.attendeeContactNo }
      : {}),
    ...(ticket.createdAt ? { createdAt: toIsoString(ticket.createdAt) } : {}),
    ...(ticket.updatedAt ? { updatedAt: toIsoString(ticket.updatedAt) } : {}),
  };
}
