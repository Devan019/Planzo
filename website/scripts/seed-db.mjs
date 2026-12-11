import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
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

const DAY_MS = 24 * 60 * 60 * 1000;

function offsetDays(base, days, hourUtc = 9) {
  const date = new Date(base.getTime() + days * DAY_MS);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

const SEED_USERS = [
  {
    name: "Planzo Admin",
    email: "admin@planzo.in",
    password: "Admin@1234",
    role: "admin",
    isActive: true,
  },
  {
    name: "Events Lead Admin",
    email: "events.lead@planzo.in",
    password: "Admin@1234",
    role: "admin",
    isActive: true,
  },
  {
    name: "Aarav Sharma",
    email: "aarav.sharma@planzo.in",
    password: "User@1234",
    role: "user",
    isActive: true,
  },
  {
    name: "Priya Patel",
    email: "priya.patel@planzo.in",
    password: "User@1234",
    role: "user",
    isActive: true,
  },
  {
    name: "Rohan Verma",
    email: "rohan.verma@planzo.in",
    password: "User@1234",
    role: "user",
    isActive: true,
  },
];

const SEED_CATEGORIES = [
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
  {
    name: "Legacy Archive",
    description: "Archived category kept inactive for historical events.",
    isActive: false,
  },
];

async function run() {
  loadEnvLocalIfPresent();

  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME;

  if (!uri) {
    throw new Error("MONGODB_URI is required to run seed script.");
  }

  await mongoose.connect(uri, dbName ? { dbName } : {});
  const db = mongoose.connection.db;
  if (!db) {
    throw new Error("Database handle is unavailable.");
  }

  const usersCollection = db.collection("users");
  const categoriesCollection = db.collection("eventcategories");
  const eventsCollection = db.collection("events");
  const now = new Date();

  let createdUsers = 0;
  for (const seedUser of SEED_USERS) {
    const passwordHash = await bcrypt.hash(seedUser.password, 10);
    const res = await usersCollection.updateOne(
      { email: seedUser.email },
      {
        $setOnInsert: {
          name: seedUser.name,
          email: seedUser.email,
          passwordHash,
          role: seedUser.role,
          isActive: seedUser.isActive,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    createdUsers += res.upsertedCount;
  }

  const primarySeedAdmin = await usersCollection.findOne({
    email: "admin@planzo.in",
  });
  const secondarySeedAdmin = await usersCollection.findOne({
    email: "events.lead@planzo.in",
  });
  const preExistingAdmin = await usersCollection.findOne({
    role: "admin",
    email: { $nin: ["admin@planzo.in", "events.lead@planzo.in"] },
  });

  if (!primarySeedAdmin?._id || !secondarySeedAdmin?._id) {
    throw new Error("Failed to resolve seeded admin accounts.");
  }

  let createdCategories = 0;
  for (const seedCategory of SEED_CATEGORIES) {
    const res = await categoriesCollection.updateOne(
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
    createdCategories += res.upsertedCount;
  }

  const categoryDocs = await categoriesCollection.find({}).toArray();
  const catByName = new Map(categoryDocs.map((doc) => [doc.name, doc._id]));

  const ownerPrimary = preExistingAdmin?._id ?? primarySeedAdmin._id;
  const ownerSeedAdmin = primarySeedAdmin._id;
  const ownerLeadAdmin = secondarySeedAdmin._id;

  const seedEvents = [
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Technology"),
      title: "India Cloud & AI Summit 2026",
      description:
        "Full-day virtual summit featuring production AI architectures, Kubernetes scaling patterns, and live Q&A with engineering leaders.",
      eventCode: "EVT-2026-CLDAI1",
      eventType: "ONLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 250,
      availableSpots: 184,
      amount: 1499,
      currency: "INR",
      startDate: offsetDays(now, 7, 4),
      endDate: offsetDays(now, 7, 12),
      registrationStartDate: offsetDays(now, -5, 0),
      registrationEndDate: offsetDays(now, 6, 18),
      onlineMeetingUrl: "https://meet.planzo.in/cloud-ai-summit-2026",
      bannerImage: "/banners/tech-summit.svg",
      termsAndConditions:
        "Joining link is single-user only. Recording access will be shared within 48 hours.",
      cancellationPolicy:
        "100% refund up to 48 hours before the event start time.",
    },
    {
      organizerId: ownerSeedAdmin,
      categoryId: catByName.get("Community"),
      title: "Open Source Contributors Townhall",
      description:
        "Free interactive community townhall covering open-source maintainer workflows, triage best practices, and 2027 roadmap planning.",
      eventCode: "EVT-2026-OSS002",
      eventType: "ONLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 500,
      availableSpots: 312,
      amount: 0,
      currency: "INR",
      startDate: offsetDays(now, 10, 12),
      endDate: offsetDays(now, 10, 14),
      registrationStartDate: offsetDays(now, -3, 0),
      registrationEndDate: offsetDays(now, 10, 10),
      onlineMeetingUrl: "https://meet.planzo.in/oss-townhall",
      bannerImage: "/banners/hybrid-forum.svg",
      termsAndConditions: "Please adhere to the Planzo Community Code of Conduct.",
      cancellationPolicy: "Free registration; cancel anytime from your dashboard.",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Workshop"),
      title: "Bengaluru Design Systems Workshop",
      description:
        "Hands-on in-person workshop covering design tokens, accessible component primitives, and multi-brand theming in React.",
      eventCode: "EVT-2026-BLRDS3",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 80,
      availableSpots: 24,
      amount: 799,
      currency: "INR",
      startDate: offsetDays(now, 14, 4),
      endDate: offsetDays(now, 14, 11),
      registrationStartDate: offsetDays(now, -4, 0),
      registrationEndDate: offsetDays(now, 13, 17),
      venueName: "Indiranagar Innovation Studio",
      venueAddress: "42 100 Feet Road, HAL 2nd Stage, Indiranagar",
      city: "Bengaluru",
      state: "Karnataka",
      country: "India",
      postalCode: "560038",
      bannerImage: "/banners/workshop-studio.svg",
      termsAndConditions: "Bring your own laptop with Node.js 20+ pre-installed.",
      cancellationPolicy:
        "50% refund for cancellations within 72 hours; full refund before that.",
    },
    {
      organizerId: ownerLeadAdmin,
      categoryId: catByName.get("Business"),
      title: "Mumbai Founders Roundtable",
      description:
        "Curated closed-door roundtable for seed and Series A founders discussing unit economics, GTM playbooks, and enterprise sales.",
      eventCode: "EVT-2026-MUMFR4",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 40,
      availableSpots: 0,
      amount: 2499,
      currency: "INR",
      startDate: offsetDays(now, 16, 11),
      endDate: offsetDays(now, 16, 15),
      registrationStartDate: offsetDays(now, -10, 0),
      registrationEndDate: offsetDays(now, 15, 18),
      venueName: "BKC Executive Suites",
      venueAddress: "G Block, Bandra Kurla Complex, Bandra East",
      city: "Mumbai",
      state: "Maharashtra",
      country: "India",
      postalCode: "400051",
      bannerImage: "/banners/hybrid-forum.svg",
      termsAndConditions: "Valid government photo ID required at venue check-in.",
      cancellationPolicy: "Tickets are transferable up to 24 hours prior.",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Business"),
      title: "Planzo Product Leadership Forum",
      description:
        "Hybrid leadership forum connecting product executives in Hyderabad and remote attendees worldwide via interactive live stream.",
      eventCode: "EVT-2026-HYDPL5",
      eventType: "HYBRID",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 150,
      availableSpots: 95,
      amount: 1999,
      currency: "INR",
      startDate: offsetDays(now, 21, 5),
      endDate: offsetDays(now, 21, 13),
      registrationStartDate: offsetDays(now, -2, 0),
      registrationEndDate: offsetDays(now, 20, 18),
      venueName: "HITEC Convention Pavilion",
      venueAddress: "Plot 14, Madhapur, HITEC City",
      city: "Hyderabad",
      state: "Telangana",
      country: "India",
      postalCode: "500081",
      onlineMeetingUrl: "https://meet.planzo.in/product-leadership-forum",
      bannerImage: "/banners/hybrid-forum.svg",
      termsAndConditions:
        "In-person passes include lunch; virtual passes receive interactive Q&A access.",
      cancellationPolicy:
        "Full refund up to 5 days prior; switch between in-person and online anytime.",
    },
    {
      organizerId: ownerSeedAdmin,
      categoryId: catByName.get("Community"),
      title: "Delhi Tech & Startup Mixer",
      description:
        "Evening networking mixer for engineers, designers, and early-stage builders in NCR with optional remote lightning talks.",
      eventCode: "EVT-2026-DELMX6",
      eventType: "HYBRID",
      status: "PUBLISHED",
      visibility: "PUBLIC",
      totalSpots: 120,
      availableSpots: 60,
      amount: 0,
      currency: "INR",
      startDate: offsetDays(now, 25, 12),
      endDate: offsetDays(now, 25, 15),
      registrationStartDate: offsetDays(now, -1, 0),
      registrationEndDate: offsetDays(now, 24, 18),
      venueName: "Connaught Place Commons",
      venueAddress: "Block B, Inner Circle, Connaught Place",
      city: "New Delhi",
      state: "Delhi",
      country: "India",
      postalCode: "110001",
      bannerImage: "/banners/workshop-studio.svg",
      termsAndConditions: "Limited seating on a first-come, first-served basis.",
      cancellationPolicy: "Please cancel if unable to attend so waitlisted guests can join.",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Technology"),
      title: "Enterprise Architecture Executive Briefing",
      description:
        "Invite-only private briefing on multi-region resilience, zero-trust security, and compliance automation.",
      eventCode: "EVT-2026-PRVEB7",
      eventType: "ONLINE",
      status: "PUBLISHED",
      visibility: "PRIVATE",
      totalSpots: 30,
      availableSpots: 18,
      amount: 4999,
      currency: "INR",
      startDate: offsetDays(now, 18, 10),
      endDate: offsetDays(now, 18, 13),
      registrationStartDate: offsetDays(now, -2, 0),
      registrationEndDate: offsetDays(now, 17, 18),
      onlineMeetingUrl: "https://meet.planzo.in/enterprise-briefing-private",
      bannerImage: "/banners/tech-summit.svg",
      termsAndConditions: "NDA acknowledgment required before joining.",
      cancellationPolicy: "Non-refundable; seat transfers within organization allowed.",
    },
    {
      organizerId: ownerLeadAdmin,
      categoryId: catByName.get("General"),
      title: "Internal Mentor Onboarding Retreat",
      description:
        "Private in-person orientation for newly onboarded Planzo community mentors and chapter leads.",
      eventCode: "EVT-2026-PRVMR8",
      eventType: "OFFLINE",
      status: "PUBLISHED",
      visibility: "PRIVATE",
      totalSpots: 25,
      availableSpots: 15,
      amount: 0,
      currency: "INR",
      startDate: offsetDays(now, 28, 4),
      endDate: offsetDays(now, 28, 11),
      registrationStartDate: offsetDays(now, -1, 0),
      registrationEndDate: offsetDays(now, 26, 18),
      venueName: "Koregaon Park Retreat Center",
      venueAddress: "Lane 7, Koregaon Park",
      city: "Pune",
      state: "Maharashtra",
      country: "India",
      postalCode: "411001",
      bannerImage: "/banners/workshop-studio.svg",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Technology"),
      title: "Chennai Robotics & IoT Expo",
      description:
        "Upcoming hardware prototyping expo featuring embedded systems demos, drone telemetry labs, and edge AI showcases.",
      eventCode: "EVT-2026-DRFT09",
      eventType: "OFFLINE",
      status: "DRAFT",
      visibility: "PUBLIC",
      totalSpots: 200,
      availableSpots: 200,
      amount: 599,
      currency: "INR",
      startDate: offsetDays(now, 35, 4),
      endDate: offsetDays(now, 35, 13),
      registrationStartDate: offsetDays(now, 2, 0),
      registrationEndDate: offsetDays(now, 34, 18),
      venueName: "Tidel Tech Convention Hall",
      venueAddress: "4 Rajiv Gandhi Salai, Taramani",
      city: "Chennai",
      state: "Tamil Nadu",
      country: "India",
      postalCode: "600113",
      bannerImage: "/banners/tech-summit.svg",
    },
    {
      organizerId: ownerSeedAdmin,
      categoryId: catByName.get("Business"),
      title: "Q1 2027 Strategy Offsite",
      description:
        "Draft hybrid planning offsite for regional organizers and operations leads.",
      eventCode: "EVT-2027-DRFT10",
      eventType: "HYBRID",
      status: "DRAFT",
      visibility: "PRIVATE",
      totalSpots: 50,
      availableSpots: 50,
      amount: 999,
      currency: "INR",
      startDate: offsetDays(now, 45, 5),
      endDate: offsetDays(now, 46, 12),
      registrationStartDate: offsetDays(now, 5, 0),
      registrationEndDate: offsetDays(now, 43, 18),
      venueName: "Jaipur Heritage Conference Hub",
      venueAddress: "MI Road, Panch Batti",
      city: "Jaipur",
      state: "Rajasthan",
      country: "India",
      postalCode: "302001",
      onlineMeetingUrl: "https://meet.planzo.in/q1-strategy-offsite",
      bannerImage: "/banners/hybrid-forum.svg",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Technology"),
      title: "Monsoon Outdoor Hackathon",
      description:
        "36-hour outdoor campus hackathon (cancelled due to severe weather advisory).",
      eventCode: "EVT-2026-CANC11",
      eventType: "OFFLINE",
      status: "CANCELLED",
      visibility: "PUBLIC",
      totalSpots: 100,
      availableSpots: 78,
      amount: 299,
      currency: "INR",
      startDate: offsetDays(now, 12, 4),
      endDate: offsetDays(now, 13, 16),
      registrationStartDate: offsetDays(now, -15, 0),
      registrationEndDate: offsetDays(now, 10, 18),
      venueName: "Baner Eco Campus",
      venueAddress: "Survey 24, Baner Road",
      city: "Pune",
      state: "Maharashtra",
      country: "India",
      postalCode: "411045",
      bannerImage: "/banners/tech-summit.svg",
      cancellationPolicy:
        "All paid registrations receive an automatic 100% refund within 5 business days.",
    },
    {
      organizerId: ownerPrimary,
      categoryId: catByName.get("Workshop"),
      title: "TypeScript 5 Deep Dive Webinar",
      description:
        "Completed technical session exploring type-level programming, satisfies, and strict API contracts.",
      eventCode: "EVT-2026-COMP12",
      eventType: "ONLINE",
      status: "COMPLETED",
      visibility: "PUBLIC",
      totalSpots: 300,
      availableSpots: 12,
      amount: 499,
      currency: "INR",
      startDate: offsetDays(now, -20, 11),
      endDate: offsetDays(now, -20, 14),
      registrationStartDate: offsetDays(now, -35, 0),
      registrationEndDate: offsetDays(now, -21, 18),
      onlineMeetingUrl: "https://meet.planzo.in/ts5-deep-dive",
      bannerImage: "/banners/workshop-studio.svg",
    },
    {
      organizerId: ownerLeadAdmin,
      categoryId: catByName.get("Community"),
      title: "Ahmedabad Builders Meetup 2026",
      description:
        "Completed community meetup bringing together local software builders and designers.",
      eventCode: "EVT-2026-COMP13",
      eventType: "OFFLINE",
      status: "COMPLETED",
      visibility: "PUBLIC",
      totalSpots: 60,
      availableSpots: 0,
      amount: 0,
      currency: "INR",
      startDate: offsetDays(now, -10, 11),
      endDate: offsetDays(now, -10, 14),
      registrationStartDate: offsetDays(now, -25, 0),
      registrationEndDate: offsetDays(now, -11, 18),
      venueName: "SG Highway Co-Work Hub",
      venueAddress: "Prahlad Nagar, SG Highway",
      city: "Ahmedabad",
      state: "Gujarat",
      country: "India",
      postalCode: "380015",
      bannerImage: "/banners/hybrid-forum.svg",
    },
  ];

  let createdEvents = 0;
  for (const seedEvent of seedEvents) {
    const res = await eventsCollection.updateOne(
      { eventCode: seedEvent.eventCode },
      {
        $setOnInsert: {
          ...seedEvent,
          createdAt: now,
          updatedAt: now,
        },
      },
      { upsert: true },
    );
    createdEvents += res.upsertedCount;
  }

  console.log(
    JSON.stringify(
      {
        status: "ok",
        seededUsers: createdUsers,
        totalUsers: await usersCollection.countDocuments(),
        seededCategories: createdCategories,
        totalCategories: await categoriesCollection.countDocuments(),
        seededEvents: createdEvents,
        totalEvents: await eventsCollection.countDocuments(),
        credentials: {
          admins: [
            { email: "admin@planzo.in", password: "Admin@1234" },
            { email: "events.lead@planzo.in", password: "Admin@1234" },
          ],
          users: [
            { email: "aarav.sharma@planzo.in", password: "User@1234" },
            { email: "priya.patel@planzo.in", password: "User@1234" },
            { email: "rohan.verma@planzo.in", password: "User@1234" },
          ],
        },
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
}

run().catch(async (err) => {
  console.error("Seed failed:", err instanceof Error ? err.message : err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
