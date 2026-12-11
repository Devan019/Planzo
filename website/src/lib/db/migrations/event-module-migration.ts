import type { Connection } from "mongoose";
import {
  DEFAULT_CURRENCY,
  DEFAULT_SEED_CATEGORIES,
} from "@/lib/events/constants";
import { Event } from "@/models/event";
import { EventCategory } from "@/models/event-category";

export interface EventModuleMigrationSummary {
  seededCategoriesCount: number;
  defaultCategoryId: string;
  inspectedEventsCount: number;
  migratedEventsCount: number;
  indexesSynced: boolean;
}

/**
 * Idempotently seeds default EventCategory records, backfills legacy Event documents
 * in-place without dropping collections, and syncs schema indexes.
 */
export async function migrateEventModule(
  connection: Connection,
): Promise<EventModuleMigrationSummary> {
  const db = connection.db;
  if (!db) {
    throw new Error("Database handle is unavailable for migration.");
  }

  const categoriesCollection = db.collection("eventcategories");
  const eventsCollection = db.collection("events");
  const now = new Date();

  let seededCategoriesCount = 0;
  for (const seedCategory of DEFAULT_SEED_CATEGORIES) {
    const upsertResult = await categoriesCollection.updateOne(
      { name: seedCategory.name },
      {
        $setOnInsert: {
          name: seedCategory.name,
          description: seedCategory.description,
          isActive: seedCategory.isActive,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    if (upsertResult.upsertedCount > 0) {
      seededCategoriesCount += upsertResult.upsertedCount;
    }
  }

  const defaultCategoryDoc =
    (await categoriesCollection.findOne({ name: "General" })) ??
    (await categoriesCollection.findOne({}));

  if (!defaultCategoryDoc?._id) {
    throw new Error("Unable to resolve default EventCategory during migration.");
  }

  const cursor = eventsCollection.find({});
  let inspectedEventsCount = 0;
  let migratedEventsCount = 0;

  for await (const rawDoc of cursor) {
    inspectedEventsCount += 1;
    const setFields: Record<string, unknown> = {};

    if (!rawDoc.categoryId) {
      setFields.categoryId = defaultCategoryDoc._id;
    }

    const resolvedEventType =
      typeof rawDoc.eventType === "string" &&
      ["ONLINE", "OFFLINE", "HYBRID"].includes(rawDoc.eventType)
        ? rawDoc.eventType
        : typeof rawDoc.onlineMeetingUrl === "string" &&
            rawDoc.onlineMeetingUrl.trim().length > 0
          ? "ONLINE"
          : "OFFLINE";

    if (!rawDoc.eventType) {
      setFields.eventType = resolvedEventType;
    }

    if (!rawDoc.visibility) {
      setFields.visibility = "PUBLIC";
    }

    if (rawDoc.currency !== DEFAULT_CURRENCY) {
      setFields.currency = DEFAULT_CURRENCY;
    }

    const fallbackStartDate =
      rawDoc.startDate instanceof Date
        ? rawDoc.startDate
        : new Date(rawDoc.startDate ?? now);

    const existingRegStart =
      rawDoc.registrationStartDate instanceof Date
        ? rawDoc.registrationStartDate
        : rawDoc.registrationStartDate
          ? new Date(rawDoc.registrationStartDate)
          : rawDoc.createdAt instanceof Date
            ? rawDoc.createdAt
            : new Date(
                Math.min(now.getTime(), fallbackStartDate.getTime() - 86_400_000),
              );

    if (!rawDoc.registrationStartDate) {
      setFields.registrationStartDate = existingRegStart;
    }

    if (!rawDoc.registrationEndDate) {
      const candidateEnd =
        fallbackStartDate.getTime() > existingRegStart.getTime()
          ? fallbackStartDate
          : new Date(existingRegStart.getTime() + 86_400_000);
      setFields.registrationEndDate = candidateEnd;
    }

    if (resolvedEventType === "OFFLINE" || resolvedEventType === "HYBRID") {
      if (!rawDoc.venueName) setFields.venueName = "TBD";
      if (!rawDoc.venueAddress) setFields.venueAddress = "TBD";
      if (!rawDoc.city) setFields.city = "TBD";
      if (!rawDoc.state) setFields.state = "TBD";
      if (!rawDoc.country) setFields.country = "India";
      if (!rawDoc.postalCode) setFields.postalCode = "000000";
    }

    if (resolvedEventType === "ONLINE" && !rawDoc.onlineMeetingUrl) {
      setFields.onlineMeetingUrl = "https://meet.planzo.local/tbd";
    }

    if (Object.keys(setFields).length > 0) {
      setFields.updatedAt = new Date();
      await eventsCollection.updateOne(
        { _id: rawDoc._id },
        { $set: setFields },
      );
      migratedEventsCount += 1;
    }
  }

  await EventCategory.syncIndexes();
  await Event.syncIndexes();

  return {
    seededCategoriesCount,
    defaultCategoryId: defaultCategoryDoc._id.toString(),
    inspectedEventsCount,
    migratedEventsCount,
    indexesSynced: true,
  };
}
