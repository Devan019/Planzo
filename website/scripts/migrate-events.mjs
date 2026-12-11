import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(__dirname, "..");

function loadEnvLocalIfPresent() {
  const envPath = path.join(projectRoot, ".env.local");
  if (!fs.existsSync(envPath)) return;

  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const rawValue = trimmed.slice(eqIndex + 1).trim();
    const unquoted = rawValue.replace(/^["']|["']$/g, "");
    if (!process.env[key]) {
      process.env[key] = unquoted;
    }
  }
}

const DEFAULT_CATEGORIES = [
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
];

async function run() {
  loadEnvLocalIfPresent();

  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME;

  if (!uri) {
    throw new Error("MONGODB_URI is required to run migration.");
  }

  await mongoose.connect(uri, dbName ? { dbName } : {});
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database handle is unavailable.");
  }

  const categoriesCollection = db.collection("eventcategories");
  const eventsCollection = db.collection("events");
  const now = new Date();

  let seededCategories = 0;
  for (const cat of DEFAULT_CATEGORIES) {
    const res = await categoriesCollection.updateOne(
      { name: cat.name },
      {
        $setOnInsert: {
          name: cat.name,
          description: cat.description,
          isActive: cat.isActive,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    seededCategories += res.upsertedCount;
  }

  await categoriesCollection.createIndex({ name: 1 }, { unique: true });
  await categoriesCollection.createIndex({ isActive: 1 });

  const defaultCat =
    (await categoriesCollection.findOne({ name: "General" })) ??
    (await categoriesCollection.findOne({}));

  let inspectedEvents = 0;
  let migratedEvents = 0;
  for await (const rawDoc of eventsCollection.find({})) {
    inspectedEvents += 1;
    const setFields = {};

    if (!rawDoc.categoryId && defaultCat?._id) {
      setFields.categoryId = defaultCat._id;
    }

    const resolvedType =
      typeof rawDoc.eventType === "string" &&
      ["ONLINE", "OFFLINE", "HYBRID"].includes(rawDoc.eventType)
        ? rawDoc.eventType
        : typeof rawDoc.onlineMeetingUrl === "string" &&
            rawDoc.onlineMeetingUrl.trim().length > 0
          ? "ONLINE"
          : "OFFLINE";

    if (!rawDoc.eventType) setFields.eventType = resolvedType;
    if (!rawDoc.visibility) setFields.visibility = "PUBLIC";
    if (rawDoc.currency !== "INR") setFields.currency = "INR";

    const fallbackStartDate =
      rawDoc.startDate instanceof Date
        ? rawDoc.startDate
        : new Date(rawDoc.startDate ?? now);
    const regStart =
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
      setFields.registrationStartDate = regStart;
    }
    if (!rawDoc.registrationEndDate) {
      setFields.registrationEndDate =
        fallbackStartDate.getTime() > regStart.getTime()
          ? fallbackStartDate
          : new Date(regStart.getTime() + 86_400_000);
    }

    if (resolvedType === "OFFLINE" || resolvedType === "HYBRID") {
      if (!rawDoc.venueName) setFields.venueName = "TBD";
      if (!rawDoc.venueAddress) setFields.venueAddress = "TBD";
      if (!rawDoc.city) setFields.city = "TBD";
      if (!rawDoc.state) setFields.state = "TBD";
      if (!rawDoc.country) setFields.country = "India";
      if (!rawDoc.postalCode) setFields.postalCode = "000000";
    }

    if (resolvedType === "ONLINE" && !rawDoc.onlineMeetingUrl) {
      setFields.onlineMeetingUrl = "https://meet.planzo.local/tbd";
    }

    if (Object.keys(setFields).length > 0) {
      setFields.updatedAt = new Date();
      await eventsCollection.updateOne({ _id: rawDoc._id }, { $set: setFields });
      migratedEvents += 1;
    }
  }

  await eventsCollection.createIndex({ organizerId: 1 });
  await eventsCollection.createIndex({ categoryId: 1 });
  await eventsCollection.createIndex({ eventCode: 1 }, { unique: true });
  await eventsCollection.createIndex({ eventType: 1 });
  await eventsCollection.createIndex({ status: 1 });
  await eventsCollection.createIndex({ visibility: 1 });
  await eventsCollection.createIndex({ startDate: 1 });
  await eventsCollection.createIndex({ status: 1, visibility: 1, startDate: 1 });

  console.log(
    JSON.stringify(
      {
        status: "ok",
        seededCategories,
        inspectedEvents,
        migratedEvents,
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
