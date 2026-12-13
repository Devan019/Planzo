# Planzo — Test Report

**Runner:** Vitest v5.1.2  
**Result:** ✅ 481 passed / 0 failed across 74 test files  
**Duration:** 48.47s  
**Run date:** 2025-07-12  
**Command:** `cd website && npm run test`

---

## Summary

| Metric | Value |
|---|---|
| Test files | 74 |
| Total tests | 481 |
| Passed | 481 |
| Failed | 0 |
| Skipped | 0 |
| Duration | 48.47s |

---

## Results by Category

### Unit Tests — `src/`

| File | Suite | Tests | Status |
|---|---|---|---|
| `src/app/api/health/route.test.ts` | Health route | 2 | ✅ |
| `src/app/page.test.tsx` | HomePage | 1 | ✅ |
| `src/components/admin/admin-ai-agent-launcher.test.tsx` | AdminAiAgentLauncher | 3 | ✅ |
| `src/components/admin/admin-ai-assistant.test.tsx` | AdminAiAssistant UI workflow | 7 | ✅ |
| `src/components/auth/forgot-reset-password-ui.test.tsx` | Forgot & Reset Password UI | 9 | ✅ |
| `src/components/auth/login-form.test.tsx` | LoginForm | 6 | ✅ |
| `src/components/auth/login-form-google.test.tsx` | LoginForm Google OAuth | 5 | ✅ |
| `src/components/auth/register-form.test.tsx` | RegisterForm | 5 | ✅ |
| `src/components/bookings/my-bookings-workspace.test.tsx` | MyBookingsWorkspace | 2 | ✅ |
| `src/components/dashboard/dashboard-sidebar.test.tsx` | DashboardSidebar | 1 | ✅ |
| `src/components/events/event-detail-view.test.tsx` | EventDetailView & EventBookingPanel | 5 | ✅ |
| `src/components/events/events-workspace.test.tsx` | EventsWorkspace | 5 | ✅ |
| `src/components/events/organize-events-workspace.test.tsx` | OrganizeEventsWorkspace | 6 | ✅ |
| `src/components/layout/navbar.test.tsx` | Navbar | 6 | ✅ |
| `src/components/ui/status-badge.test.tsx` | StatusBadge | 3 | ✅ |
| `src/lib/auth/config.test.ts` | Auth config | 11 | ✅ |
| `src/lib/auth/google-oauth.test.ts` | Google OAuth helpers | 13 | ✅ |
| `src/lib/auth/password.test.ts` | Password hashing utilities | 7 | ✅ |
| `src/lib/auth/password-reset.test.ts` | Password reset | 9 | ✅ |
| `src/lib/auth/route-protection.test.ts` | Route protection | 6 | ✅ |
| `src/lib/auth/validation.test.ts` | Auth validation | 10 | ✅ |
| `src/lib/db/mongoose.test.ts` | Mongoose connection | 8 | ✅ |
| `src/lib/db/transactions.test.ts` | Transaction support | 4 | ✅ |
| `src/lib/email/password-reset-email.test.ts` | Password reset email template | 3 | ✅ |
| `src/lib/email/resend.test.ts` | Resend email client | 7 | ✅ |
| `src/lib/env.test.ts` | Env config | 3 | ✅ |
| `src/lib/events/cancellation-service.test.ts` | Cancellation service | 4 | ✅ |
| `src/lib/events/category-validation.test.ts` | Category validation | 4 | ✅ |
| `src/lib/events/client.test.ts` | Events client | 6 | ✅ |
| `src/lib/events/code.test.ts` | Event & ticket code generation | 4 | ✅ |
| `src/lib/events/completion-job.test.ts` | Completion cron job | 3 | ✅ |
| `src/lib/events/event-creation-validation.test.ts` | Event creation validation | 32 | ✅ |
| `src/lib/events/query.test.ts` | Event query helpers | 3 | ✅ |
| `src/lib/events/validation.test.ts` | Event validation | 24 | ✅ |
| `src/models/booking.test.ts` | Booking model | 2 | ✅ |
| `src/models/event.test.ts` | Event model | 3 | ✅ |
| `src/models/event-category.test.ts` | EventCategory model | 2 | ✅ |
| `src/models/event-creation-schema.test.ts` | Event creation schema | 9 | ✅ |
| `src/models/ticket-attendees.test.ts` | Ticket attendees model | 2 | ✅ |
| `src/models/user-google-oauth.test.ts` | User Google OAuth model | 5 | ✅ |
| `src/models/user-password-reset.test.ts` | User password reset model | 4 | ✅ |
| `src/tools/events/create-event.tool.test.ts` | create_event tool | 17 | ✅ |

