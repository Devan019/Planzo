# Planzo — Event Management Platform

**Jump to:**
- [Problem Statement](#problem-statement)
- [Solution](#solution)
- [Tech Stack](#tech-stack)
- [System Design](#system-design)
- [Features](#features)
- [Business Rules & Enforcement](#business-rules--how-they-are-enforced)
- [Folder Structure](#folder-structure)
- [Screenshots](#screenshots)
- [CI/CD](#cicd)
- [Test Report](#test-report)
- [Demo Credentials](#demo-credentials)
- [Getting Started](#getting-started)
- [My AI Usage](#my-ai-usage)

---

## Problem Statement

Organizing and attending events involves a lot of moving parts: creating events, managing seat availability, handling bookings, and processing cancellations — all of which must stay consistent even under concurrent requests. Existing ad-hoc solutions often leave organizers with no central place to manage their events, attendees with no reliable booking history, and no mechanism to prevent overbooking or stale data. Planzo solves this by providing a full-stack platform where organizers can create and manage events, attendees can browse and book tickets, and all business rules are enforced at the data layer — not just in the UI.

---

## Solution

Planzo is a full-stack web application where:

- **Organizers** can create, update, and cancel events with full control over capacity, pricing, dates, and visibility.
- **Attendees** can browse the event catalog, book tickets, and cancel bookings before an event starts.
- **Admins** can manage the platform through a natural-language AI assistant backed by a tool-calling architecture.

The backend enforces every business rule at the database layer using atomic operations and, where available, MongoDB multi-document transactions with compensating rollback on standalone deployments.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router) |
| Language | TypeScript 5 |
| Database | MongoDB via Mongoose 9 |
| Authentication | NextAuth v5 (credentials + Google OAuth) |
| Email | Resend |
| AI / LLM | Groq SDK (Llama models) |
| Styling | Tailwind CSS 4 |
| Animation | Framer Motion |
| Validation | Custom validators + Zod 4 |
| Testing | Vitest + Testing Library |
| Password hashing | bcryptjs |

---

## System Design

### High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────────┐
│                              CLIENT (Browser)                                   │
│                                                                                 │
│   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│   │  Auth Pages  │  │ Event Pages  │  │ Booking Pages│  │  Admin AI Chat   │  │
│   │  /login      │  │  /events     │  │  /bookings   │  │  (admin only)    │  │
│   │  /register   │  │  /events/[id]│  │              │  │                  │  │
│   │  /forgot-pwd │  │  /organize   │  │              │  │                  │  │
│   └──────┬───────┘  └──────┬───────┘  └──────┬───────┘  └────────┬─────────┘  │
│          │                 │                  │                   │            │
└──────────┼─────────────────┼──────────────────┼───────────────────┼────────────┘
           │   HTTPS         │                  │                   │
           ▼                 ▼                  ▼                   ▼
┌─────────────────────────────────────────────────────────────────────────────────┐
│                        NEXT.JS SERVER  (App Router)                             │
│                                                                                 │
│  ┌──────────────────────────────────────────────────────────────────────────┐  │
│  │                         Middleware (Edge)                                │  │
│  │   NextAuth session check → route-protection.ts → redirect to /login      │  │
│  │   if unauthenticated on protected routes                                 │  │
│  └──────────────────────────────────┬───────────────────────────────────────┘  │
│                                     │                                           │
│  ┌────────────────────────────────────────────────────────────────────────────┐ │
│  │                            API Routes                                     │ │
│  │                                                                            │ │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌───────────────────────────┐ │ │
│  │  │   /api/auth/    │  │  /api/events/   │  │    /api/bookings/         │ │ │
│  │  │                 │  │                 │  │                           │ │ │
│  │  │  register       │  │  GET  (search)  │  │  POST  (create booking)   │ │ │
│  │  │  [...nextauth]  │  │  POST (create)  │  │  GET /me (my bookings)    │ │ │
│  │  │  forgot-password│  │  GET/PUT/DELETE │  │  POST /[id]/cancel        │ │ │
│  │  │  reset-password │  │    /[id]        │  │                           │ │ │
│  │  └────────┬────────┘  │  GET /organize  │  └────────────┬──────────────┘ │ │
│  │           │           │  GET /search    │               │                │ │
│  │           │           └────────┬────────┘               │                │ │
│  │           │                    │                         │                │ │
│  │  ┌─────────────────┐  ┌─────────────────┐  ┌───────────────────────────┐ │ │
│  │  │/api/event-      │  │  /api/admin/ai/ │  │    /api/cron/             │ │ │
│  │  │categories/      │  │                 │  │    complete-events         │ │ │
│  │  │  GET / POST     │  │  POST /chat     │  │    /api/health            │ │ │
│  │  │  PUT/DELETE /[id]│  │  POST /confirm  │  │                           │ │ │
│  │  └────────┬────────┘  │  GET  /memory   │  └───────────────────────────┘ │ │
│  │           │           └────────┬────────┘                                │ │
│  └───────────┼────────────────────┼─────────────────────────────────────────┘ │
│              │                    │                                             │
│  ┌───────────▼────────────────────▼─────────────────────────────────────────┐  │
│  │                         Service / Library Layer                           │  │
│  │                                                                           │  │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌─────────────┐  │  │
│  │  │  auth/       │  │  events/     │  │  db/         │  │  email/     │  │  │
│  │  │  config.ts   │  │  validation  │  │  mongoose.ts │  │  resend.ts  │  │  │
│  │  │  password.ts │  │  creation-   │  │  (cached     │  │             │  │  │
│  │  │  session.ts  │  │  service.ts  │  │  connection) │  │  Resend API │  │  │
│  │  │  password-   │  │  cancella-   │  │  transac-    │  │  (email     │  │  │
│  │  │  reset.ts    │  │  tion-service│  │  tions.ts    │  │  delivery)  │  │  │
│  │  └──────────────┘  │  code.ts     │  └──────┬───────┘  └─────────────┘  │  │
│  │                    │  query.ts    │         │                            │  │
│  │                    └──────────────┘         │                            │  │
│  └─────────────────────────────────────────────┼──────────────────────────┘  │
│                                                 │                              │
└─────────────────────────────────────────────────┼──────────────────────────────┘
                                                  │
                                                  ▼
                                   ┌──────────────────────────┐
                                   │       MongoDB Atlas       │
                                   │                          │
                                   │  Collections:            │
                                   │  ┌────────────────────┐  │
                                   │  │ users              │  │
                                   │  │ events             │  │
                                   │  │ bookings           │  │
                                   │  │ tickets            │  │
                                   │  │ eventcategories    │  │
                                   │  └────────────────────┘  │
                                   └──────────────────────────┘
```

---

### Authentication Flow

```
  Browser                  Next.js (Edge Middleware)       Auth.js          MongoDB
     │                              │                         │                │
     │── GET /bookings ────────────►│                         │                │
     │                              │  check JWT cookie       │                │
     │                              │────────────────────────►│                │
     │                              │  token valid?           │                │
     │                              │◄────────────────────────│                │
     │◄── 307 redirect /login ──────│ (if no/expired token)   │                │
     │                              │                         │                │
     │── POST /api/auth/[nextauth]  │                         │                │
     │   { email, password }       ─┼────────────────────────►│                │
     │                              │                         │ findOne(email) ►│
     │                              │                         │◄───────────────│
     │                              │                         │ bcrypt.compare  │
     │                              │                         │ set JWT cookie  │
     │◄── 200 + Set-Cookie ─────────┼─────────────────────────│                │
     │                              │                         │                │
     │   (Google OAuth path)        │                         │                │
     │── GET /api/auth/google ──────┼────────────────────────►│                │
     │◄── redirect to Google ───────┼─────────────────────────│                │
     │── Google callback ──────────►│                         │                │
     │                              │  verify email_verified  │                │
     │                              │  upsert user ──────────►│───────────────►│
     │                              │                         │◄───────────────│
     │◄── 307 redirect /events ─────┼─────────────────────────│                │
```

---

### Booking Flow (with Atomicity)

```
  Browser (Attendee)           Next.js API              MongoDB
        │                          │                       │
        │── POST /api/bookings ───►│                       │
        │   { eventId, tickets,    │                       │
        │     idempotencyKey }     │                       │
        │                          │ requireAuth()         │
        │                          │ validate tickets ≥ 1  │
        │                          │ validate integer      │
        │                          │                       │
        │                          │── findById(eventId) ─►│
        │                          │◄──────────────────────│
        │                          │                       │
        │                          │ check startDate > now │
        │                          │ check status = ACTIVE │
        │                          │ check tickets ≤       │
        │                          │   availableSpots      │
        │                          │                       │
        │                          │── atomic write: ─────►│
        │                          │   $inc availableSpots │
        │                          │   -tickets            │
        │                          │   create Booking      │
        │                          │   create Ticket(s)    │
        │                          │   (idempotencyKey     │
        │                          │    prevents duplicate)│
        │                          │◄──────────────────────│
        │◄── 201 { booking } ─────│                       │
```

---

### Cancellation Flow (with Rollback)

```
  Browser (Attendee)           Next.js API                     MongoDB
        │                          │                               │
        │── POST /api/bookings/    │                               │
        │        [id]/cancel ─────►│                               │
        │                          │ requireAuth()                 │
        │                          │── findById(bookingId) ───────►│
        │                          │◄──────────────────────────────│
        │                          │ check userId === current user │
        │                          │ check status ≠ CANCELLED      │
        │                          │── findById(eventId) ─────────►│
        │                          │◄──────────────────────────────│
        │                          │ check startDate > now         │
        │                          │ check status ≠ COMPLETED      │
        │                          │                               │
        │                          │  ┌──────────────────────────┐ │
        │                          │  │ supportsTransactions()?  │ │
        │                          │  └──────────┬───────────────┘ │
        │                          │    YES       │   NO            │
        │                          │  ┌───────────▼──────────────┐ │
        │                          │  │ MongoDB Transaction       │ │
        │                          │  │ (replica set / mongos)   │ │── startSession() ──►│
        │                          │  └───────────┬──────────────┘ │                     │
        │                          │              │  Standalone:    │                     │
        │                          │              │  sequential +   │                     │
        │                          │              │  compensate     │                     │
        │                          │              ▼                 │                     │
        │                          │── Booking.status = CANCELLED ─────────────────────►│
        │                          │── Ticket.status  = CANCELLED ─────────────────────►│
        │                          │── Event.$inc availableSpots  ─────────────────────►│
        │                          │◄──────────────────────────────────────────────────│
        │                          │  commit / rollback on error                        │
        │◄── 200 { booking, event }│                               │
```

---

### Admin AI Agent Flow

```
  Browser (Admin)            Next.js API                 Groq Cloud            MongoDB
        │                        │                            │                    │
        │── POST /api/admin/     │                            │                    │
        │        ai/chat ───────►│                            │                    │
        │   { prompt, history }  │ requireAdmin()             │                    │
        │                        │ buildRuntimeContextNote()──────────────────────►│
        │                        │  (active categories)       │◄───────────────────│
        │                        │                            │                    │
        │                        │── GroqAdapter              │                    │
        │                        │   .sendAdminPrompt() ──────►│                    │
        │                        │   (system prompt +         │                    │
        │                        │    tool schemas +          │                    │
        │                        │    history + context)      │                    │
        │                        │◄── LLM response ───────────│                    │
        │                        │   { content | toolCalls }  │                    │
        │                        │                            │                    │
        │                        │  ┌──────────────────────────────────────────┐  │
        │                        │  │ Read-only tool call?  (find_events, etc.)│  │
        │                        │  │  YES → executeTool() immediately         │  │
        │                        │  │        feed result back to LLM           │  │
        │                        │  │        (up to 5 chained calls)           │  │
        │                        │  │  NO  → createPendingAiAction()           │  │
        │                        │  │        sign confirmationToken            │  │
        │                        │  │        return preview to admin           │  │
        │                        │  └──────────────────────────────────────────┘  │
        │◄── { content,          │                            │                    │
        │      toolCalls,        │                            │                    │
        │      confirmationToken │                            │                    │
        │      requiresConfirm } │                            │                    │
        │                        │                            │                    │
        │  (admin reviews and    │                            │                    │
        │   clicks Confirm)      │                            │                    │
        │── POST /api/admin/     │                            │                    │
        │        ai/confirm ────►│                            │                    │
        │   { id, toolName,      │ requireAdmin()             │                    │
        │     arguments,         │ claimPendingAiAction()     │                    │
        │     confirmationToken }│ validate token + args      │                    │
        │                        │── executeTool() ───────────────────────────────►│
        │                        │◄───────────────────────────────────────────────│
        │◄── { ok, result } ─────│                            │                    │
```

---

### Data Model

```
┌──────────────────────┐         ┌──────────────────────────────────┐
│        User          │         │             Event                │
│──────────────────────│         │──────────────────────────────────│
│ _id: ObjectId        │◄──┐     │ _id: ObjectId                    │
│ name: String         │   │     │ organizerId: ObjectId ──────────►│ User
│ email: String unique │   │     │ categoryId:  ObjectId ──────────►│ EventCategory
│ passwordHash: String │   │     │ eventCode: String  UNIQUE        │
│ role: user|admin     │   │     │ title: String                    │
│ isActive: Boolean    │   │     │ eventType: ONLINE|OFFLINE|HYBRID │
│ passwordChangedAt    │   │     │ status: DRAFT|ACTIVE|CANCELLED.. │
└──────────────────────┘   │     │ totalSpots: Number (integer ≥ 1) │
                           │     │ availableSpots: Number           │
                           │     │ amount: Number                   │
┌──────────────────────┐   │     │ startDate / endDate: Date        │
│   EventCategory      │   │     │ registrationStart/End: Date      │
│──────────────────────│   │     └──────────────────────────────────┘
│ _id: ObjectId        │   │                      │ 1
│ name: String unique  │   │                      │
│ isActive: Boolean    │   │                      │ N
└──────────────────────┘   │     ┌──────────────────────────────────┐
                           │     │            Booking               │
                           │     │──────────────────────────────────│
                           │     │ _id: ObjectId                    │
                           └─────│ userId:  ObjectId ──────────────►│ User
                                 │ eventId: ObjectId ──────────────►│ Event
                                 │ totalTickets: Number             │
                                 │ totalAmount: Number (price×qty)  │
                                 │ currency: String (INR)           │
                                 │ status: PENDING|CONFIRMED|       │
                                 │         CANCELLED|EXPIRED        │
                                 │ idempotencyKey: String sparse    │
                                 │ createdAt: Date                  │
                                 └──────────────────────────────────┘
                                                   │ 1
                                                   │
                                                   │ N
                                 ┌──────────────────────────────────┐
                                 │             Ticket               │
                                 │──────────────────────────────────│
                                 │ _id: ObjectId                    │
                                 │ bookingId: ObjectId ────────────►│ Booking
                                 │ eventId:   ObjectId ────────────►│ Event
                                 │ ticketCode: String  UNIQUE       │
                                 │ status: PENDING|CONFIRMED|       │
                                 │         CANCELLED|EXPIRED        │
                                 │ holderName / email / contact     │
                                 └──────────────────────────────────┘
```

---

## Features

- **Event catalog** — paginated, searchable, and filterable by name, category, type, venue, date range, and price.
- **Event creation & management** — organizers can create events (ONLINE / OFFLINE / HYBRID), set capacity, ticket price, registration windows, and banner images.
- **Booking system** — attendees can book one or more tickets; seat count decrements atomically on each confirmed booking.
- **Booking history** — users can view all their bookings with status (confirmed / cancelled / expired).
- **Cancellation** — users can cancel their own bookings before the event starts; seats are restored immediately.
- **Category management** — admins can create, rename, and delete event categories.
- **AI admin assistant** — a Groq-powered chat agent that calls registered tools to create events, update them, manage capacity, fetch statistics, and query attendees via natural language.
- **Authentication** — email/password registration with bcrypt hashing, Google OAuth, forgot-password flow with time-limited reset tokens sent by email.
- **Idempotent bookings** — each booking request carries an idempotency key so duplicate submissions are safely deduplicated.
- **Cron job** — a `/api/cron/complete-events` endpoint automatically transitions past events to `COMPLETED`.
- **Health check** — `/api/health` endpoint for uptime monitoring.

---

## Business Rules & How They Are Enforced

### 1. Unique Event Code

No two events may share an event code. The `eventCode` field on the Mongoose `Event` schema carries a `unique: true` index. When an organizer submits a creation or update request, the API validates the code format first. If the code already exists, MongoDB rejects the write with a duplicate-key error (code 11000), which the API catches and surfaces as a clear `400` response:

```
{ "error": "Validation failed.", "errors": { "eventCode": "Event code already exists." } }
```

Event codes are auto-generated in the format `EVT-YYYY-XXXXXX` using a cryptographically random suffix drawn from an unambiguous alphabet (no `0`, `O`, `1`, `I`). Organizers may also supply their own code, which is uppercased and checked for uniqueness before saving.

---

### 2. Ticket Count Validation

The number of tickets requested must be:
- A whole number (integer)
- At least 1
- Not greater than `availableSpots` on the event

Validation happens in the booking API before any database write. If the count is fractional, zero, negative, or exceeds available seats, the request is rejected with `400` and a field-level error message. The `availableSpots` value on the event is never decremented unless the booking write succeeds — the decrement is applied atomically in the same operation that creates the booking record.

---

### 3. No Bookings for Past Events

Before creating a booking, the API checks `event.startDate` against the current time:

```typescript
if (new Date(existingEvent.startDate).getTime() <= Date.now()) {
  return NextResponse.json(
    { error: "Cannot book a ticket because the event has already started." },
    { status: 400 }
  );
}
```

Events whose `startDate` has passed are also automatically transitioned to `COMPLETED` by the cron job at `/api/cron/complete-events`, which prevents any further booking attempts at the model level as well.

---

### 4. Booking Record

Every successful booking is stored in the `Booking` collection with:

| Field | Description |
|---|---|
| `userId` | The authenticated user who made the booking |
| `eventId` | The event being booked |
| `totalTickets` | Number of tickets purchased |
| `totalAmount` | `ticketPrice × totalTickets` (price locked at booking time) |
| `currency` | Currency code (INR) |
| `status` | `CONFIRMED` or `CANCELLED` (starts as `PENDING` until confirmed) |
| `createdAt` | Timestamp of when the booking was made |
| `idempotencyKey` | Deduplication key to prevent double-submissions |

Ticket records are also created per-ticket in the `Ticket` collection, linked to both the booking and the event.

---

### 5. Cancellation Rules

**Only the owner can cancel:** The cancel endpoint (`POST /api/bookings/:id/cancel`) first verifies that the authenticated user's ID matches `booking.userId`. Any other user receives `403 Forbidden`.

**Only before the event starts:** The API checks `event.startDate <= Date.now()` and rejects with `400` if the event has already started.

**Cannot cancel twice:** The booking update uses an atomic filter `{ status: { $in: ["PENDING", "CONFIRMED"] } }`. If the booking is already `CANCELLED`, the filter matches nothing, and the endpoint returns `409 Conflict` with:
```
{ "error": "Booking is already cancelled." }
```

**Seat restoration:** On a successful cancellation, `availableSpots` on the event is incremented by `booking.totalTickets` in the same operation, keeping the seat count accurate.

**Atomicity:** On MongoDB replica sets the entire cancellation (booking status update + ticket status updates + seat restoration) runs inside a single multi-document transaction. On standalone `mongod` deployments, the same steps run sequentially with compensating rollback logic that reverts partial changes if any step fails.

---

## Folder Structure

```
C:\Planzo\
├── website/                        # Next.js application
│   ├── src/
│   │   ├── app/                    # App Router pages and API routes
│   │   │   ├── api/
│   │   │   │   ├── admin/ai/       # AI assistant endpoint
│   │   │   │   ├── auth/           # Register, login, forgot/reset password
│   │   │   │   ├── bookings/       # Booking creation, history, cancel
│   │   │   │   ├── cron/           # Event completion job
│   │   │   │   ├── event-categories/  # Category CRUD
│   │   │   │   ├── events/         # Event CRUD, search, organizer view
│   │   │   │   └── health/         # Health check
│   │   │   ├── bookings/           # My bookings page
│   │   │   ├── events/             # Event listing and detail pages
│   │   │   ├── organize/           # Organizer dashboard
│   │   │   ├── login/              # Login page
│   │   │   ├── register/           # Registration page
│   │   │   ├── forgot-password/    # Forgot password page
│   │   │   └── reset-password/     # Reset password page
│   │   ├── components/
│   │   │   ├── admin/              # AI assistant launcher and chat UI
│   │   │   ├── auth/               # Login, register, password forms
│   │   │   ├── bookings/           # Booking list and cancel dialog
│   │   │   ├── dashboard/          # Sidebar and content shell
│   │   │   ├── events/             # Event cards, forms, search, pagination
│   │   │   ├── layout/             # Navbar, footer, background, transitions
│   │   │   ├── providers/          # Auth session provider
│   │   │   └── ui/                 # Shared UI primitives (status badge, etc.)
│   │   ├── lib/
│   │   │   ├── admin/              # AI tool confirmation and event helpers
│   │   │   ├── auth/               # Auth config, password hashing, session, route protection
│   │   │   ├── db/                 # Mongoose connection, transaction support, migrations
│   │   │   ├── email/              # Resend email client and templates
│   │   │   └── events/             # Validation, creation service, cancellation service,
│   │   │                           #   code generation, query helpers, serialization
│   │   ├── models/                 # Mongoose schemas: User, Event, Booking, Ticket,
│   │   │                           #   EventCategory
│   │   ├── tools/                  # Admin AI tool registry and tool implementations
│   │   │   ├── events/             # create, update, delete, find, capacity, availability
│   │   │   └── bookings/           # statistics, attendee lookup
│   │   └── types/                  # Shared TypeScript types
│   ├── tests/
│   │   ├── unit/                   # Unit tests
│   │   ├── integration/            # Integration tests (API routes)
│   │   └── e2e/                    # End-to-end tests
│   └── scripts/                    # DB seed and migration scripts
├── ScreenShots/                    # UI screenshots
├── prompts/                        # AI prompt templates
├── scenarios/                      # Test scenario descriptions
└── .github/workflows               # GitHub workflows for CI/CD
```

---

## Screenshots

### Authentication
| Login | Sign Up |
|---|---|
| ![Login](ScreenShots/login.png) | ![Sign Up](ScreenShots/signup.png) |

### Events
| Event Listing | Event Detail |
|---|---|
| ![Events](ScreenShots/event-1.png) | ![Event Detail](ScreenShots/deatils-1.png) |

| Event Listing 2 | Event Create |
|---|---|
| ![Events 2](ScreenShots/event-2.png) | ![Event Create](ScreenShots/event-create.png) |

### Organizer
| Organize 1 | Organize 2 |
|---|---|
| ![Organize 1](ScreenShots/organize-1.png) | ![Organize 2](ScreenShots/organize-2.png) |

### Booking
| Book Tickets | Booking Confirmation |
|---|---|
| ![Booking 1](ScreenShots/booking-1.png) | ![Booking 2](ScreenShots/booking-2.png) |

### My Tickets & Categories
| My Tickets | Manage Categories |
|---|---|
| ![Tickets](ScreenShots/tickets.png) | ![Categories](ScreenShots/manage-category.png) |

### AI Admin Agent
| Agent Launcher | Agent Chat |
|---|---|
| ![AI Agent](ScreenShots/ai%20agent.png) | ![AI Agent Chat](ScreenShots/ai%20agent%20chat.png) |

### CI/CD Pipeline
| GitHub Actions |
|---|--|
| ![CI/CD](ScreenShots/ci-cd-2.png) | ![PR MERGE](ScreenShots/ci-cd.png) |

---

## CI/CD

Planzo uses a single GitHub Actions workflow defined in `.github/workflows/ci.yml` that runs on every push and pull request targeting `main`.

### Pipeline Steps

```
Push / PR to main
       │
       ▼
┌─────────────────────────────────────┐
│   Job: Run Tests (ubuntu-latest)    │
│                                     │
│  1. Checkout Repository             │
│     actions/checkout@v4             │
│                                     │
│  2. Setup Node.js 22                │
│     actions/setup-node@v4           │
│     (npm cache keyed on             │
│      website/package-lock.json)     │
│                                     │
│  3. Install Dependencies            │
│     npm ci                          │
│                                     │
│  4. Run Tests                       │
│     npm run test                    │
│     (Vitest — unit +                │
│      integration + e2e)             │
│                                     │
│  5. Build Project                   │
│     npm run build                   │
│     (Next.js production build)      │
└─────────────────────────────────────┘
       │
       ▼
  ✅ All steps pass → safe to deploy
  ❌ Any step fails → PR blocked
```

### What it protects

- **Tests must pass** before any code lands on `main`. A failing unit test, integration test, or type error blocks the merge.
- **Production build must succeed** — a build failure (broken import, missing env type, etc.) is caught in CI before it ever reaches a deployment environment.
- **npm ci** (not `npm install`) is used so the lockfile is strictly respected and no dependency drift is possible in CI.
- **npm cache** is restored between runs using the lockfile as the cache key, keeping install times fast.

### Workflow trigger

```yaml
on:
  push:
    branches: [main]
  pull_request:
    branches: [main]
```

Both direct pushes and PR merges to `main` are gated, so the pipeline runs regardless of how code arrives on the branch.

---

## Test Report

The full test report is in **[TEST-REPORT.md](./TEST-REPORT.md)**.

### Summary

| Metric | Value |
|---|---|
| Test files | 74 |
| Total tests | **481** |
| Passed | **481** |
| Failed | 0 |
| Duration | 48.47s |
| Runner | Vitest v5.1.2 |

All 481 tests pass with zero failures. Run them yourself:

```bash
cd website
npm run test
```

### Test categories

| Category | Files | Tests |
|---|---|---|
| Unit — `src/` (models, lib, components, tools) | 42 | 262 |
| Integration — `tests/integration/` (API routes) | 25 | 177 |
| Unit — `tests/unit/` (AI tools, Groq adapter) | 3 | 28 |
| End-to-end — `tests/e2e/` (UI + health) | 4 | 14 |
| **Total** | **74** | **481** |

### Business rules tested

Every business rule has direct integration test coverage:

| Rule | Key assertion |
|---|---|
| Unique event code | Duplicate `eventCode` rejected with 409 |
| Ticket count validation | Fractional / zero / over-capacity rejected with 400 |
| No past-event bookings | `startDate` passed → 400 |
| Booking record completeness | `totalAmount = price × tickets` verified at write time |
| Owner-only cancellation | Different user → 403 |
| Pre-start-only cancellation | Event started → 400 |
| No double cancellation | Second cancel → 409 |
| Seat restoration | `availableSpots` incremented by `totalTickets` on cancel |
| Atomic rollback | Simulated failures leave `availableSpots` and booking records unchanged |

---

## Demo Credentials

After running `npm run db:seed` the following accounts are ready to use.

### Admin Accounts

| Name | Email | Password |
|---|---|---|
| Planzo Admin | `admin@planzo.in` | `Admin@1234` |
| Events Lead Admin | `events.lead@planzo.in` | `Admin@1234` |

Admin accounts have access to the AI admin assistant and category management.

### User Accounts

| Name | Email | Password |
|---|---|---|
| Aarav Sharma | `aarav.sharma@planzo.in` | `User@1234` |
| Priya Patel | `priya.patel@planzo.in` | `User@1234` |
| Rohan Verma | `rohan.verma@planzo.in` | `User@1234` |

---

## Getting Started

```bash
# Install dependencies
cd website
npm install

# Copy environment variables
cp .env.example .env.local
# Fill in MONGODB_URI, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID/SECRET, RESEND_API_KEY, GROQ_API_KEY

# Run development server
npm run dev

# Run tests
npm test

# Seed the database
npm run db:seed
```

---

## My AI Usage

### ChatGPT
Used in the **planning phase** to design and refine prompts. Specifically, it helped brainstorm how to structure the AI admin assistant's system prompt, what tool descriptions to give the LLM so it could call them reliably, and how to phrase validation error messages consistently across the API.

### Antigravity (Gemini)
Used to **write the majority of the application code and generate test cases**. This covered the Next.js API routes, Mongoose models and schema validations, the cancellation service with transaction and rollback logic, the tool registry and individual admin tools (create, update, delete, find events; booking statistics; attendee lookup), and the Vitest unit and integration test suites.

### Gemini
Used to **design the frontend** and generate its React component code. This included the event listing and detail pages, the organizer dashboard, the booking flow, the AI assistant chat UI, and the overall visual layout with Tailwind CSS and Framer Motion animations.

### Reflection on AI Impact

AI tools removed the most time-consuming parts of the work. Instead of writing boilerplate validation functions, schema definitions, or test scaffolding by hand, those were generated in bulk and then reviewed and adjusted. This shifted the work toward higher-level decisions — what rules to enforce, how to structure the data model, how to handle edge cases like concurrent bookings or partial failures on standalone MongoDB — rather than the mechanics of typing them out.

The main discipline AI tools required was verification. Generated code is fluent but not always correct on first pass: a transaction rollback path, an off-by-one in pagination, or a missing index needed to be caught by reading the output carefully and running the tests. Using three different tools for three distinct phases (planning, backend, frontend) also helped keep each tool's context focused, which produced more reliable output than trying to do everything in one conversation.
