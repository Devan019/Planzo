export interface SerializableEvent {
  _id?: { toString(): string };
  id?: string;
  organizerId: { toString(): string } | string;
  title: string;
  description: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  eventCode: string;
  status: string;
  startDate: Date | string;
  endDate: Date | string;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface SerializedEvent {
  id: string;
  organizerId: string;
  title: string;
  description: string;
  totalSpots: number;
  availableSpots: number;
  amount: number;
  eventCode: string;
  status: string;
  startDate: string;
  endDate: string;
  createdAt?: string;
  updatedAt?: string;
}

function toIsoString(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : value;
}

/**
 * Serializes a Mongoose Event document or lean object into a clean API response shape.
 */
export function serializeEvent(event: SerializableEvent): SerializedEvent {
  const id = event._id ? event._id.toString() : (event.id ?? "");

  return {
    id,
    organizerId:
      typeof event.organizerId === "string"
        ? event.organizerId
        : event.organizerId.toString(),
    title: event.title,
    description: event.description,
    totalSpots: event.totalSpots,
    availableSpots: event.availableSpots,
    amount: event.amount,
    eventCode: event.eventCode,
    status: event.status,
    startDate: toIsoString(event.startDate),
    endDate: toIsoString(event.endDate),
    ...(event.createdAt ? { createdAt: toIsoString(event.createdAt) } : {}),
    ...(event.updatedAt ? { updatedAt: toIsoString(event.updatedAt) } : {}),
  };
}