**Unit subtotal: 42 files · 262 tests**

---

### Integration Tests — `tests/integration/`

| File | Suite | Tests | Status |
|---|---|---|---|
| `tests/integration/admin/admin-ai-api.test.ts` | Admin AI API | 9 | ✅ |
| `tests/integration/auth/forgot-reset-password.test.ts` | Forgot & Reset Password | 11 | ✅ |
| `tests/integration/auth/google-oauth.test.ts` | Google OAuth Auth.js | 12 | ✅ |
| `tests/integration/auth/proxy.test.ts` | Auth proxy | 5 | ✅ |
| `tests/integration/auth/register.test.ts` | Register | 6 | ✅ |
| `tests/integration/auth/register-email.test.ts` | Register email confirmation | 3 | ✅ |
| `tests/integration/auth/session.test.ts` | Session management | 10 | ✅ |
| `tests/integration/bookings/cancel-booking.test.ts` | Cancel booking | 10 | ✅ |
| `tests/integration/bookings/get-my-bookings.test.ts` | Get my bookings | 7 | ✅ |
| `tests/integration/events/add-seats.test.ts` | Add seats | 8 | ✅ |
| `tests/integration/events/book-event.test.ts` | Book event | 10 | ✅ |
| `tests/integration/events/book-event-attendees.test.ts` | Book event attendees | 4 | ✅ |
| `tests/integration/events/book-event-email.test.ts` | Book event email | 4 | ✅ |
| `tests/integration/events/categories.test.ts` | Event categories | 4 | ✅ |
| `tests/integration/events/complete-events-cron.test.ts` | Complete events cron | 2 | ✅ |
| `tests/integration/events/create-event.test.ts` | Create event | 8 | ✅ |
| `tests/integration/events/delete-event.test.ts` | Delete event | 5 | ✅ |
| `tests/integration/events/event-creation-contract.test.ts` | Event creation contract | 16 | ✅ |
| `tests/integration/events/get-event-by-id.test.ts` | Get event by ID | 3 | ✅ |
| `tests/integration/events/get-events.test.ts` | Get events list | 4 | ✅ |
| `tests/integration/events/get-organize-events.test.ts` | Get organizer events | 6 | ✅ |
| `tests/integration/events/search-events.test.ts` | Search events | 6 | ✅ |
| `tests/integration/events/update-event.test.ts` | Update event | 9 | ✅ |
| `tests/integration/health/health.test.ts` | Health check | 2 | ✅ |
| `tests/integration/tools/create-event-tool.test.ts` | create_event tool (integration) | 4 | ✅ |

**Integration subtotal: 25 files · 177 tests**

---

### Unit Tests — `tests/unit/`

| File | Suite | Tests | Status |
|---|---|---|---|
| `tests/unit/tools/booking-management-tools.test.ts` | Booking management tools | 4 | ✅ |
| `tests/unit/tools/event-management-tools.test.ts` | Event management tools | 11 | ✅ |
| `tests/unit/tools/groq-adapter.test.ts` | Groq adapter | 13 | ✅ |

**Unit (tools) subtotal: 3 files · 28 tests**

---

### End-to-End Tests — `tests/e2e/`

