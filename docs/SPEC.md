# Spec: Event Ticket Booking System

- [x] Reviewed

**Status:** drafted without an interview, on 2026-12-13, from the kata brief and `docs/ASSUMPTIONS.md` (A#1 to A#24, agreed). It adds no rules of its own. Points first left open were decided at the morning review and are referenced as A#25–A#36.

**If we fall behind:** the agreed cut list also applies to this spec (Playwright, frontend polish, extra component tests, My Bookings grouping, the admin past-events toggle, in that order). The slice order stays the same.

## Overview

This is a REST API (Express, TypeScript, PostgreSQL) and a React SPA. Logged-in users can browse upcoming events, search them and book tickets. Admins can manage events and seats. Seat counts must stay correct when requests arrive at the same moment.

## Conventions (apply to every slice)

| Topic | Rule |
|---|---|
| References | A#n means a section of ASSUMPTIONS.md. |
| Started / upcoming | An event has **started** when server time (UTC) is at or after its start time. It is **upcoming** while its start time is later than server time (A#15). The server clock decides every time-based rule. |
| Time format | ISO 8601 with an offset (`Z` or `+05:30`). A timestamp without an offset gets a 400 (A#8, A#10). |
| Money | Whole paise in the API and the database. Only the frontend converts to and from rupees (A#9). |
| Errors | Every error is `application/problem+json` in the RFC 9457 shape, with `code` and, for validation errors, `errors[]` (A#19). Tests check `status` and `code`, never the wording. |
| 400 vs 409 | 400 when the request is wrong on its own. 409 when the request is valid but clashes with the current data (A#19). |
| Seat changes | Seats only ever change by a fixed amount (+n or -n), under the event-row lock. The event row is always locked before any booking row (A#17, A#18). |
| Check order | 401, then 403, then 400 (bad id or body), then 404, then 409 (A#28). |

### API surface

| Endpoint | Login | Role | Slice |
|---|---|---|---|
| `POST /api/auth/register` | public | none | 2 |
| `POST /api/auth/login` | public | none | 2 |
| `GET /api/events` (`?includePast=true`) | yes | any (`includePast` is admin only) | 3 |
| `GET /api/events/search` | yes | any (`includePast` is admin only) | 3 |
| `GET /api/events/:id` (named in A#16) | yes | any (A#32) | 3 |
| `POST /api/events` | yes | admin | 3 |
| `PUT /api/events/:id` | yes | admin | 3 |
| `DELETE /api/events/:id` (soft delete) | yes | admin | 3, cascade in 4 |
| `POST /api/events/:id/book` `{ "tickets": n }` | yes | any, admins included (A#3) | 4 |
| `POST /api/events/:id/add-seats` `{ "seats": n }` | yes | admin | 4 |
| `GET /api/bookings/me` | yes | any | 4 |
| `POST /api/bookings/:id/cancel` | yes | owner only (A#20) | 4 |

Shapes (field names and success codes per A#33):

```
Event:   { id, code, name, venue, category, startsAt, pricePaise, seatsAvailable }
Booking: { id, status: "confirmed"|"cancelled", tickets, totalPricePaise, bookedAt,
           event: { id, code, name, venue, category, startsAt },
           eventCancelledByOrganiser: boolean }
Login:   200 { token, user: { id, name, email, role } }          (A#26)
```

### Error codes

The codes `EVENT_CODE_TAKEN`, `MALFORMED_JSON`, `ROUTE_NOT_FOUND`, `PAYLOAD_TOO_LARGE` and `INTERNAL_ERROR` are fixed by A#19. The others are proposed names (A#33).

| Status | Codes |
|---|---|
| 400 | `VALIDATION_FAILED` (with `errors[]`), `MALFORMED_JSON`, `SEATS_NOT_EDITABLE`, `EVENT_IN_PAST` |
| 401 | `UNAUTHENTICATED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN` |
| 404 | `ROUTE_NOT_FOUND`, `EVENT_NOT_FOUND`, `BOOKING_NOT_FOUND` |
| 409 | `EMAIL_TAKEN`, `EVENT_CODE_TAKEN`, `INSUFFICIENT_SEATS`, `EVENT_STARTED`, `BOOKING_ALREADY_CANCELLED`, `SEAT_CAP_EXCEEDED` |
| 413 | `PAYLOAD_TOO_LARGE` |
| 500 | `INTERNAL_ERROR` |

---

## Slice 1: Skeleton (CP1)

**Goal:** an app that refuses to start with bad settings, returns problem+json for every error, and is checked by CI on every push. The database is not wired up yet.

**Settings check (A#21)**
- [x] S1-01 With `JWT_SECRET` missing, startup fails before the server listens, with an error that names `JWT_SECRET`.
- [x] S1-02 A 31-character `JWT_SECRET` is rejected. A 32-character one is accepted.
- [x] S1-03 With `JWT_EXPIRES_IN` unset, the expiry is `24h`.
- [x] S1-04 An invalid `JWT_EXPIRES_IN` (for example `soon`) fails startup with an error that names it.
- [x] S1-05 The check runs before the server accepts any request: a bad setting means no server.
- [x] S1-06 The code contains no fallback secret. `.env.example` holds only a placeholder and a note on how to generate a real secret.

**Central error handler (A#19)**
- [x] S1-07 A request body that isn't valid JSON returns 400 problem+json with `MALFORMED_JSON`, not HTML.
- [x] S1-08 An unknown route returns 404 problem+json with `ROUTE_NOT_FOUND`, not HTML.
- [x] S1-09 A body over the size limit returns 413 problem+json with `PAYLOAD_TOO_LARGE` (the limit is A#36).
- [x] S1-10 An unexpected thrown error returns 500 with only `title: "Internal server error"` and `code: INTERNAL_ERROR`. The response contains nothing from the real error: no message, stack trace or SQL.
- [x] S1-11 For that 500, the server logger receives the real error, its stack trace, and the request method and path.

**CI**
- [x] S1-12 CI runs on every push. It runs the typecheck, all tests and coverage (`text`, `html`, `json-summary`, v8 provider; A#22), and fails if any step fails.
- [x] S1-13 `GET /api/health` needs no login and returns 200 `{ "status": "ok" }` when the API and the database answer, or 503 problem+json `SERVICE_UNAVAILABLE` when the database doesn't, logging the real error (A#37).

**Tests:** unit tests for `loadConfig(env)`, written as a plain function (S1-01 to S1-04). An API test for each of S1-07 to S1-11; for S1-10 and S1-11, the logger is a fake that the test can inspect.
**Out of scope:** the database, migrations, auth, any domain endpoint, coverage thresholds (A#36).

---

## Slice 2: Auth and test database

**Goal:** people can register and log in, every protected route requires a valid JWT, the role is read from the database, and admin routes are guarded. The API tests run against real PostgreSQL with the real migrations.

**2a. Register and log in (A#1, A#2, A#13)**
- [x] S2-01 Registering with a valid name, email and password creates a **normal user**.
- [x] S2-02 A `role` in the register body is rejected with 400 `VALIDATION_FAILED`, and never creates an admin (A#27).
- [x] S2-03 The name is trimmed. An empty name, or one longer than 100 characters, returns 400 with a `name` field error.
- [x] S2-04 An invalid email returns 400 with an `email` field error.
- [x] S2-05 A password of 7 or 129 characters returns 400 with a `password` field error. Passwords of 8 and 128 characters are accepted.
- [x] S2-06 The email is stored trimmed and in lowercase. Registering `Foo@x.com` when `foo@x.com` exists returns 409 `EMAIL_TAKEN`.
- [x] S2-07 Passwords are stored only as a salted hash: two users with the same password have different stored hashes, and no response ever contains a password or hash.
- [x] S2-08 Logging in with the correct email (letter case ignored) and password returns a token (the response shape is A#26).
- [x] S2-09 A wrong password and an unknown email return identical 401 `INVALID_CREDENTIALS` bodies.
- [x] S2-10 A login request with a missing email or password returns 400.

**2b. Tokens and guards (A#14, A#21)**
- [x] S2-11 The token is HS256 and contains only `sub` (the user id), `iat` and `exp`. `exp` follows `JWT_EXPIRES_IN`.
- [x] S2-12 A protected endpoint called without a Bearer token returns 401 `UNAUTHENTICATED`. Only register and login are public.
- [x] S2-13 Expired, tampered, wrong-secret, `alg: none` and other-algorithm tokens each return 401.
- [x] S2-14 A valid token whose user no longer exists returns 401.
- [x] S2-15 The role is read from the database on every request. A user promoted in the database gains admin access with the token they already have, and loses it when demoted.
- [x] S2-16 A non-admin calling an admin-only endpoint gets 403 `FORBIDDEN`. An admin gets through.

**2c. Test database (A#22)**
- [x] S2-17 The API test setup refuses to run unless the database name ends in `_test`.
- [x] S2-18 Before the API suite starts, the setup resets the test database and applies the project's real migrations. The schema is never created any other way.
- [x] S2-19 Every table except the migrations table is truncated (`RESTART IDENTITY CASCADE`) before each API test.
- [x] S2-20 The `api` Vitest project runs one file at a time. The `unit` project runs in parallel.
- [x] S2-21 The unique email rule is enforced by a database index, shown by a test that writes to the database without going through the service.
- [x] S2-22 PostgreSQL comes from Docker Compose locally. CI runs the API tests against the same image.

**Tests:** unit tests for the auth service with an in-memory user repository (A#24). API tests for S2-01 to S2-16. S2-16 uses a test-only admin route until Slice 3 adds real ones.
**Out of scope:** refresh tokens, server-side logout, promoting users through an endpoint (A#13), rate limiting, email verification.

---

## Slice 3: Events (no booking interaction yet)

**Goal:** admins create, update and soft-delete events. Logged-in users list upcoming events and search them.

**3a. Create (A#4 to A#6, A#9, A#17)**
- [x] S3-01 An admin creating an event with all the fields gets back the created event and its id.
- [x] S3-02 The code is stored trimmed and in uppercase. A code outside `A-Z 0-9 -`, or not 3 to 20 characters long, returns 400.
- [x] S3-03 A code that clashes with an existing one, letter case ignored, returns 409 `EVENT_CODE_TAKEN` with a `code` field error.
- [x] S3-04 A category other than `concert`, `conference`, `sports` or `theatre` returns 400.
- [x] S3-05 A start time at or before server time now returns 400 `EVENT_IN_PAST`. A start time without an offset returns 400.
- [x] S3-06 `pricePaise` must be a whole number of 0 or more. 0 is accepted. A negative or fractional value returns 400 (the upper bound is A#30).
- [x] S3-07 Starting seats must be a whole number from 1 to 150,000. 0, 150,001 and 2.5 return 400. 150,000 is accepted.
- [x] S3-08 A missing or blank name or venue returns 400 (length limits are A#30).
- [x] S3-09 A non-admin creating an event gets 403.

**3b. Update (A#4, A#6, A#17)**
- [x] S3-10 An admin can change the code, name, venue, category, start time and price (partial vs full replacement is A#31).
- [x] S3-11 A body containing a seat field returns 400 `SEATS_NOT_EDITABLE`, which names the field and points to `add-seats`. Nothing changes.
- [x] S3-12 Changing the code to one used by another event, including a deleted one, returns 409. Keeping the event's own code is not a clash.
- [x] S3-13 Moving the start time into the past returns 400. Nothing changes.
- [x] S3-14 An event that has started can still have its other fields edited.
- [x] S3-14a An event that has started can't have its start time changed: a different `startsAt` returns 409 `EVENT_STARTED` and changes nothing. Resending its current start time is still accepted (A#31).
- [x] S3-15 Updating an unknown or deleted event returns 404. A non-admin gets 403.

**3c. Soft delete (A#16, without the booking parts)**
- [x] S3-16 After an admin deletes an event, it is missing from the list, from search, and from `includePast=true`.
- [x] S3-17 `GET`, `PUT` and `DELETE` on a deleted event return 404, the same as for an unknown id.
- [x] S3-18 A deleted event's code stays taken: creating a new event with it returns 409.
- [x] S3-19 A non-admin deleting an event gets 403.

**3d. List and search (A#10, A#15)**
- [x] S3-20 `GET /api/events` returns only upcoming events, earliest first, then by name. An event starting exactly now is excluded.
- [x] S3-21 Sold-out upcoming events are still listed.
- [x] S3-22 With `includePast=true`, an admin also sees started and past events. Deleted events stay hidden.
- [x] S3-23 A non-admin sending `includePast` with any value gets 403 `FORBIDDEN`.
- [x] S3-24 `name` and `venue` match part of the text, letter case ignored. `category` must match exactly.
- [x] S3-25 `from` and `to` include both ends (`from` ≤ start ≤ `to`), compared as UTC moments. So do `minPrice` and `maxPrice`, given in paise.
- [x] S3-26 When several filters are given, an event must match all of them. With no filters, search returns exactly what the list returns.
- [x] S3-27 Each of these returns 400: `from` later than `to`, `minPrice` higher than `maxPrice`, a negative price, a timestamp that can't be read or has no offset, and an unknown category.
- [x] S3-28 `GET /api/events/:id` returns a non-deleted event. A deleted or unknown event returns 404 (visibility of started events is A#32).

**Tests:** unit tests for the event service (code normalisation, the past-date rule, the seat range, the PUT seat rejection) with a fake repository and an injected clock. API tests for every AC. A test that writes to the database directly shows the unique code index. Each time-based rule has its own API test (A#15).
**Out of scope:** pagination (A#10), changing seats through PUT or lowering capacity (A#17), cancelling bookings when an event is deleted (Slice 4), adding categories.

---

## Slice 4: Bookings

**Goal:** booking, cancelling and adding seats never oversell or lose seats under simultaneous requests, and users see their full booking history.

**4a. Book (A#3, A#12, A#18)**
- [x] S4-01 A valid `tickets` value creates a `confirmed` booking with the tickets, `totalPricePaise` (the price at booking time × tickets) and `bookedAt`.
- [x] S4-02 Seats available drop by exactly the number of tickets. Booking all the remaining seats leaves 0.
- [x] S4-03 A `tickets` value that is 0, negative, fractional or missing returns 400. Seats available don't change.
- [x] S4-04 More tickets than seats available returns 409 `INSUFFICIENT_SEATS`. Seats available don't change.
- [x] S4-05 Booking an event that has started returns 409 `EVENT_STARTED`. Seats available don't change.
- [x] S4-06 Booking an unknown or deleted event returns 404.
- [x] S4-07 Admins can book. One user booking the same event twice gets two separate records.
- [x] S4-08 Changing an event's price later doesn't change `totalPricePaise` on existing bookings.
- [x] S4-09 The database rejects any write that would make `seats_available` negative (check constraint, tested by a direct write).

**4b. Add seats (A#7)**
- [x] S4-10 An admin adding 1 to 10,000 seats raises seats available by exactly that amount.
- [x] S4-11 0, 10,001 or a fractional amount returns 400. Seats available don't change.
- [x] S4-12 A result above 150,000 returns 409 `SEAT_CAP_EXCEEDED` and changes nothing. A result of exactly 150,000 is accepted.
- [x] S4-13 Adding seats to an event that has started returns 409 `EVENT_STARTED`. An unknown or deleted event returns 404. A non-admin gets 403.

**4c. Cancel (A#12, A#18, A#20)**
- [x] S4-14 The owner cancelling a confirmed booking for an upcoming event sets it to `cancelled` and returns all of its tickets to seats available.
- [x] S4-15 Other bookings for the same event are unaffected.
- [x] S4-16 The owner cancelling an already cancelled booking gets 409 `BOOKING_ALREADY_CANCELLED`. A booking whose event has started gets 409 `EVENT_STARTED`.
- [x] S4-17 Another user's booking returns 404 with a body identical to the one for an unknown id. The same holds when that booking is already cancelled or its event has started (404, not 409), and when the caller is an admin.
- [x] S4-18 A malformed booking id returns 400.
- [x] S4-19 In every rejected case, seats available and the booking status don't change.

**4d. My Bookings (A#11, A#12, A#16)**
- [x] S4-20 `GET /api/bookings/me` returns all of the caller's bookings, including cancelled ones, newest first, and nobody else's.
- [x] S4-21 Each booking includes its status, tickets, total, booking time and the event's details, even when the event has been deleted.
- [x] S4-22 `eventCancelledByOrganiser` is true only when the event was deleted before it started. That holds even on a booking the user had already cancelled. It is false when the event was deleted after it started.

**4e. Deleting an event that has bookings (A#16)**
- [x] S4-23 Deleting an upcoming event sets every `confirmed` booking to `cancelled` and returns their tickets to seats available.
- [x] S4-24 Deleting an event that has started leaves its bookings exactly as they were.
- [x] S4-25 The soft delete and the cancellations happen all or nothing: if any step fails, the event and its bookings are left unchanged.

**Tests (A#16, A#18)**

All simultaneous-request tests run on real PostgreSQL with a connection pool at least as large as the number of requests fired at once.

| Test | Expectation | Red first? |
|---|---|---|
| Last seats | 5 seats left, 10 one-ticket bookings released together, repeated over several rounds. Exactly 5 succeed and 5 fail, seats available ends at 0, and exactly 5 confirmed bookings exist. | **Yes.** It is committed and seen failing against the unlocked read-check-write version, and that run is the red commit. Then the lock is added. |
| Book, then delete | The booking ends up cancelled and seats available return to the starting count. | no |
| Delete, then book | The booking gets 404 and seats available don't change. | no |
| Delete and bookings together | No confirmed booking is left on the deleted upcoming event, and seats available equal the starting count. | no |
| Cancel and delete together, repeated | No deadlock error in any run. The booking ends up `cancelled`, and its tickets are counted back exactly once. | no |

Unit tests for the booking service cover the ticket-count rule and the cancel check order, using fakes.
**Out of scope:** partial cancellation, merging bookings, per-person limits (A#12), refunds and payments, a "cancelled by organiser" status (A#16).

---

## Slice 5: Seed (A#13)

**Goal:** one command that can be run again safely and makes both roles and a realistic catalogue available straight away.

- [x] S5-01 The seed creates an admin from `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD`. If that account already exists, the seed updates it.
- [x] S5-02 The seed creates a normal demo user from the `DEMO_USER_*` variables. If that account already exists, the seed updates it.
- [x] S5-03 A missing credential variable stops the seed with a message naming it. No credentials are in the code, and `.env.example` lists the names with placeholder values.
- [x] S5-04 The sample events cover all four categories. Their dates are relative to when the seed runs and spread over roughly 1 to 4 months, so the demo stays populated through 2–3 weeks of interviews (A#13).
- [x] S5-05 One sample event is sold out: it is created with a few seats, which are then all booked as the demo user. It shows 0 seats, and the demo user has a confirmed booking for it.
- [x] S5-06 Running the seed again duplicates nothing. Sample events whose codes already exist aren't created again or edited; the only changes the seed makes to them are restoring deleted samples and selling out the sold-out sample again (S5-07, A#34).
- [x] S5-07 Running the seed again after a sample event was deleted restores it (clears `deleted_at`, same code). Bookings the deletion cancelled stay cancelled. The sold-out sample is sold out again afterwards (A#34).

**Tests:** API-project tests run the seed twice against the test database and check the counts and the effect of S5-01 to S5-06.
**Out of scope:** an endpoint for promoting users, undoing admin edits to sample events.

---

## Slice 6: Frontend

**Goal:** a responsive React and Tailwind SPA that covers every flow in the brief. It mirrors the server's rules only for display, and the server still decides (A#15). The visual direction is A#35.

**6a. Auth (A#14, A#21)**
- [ ] S6-01 A visitor who isn't logged in sees the login page, with a one-line description of the app, the login form and a link to register.
- [ ] S6-02 The "Log in as demo user" button appears only when the frontend build has the demo credentials set. It logs in through `POST /api/auth/login`.
- [ ] S6-03 A successful login stores the token and goes to the upcoming events page. Wrong credentials show an error message.
- [ ] S6-04 The registration form shows the server's field errors next to the matching fields. A successful registration logs the user in and goes to the events page (A#26).
- [ ] S6-05 Any 401 response clears the token and sends the user to the login page.
- [ ] S6-06 Logging out clears the token and shows the login page.
- [ ] S6-06a On load, the login page calls `GET /api/health`. Until it answers, it shows "Waking the server up, about a minute…" and keeps the form disabled, then enables it (A#37).

**6b. Events and booking (A#8 to A#10, A#15)**
- [ ] S6-07 The events page lists upcoming events with name, venue, category, date and time in the browser's time zone, the price formatted as ₹, and seats available.
- [ ] S6-08 The search panel filters by name, venue, category, date range and price range. Prices are typed in ₹ and sent in paise.
- [ ] S6-09 A picked `from` date is sent as 00:00:00.000 and a `to` date as 23:59:59.999, in the browser's time zone and with the offset.
- [ ] S6-10 When nothing matches, an empty state is shown.
- [ ] S6-11 Book is disabled when an event is sold out, or has started by the browser's clock. It updates while the page stays open, without a reload.
- [ ] S6-12 The ticket-count input accepts only whole numbers from 1 to seats available. Any other value disables confirming.
- [ ] S6-13 A successful booking confirms to the user and shows the new seats available. A rejected one shows a message chosen by the error `code`.

**6c. My Bookings (A#11, A#12, A#16)**
- [ ] S6-14 Bookings are grouped by event, newest first, and each shows its status as text (not colour alone).
- [ ] S6-15 Cancel appears only on confirmed bookings whose event hasn't started. Cancelling updates the status shown.
- [ ] S6-16 Bookings for an event deleted before it started show "This event was cancelled by the organiser."

**6d. Admin (A#7, A#15, A#17)**
- [ ] S6-17 Admin screens and links appear only for admins (the role comes from A#26).
- [ ] S6-18 Admins can create events. The price is typed in ₹ (up to 2 decimals), and invalid amounts are rejected before sending.
- [ ] S6-19 The edit form has no seats field. Server errors, such as a code clash, are shown on the matching field.
- [ ] S6-20 Admins can delete events, after confirming a warning that confirmed bookings will be cancelled (A#35), and add seats, with server errors shown.
- [ ] S6-21 A "show past events" toggle reveals started events, marked "Started" with Book disabled, and they can still be edited or deleted.

**6e. Cross-cutting**
- [ ] S6-22 The layout works at 375, 768, 1024 and 1440 px without horizontal scrolling. Every control can be used from the keyboard and shows a visible focus indicator.

**Tests (A#23):** Vitest and React Testing Library, with MSW standing in for the API. These plain functions are written test-first: date-range conversion, rupees ↔ paise, and the booking rules (Book disabled, Cancel shown, ticket count valid). Component tests cover the Book button, the ticket input, Cancel visibility and 401 handling. CI also runs the frontend typecheck and tests. A Playwright smoke test of the demo flow is optional.
**Out of scope:** public browsing (A#14), pagination, dark mode, offline support.

---

## Slice 7: Delivery

**Goal:** a live, documented, reviewable submission.

- [ ] S7-01 The frontend, API and PostgreSQL are deployed. The migrations are applied, and the seed has been run with credentials kept in the platform's environment settings (Render for the API and static frontend, Neon for the database, A#37).
- [ ] S7-02 The live login page shows the demo button, and both the admin and demo logins work.
- [ ] S7-03 The README explains the project and covers local setup for the backend and frontend: Docker Compose, the env file, migrations, the seed, running the app and running the tests.
- [ ] S7-04 The README includes screenshots of the main screens.
- [ ] S7-05 The README has a "My AI Usage" section.
- [ ] S7-06 The README gives the live URL and the admin and demo credentials (A#13).
- [ ] S7-06b A scheduled GitHub Action runs the seed against production every night, restoring deleted samples and re-selling the sold-out one, using credentials stored as GitHub Actions secrets. The README mentions it next to the published admin credentials (A#13).
- [ ] S7-06a The README explains, next to the live link, that the first request after an idle period takes about a minute while the free API wakes up (A#37).
- [ ] S7-07 The README includes a test report with the final results and the coverage summary.
- [ ] S7-08 The README includes the "for a real product" notes: public browsing (A#14), capacity reduction (A#17) and refresh tokens (A#21).
- [ ] S7-09 The README includes the known tradeoffs: register reveals that an email exists (A#1), public admin credentials (A#13), logout only in the browser and token in `localStorage` (A#21), paise in the database (A#9), no pagination (A#10), and when to switch to one database per worker (A#22).
- [ ] S7-10 `prompts/` holds the unedited AI chat history.
- [ ] S7-11 The commit history shows red, green and refactor commits with Co-Authored-By trailers (CLAUDE.md).

**Out of scope:** custom domain, monitoring and alerting, backups.

---

## Open questions

None. All were decided at the morning review and folded into `docs/ASSUMPTIONS.md` (#25–#36).