| File | Suite | Tests | Status |
|---|---|---|---|
| `tests/e2e/auth/auth-ui.spec.tsx` | Authentication UI pages | 4 | ✅ |
| `tests/e2e/bookings/bookings-ui.spec.tsx` | Bookings & Event Booking UI | 3 | ✅ |
| `tests/e2e/events/events-ui.spec.tsx` | Events UI page | 6 | ✅ |
| `tests/e2e/health/health-check.spec.tsx` | Health check feature | 1 | ✅ |

**E2E subtotal: 4 files · 14 tests**

---

## Notable Test Cases

### Business Rule Coverage

| Business Rule | Test File | Key Test |
|---|---|---|
| Unique event code | `create-event.test.ts`, `event-creation-contract.test.ts` | Rejects duplicate `eventCode` with 409 |
| Ticket count ≥ 1, integer, ≤ available | `book-event.test.ts` | Rejects fractional, zero, negative, and over-capacity ticket counts with 400 |
| No booking past events | `book-event.test.ts` | Returns 400 when `startDate` has already passed |
| Booking record stored correctly | `book-event.test.ts` | Verifies `totalAmount = price × tickets`, locked at booking time |
| Cancellation owner-only | `cancel-booking.test.ts` | Returns 403 when a different user attempts to cancel |
| Cancellation before event starts | `cancel-booking.test.ts` | Returns 400 when event has already started |
| Cannot cancel twice | `cancel-booking.test.ts` | Returns 409 on second cancel attempt |
| Seat restoration on cancel | `cancel-booking.test.ts` | `availableSpots` incremented by `totalTickets` |

### Atomicity & Rollback Coverage

| Scenario | Test File | Key Test |
|---|---|---|
| Booking rolled back when ticket write fails | `book-event.test.ts` | `availableSpots` unchanged, booking record absent after simulated failure |
| Booking rolled back when booking write fails | `book-event.test.ts` | Same invariants verified with simulated `Booking.create` failure |
| Cancel rollback on event update failure | `cancel-booking.test.ts` | Booking status reverted when event `$inc` fails |
| Idempotent booking deduplication | `book-event.test.ts` | Second request with same `idempotencyKey` returns existing booking, no seat double-decrement |

### Auth Coverage

| Scenario | Test File |
|---|---|
| Credentials sign-in success and redirect | `register.test.ts`, `session.test.ts` |
| Rejects wrong password | `session.test.ts` |
| Google OAuth — `email_verified: false` rejected | `google-oauth.test.ts` |
| Google OAuth — tampered state rejected | `google-oauth.test.ts` |
| Password reset — token invalidated after use | `forgot-reset-password.test.ts` |
| Pre-reset sessions invalidated after password change | `forgot-reset-password.test.ts` |
| Expired JWT cookie rejected | `session.test.ts`, `google-oauth.test.ts` |
| Route protection redirects unauthenticated users | `route-protection.test.ts` |

### AI Agent Coverage

| Scenario | Test File |
|---|---|
| Read-only tools execute without confirmation | `admin-ai-api.test.ts` |
| Mutating tools return preview + `confirmationToken` | `admin-ai-api.test.ts` |
| Confirm endpoint validates token before executing | `admin-ai-api.test.ts` |
| LLM cannot supply protected fields (`organizerId`, `eventCode`, etc.) | `groq-adapter.test.ts` |
| Tool chain limit (5 calls) enforced | `admin-ai-api.test.ts` |

---

## Notes

- **stderr output** seen during the run is intentional — tests that verify error-path handling (expired JWTs, cancelled OAuth flows, bad state cookies, simulated DB failures) trigger library-level error logging as a side effect of exercising those paths. All 481 assertions still passed.
- Tests run against an **in-memory mock** of Mongoose and NextAuth — no live database or external service is required.
- The `jsdom` environment warning (`jsdom was created 74 times`) is a performance hint from Vitest, not a failure. It has no effect on correctness.
