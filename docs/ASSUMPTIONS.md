# Assumptions

The brief leaves some details open. These are the defaults this project uses, and the reason for each.

Status: **agreed.** Every decision below was reviewed and confirmed before building started.

---

## 1. Registration fields

| Field | Rule |
|---|---|
| `name` | Required. Spaces trimmed from both ends, 1–100 characters. |
| `email` | Required. Must be a valid email address. Stored in lowercase, trimmed, and unique (`Foo@x.com` and `foo@x.com` are the same account). |
| `password` | Required. 8–128 characters. |

Logging in uses email and password. A wrong email and a wrong password return the same error.

**Why:** these are the fewest fields a booking needs. A shared error message means nobody can use the login form to find out which emails have accounts.

**Known tradeoff:** registering with an email that's already in use returns an "email already registered" error, which reveals that the account exists. This is accepted here because the message is clearer for people. The proper fix is to show the same response either way and email the address owner, which needs an email service and is out of scope.

## 2. Password rules

- Length only: at least 8 characters, at most 128.
- No rules about mixing uppercase letters, digits or symbols.
- Passwords are stored only as a salted hash, never in plain text.

**Why:** this follows NIST SP 800-63B, which favours longer passwords over forced character mixes, since those rules push people toward predictable passwords.

## 3. Admins booking tickets

Admins can book and cancel tickets like any other user. Being an admin adds powers and takes none away.

**Why:** an admin is still a person who might attend an event, and blocking them would add a rule the brief doesn't ask for.

## 4. Event code format

- The admin enters the code when creating the event.
- It's stored in uppercase with spaces trimmed. Allowed characters: `A–Z`, `0–9` and `-`. Length: 3–20 characters. Example: `COLDPLAY-MUM-27`.
- Uniqueness ignores letter case (`abc-1` clashes with `ABC-1`). Every clash returns a clear error, on create and on update.

**Why:** a code people can read is useful on tickets and in support. Making it uppercase means two codes can't differ only in letter case.

## 5. Category list

The list is fixed: `concert`, `conference`, `sports`, `theatre`. Any other value is rejected.

**Why:** these are the brief's own examples. A fixed list keeps filtering predictable, and it's easy to extend later.

## 6. No events in the past

- An event can't be created with a date and time that has already passed.
- An update can't move an event's date and time into the past.
- An event that has already started can still have its other fields edited, for example to fix a typo in the venue.

**Why:** a past event can't be booked, so creating one has no purpose. Allowing other edits still lets admins correct mistakes.

## 7. Add-seats validation

- `seats` must be a whole number from 1 to **10,000** per request.
- After adding, the event's seats available can't go above **150,000**.
- Seats can't be added to an event that has already started.
- An invalid request changes nothing and returns a clear error.

**Why:** this matches the ticket-count rule. 150,000 is above the largest stadium in India (about 132,000 seats), so no real event is blocked, while absurd values like `999999999` are rejected. The per-request cap catches typos, such as an extra zero, and the total cap stops someone reaching a huge number through many small requests. Seats on a started event can never be booked, so adding them would be meaningless.

## 8. Time zone

- Date-times are stored in UTC.
- The API sends and receives ISO 8601 timestamps that include the offset, for example `2027-01-15T19:30:00+05:30`.
- The frontend shows times in the browser's local time zone.

**Why:** with UTC storage, "has this event started?" has one answer wherever the server or the user happens to be.

## 9. Currency

- Prices are in Indian rupees (₹), with up to 2 decimal places.
- The ticket price must be 0 or more, so free events are allowed.
- **Money is stored as a whole number of paise** (₹2,500.00 is stored as `250000`), in columns named with the unit, such as `price_paise` and `total_price_paise`.
- **The API also uses whole numbers of paise.** Only the frontend converts: rupees to paise when someone types a price, and paise to rupees with `Intl.NumberFormat` for display.
- The total is the ticket price in paise at the moment of booking multiplied by the number of tickets, so it's always an exact whole number.

**Why:** this is a single-currency app for an Indian audience. JavaScript has no exact decimal type, so a decimal column either brings back floating-point errors (`0.1 + 0.2 = 0.30000000000000004`) or needs a decimal library in every calculation, and SQLite has no true decimal type at all. Whole numbers are exact in JavaScript up to about 9×10¹⁵ paise, far beyond any ticket price. Using paise in the API as well means converting in one place only, as Stripe and Razorpay do.

**Tradeoff:** a raw database value reads `250000`, not `2500.00`, and the UI has one conversion step. The `_paise` column names cover readability. This can be revisited later if needed, for example with a dedicated money type, without changing the API.

## 10. Search details

`GET /api/events/search` accepts these query parameters, all optional:

| Parameter | Match |
|---|---|
| `name` | Partial match, letter case ignored (`cold` finds "Coldplay Live"). |
| `venue` | Partial match, letter case ignored. |
| `category` | Exact match against the category list. |
| `from`, `to` | Event date-time between the two values, both ends included. See "Date range rule" below. |
| `minPrice`, `maxPrice` | Ticket price between the two values, both ends included. |

**Date range rule**

- The API compares exact moments in time and has no idea of calendar days. `from` and `to` must be full ISO 8601 timestamps that include an offset (`+05:30` or `Z`). A timestamp without an offset is rejected, because its time zone would be a guess.
- An event matches when `from ≤ event start ≤ to`, comparing moments in UTC.
- The frontend turns the dates the user picks into moments **in the browser's time zone** (the same one events are shown in, see #8):
  - `from` date becomes the start of that day: `00:00:00.000`.
  - `to` date becomes the last millisecond of that day: `23:59:59.999`.

Worked example (browser in IST, the user picks a range ending on 20 Jan 2027):

| | IST | UTC | Included? |
|---|---|---|---|
| Upper bound sent | 20 Jan 23:59:59.999 | 20 Jan 18:29:59.999 | — |
| Event at 11:00 PM on 20 Jan | 20 Jan 23:00 | 20 Jan 17:30 | **Yes** |
| Event at 12:30 AM on 21 Jan | 21 Jan 00:30 | 20 Jan 19:00 | **No** |

The second event falls on the 20th in UTC but on the 21st in IST, where the user sees it. Treating "the 20th" as a UTC day would wrongly include it, and would also drop real 20th-IST events before 5:30 AM. Converting in the browser keeps the filter matching the dates the user sees.

- When several filters are given, an event must match **all** of them.
- With no filters, search returns the same events as `GET /api/events`.
- Search covers the same events as the list, so it never shows events the list hides.
- Results are sorted by date and time, earliest first, then by name.
- These are rejected with a clear error: `from` later than `to`, `minPrice` higher than `maxPrice`, a negative price, a timestamp that can't be read, or an unknown category.
- Results aren't split into pages, given the size of this project. This is a known limitation.

**Why:** partial matching that ignores letter case is what people expect from a search box. Requiring every filter to match is how filter panels usually work.

## 11. Cancelled bookings in "My Bookings"

- "My Bookings" shows **all** of the user's bookings, including cancelled ones, newest first.
- Each booking shows its status (`confirmed` or `cancelled`).
- The **Cancel** button appears only on confirmed bookings whose event hasn't started yet.

**Why:** a booking history people can trust shows cancellations as well. The brief describes listing bookings "with a Cancel button on bookings that can still be cancelled", which assumes some bookings in the list can't be.

## 12. Limit per person

- No limit beyond the brief's rule: a whole number of tickets, at least 1, and no more than the seats available.
- One user may book the same event more than once. **Each booking is a separate record** with its own ticket count, price at booking time, booking time and status. Bookings are never merged.
- Cancelling works on one booking at a time and cancels all of its tickets. Other bookings for the same event aren't affected. Cancelling only some of a booking's tickets isn't supported.
- "My Bookings" groups bookings by event, so several bookings for one event appear together.

**Why:** adding a cap would be a business rule the brief doesn't state. The brief describes each booking as having one price at booking time, one booking time and one status, and separate records are the only way to keep that true when a price changes between purchases. Merging would also need partial cancellation, a status for half-cancelled bookings, and "create or add to" logic that has to cope with two requests at once, none of which the brief asks for. Grouping in the UI gives most of the tidiness of merging without those costs.

## 13. How someone becomes an admin

- **Everyone who registers through the app is a normal user.** Neither the API nor the form accepts a role.
- **Admins are created only by a seed command.** It creates:
  - **one admin account**, from `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD`;
  - **one demo normal user**, from `DEMO_USER_EMAIL`, `DEMO_USER_NAME` and `DEMO_USER_PASSWORD`;
  - **a few sample events**, covering all four categories. One is sold out, so the disabled "Book" button can be seen. Events can't be created with 0 seats (#17), so the seed creates it with a few seats and books all of them as the demo user, the same way a real event sells out. This also gives the demo user a booking in My Bookings.
- **Credentials always come from environment variables and are never in the code.** An `.env.example` file lists the variable names with placeholder values for local setup. In production, the real values are set in the hosting platform's environment settings.
- **The seed is safe to run again.** It updates the admin and demo user if they already exist, and adds sample events only when their event codes aren't already present. Nothing gets duplicated.
- **Sample event dates are set relative to when the seed runs, spread over roughly 1 to 4 months**, so they're always upcoming, follow the no-past-events rule (#6), and don't age out during 2–3 weeks of interviews.
- **A scheduled GitHub Action runs the seed against production every night**, using the production database URL and seed credentials stored as GitHub Actions secrets. The README mentions it.
- **The README lists the admin and demo user credentials for the live site**, so reviewers can log in as either role straight away.
- **No endpoint for promoting other users** (option D). The brief doesn't ask for one.

**Why:** a role chosen at registration lets anyone make themselves an admin, and an email allowlist gives admin to whoever registers a listed email first. A seed command is secure from the start, needs no endpoints beyond the brief's, and makes both roles testable on day one.

**Known tradeoff:** the live site's admin credentials are public in the README, so any visitor can edit or delete the sample events. Running the seed again restores deleted sample events and makes the sold-out sample sold out again (#34), but it doesn't undo other edits. The nightly run limits any damage to at most a day.

## 14. Logging in to browse events

- **Every event endpoint requires a login**, as the brief's "Events (Protected)" heading says. That includes `GET /api/events` and `GET /api/events/search`. Only `POST /api/auth/register` and `POST /api/auth/login` are public.
- **Visitors who aren't logged in see the login page first.** It includes:
  - a short line saying what the app is (browse upcoming events and book tickets);
  - the login form, plus a link to register;
  - on the live site, a **"Log in as demo user"** button.
- **How the demo button works:** it signs in through the normal `POST /api/auth/login` with the demo user's credentials. There's no separate demo endpoint. The credentials come from frontend build-time environment variables and are never in the code. The button appears only when those variables are set, so it's on for the live site and off by default elsewhere. These credentials are public anyway (see #13).
- After logging in, the user goes straight to the upcoming events page.

**Why:** the brief marks these endpoints as protected, and the brief is what's being graded. The demo button removes most of the friction for reviewers without changing the security model the brief asks for.

**For a real product (to go in the README):** I'd make browsing public, with `GET /api/events` and search open to everyone, and keep login for booking, My Bookings and admin actions. Clicking "Book" while logged out would send you to log in and then back to that event. People want to see what's on before creating an account, and making them sign up first loses many of them. The event list contains nothing sensitive, so protecting it gains no security.

## 15. What counts as an "upcoming" event

- **"Upcoming" means the event's start time is after the current server time.** An event that is starting or has started isn't upcoming.
- `GET /api/events` and `GET /api/events/search` return only upcoming events by default, sorted by date and time, earliest first.
- **Admins can add `?includePast=true`** to either endpoint to see started and past events as well. Those events appear marked "Started", with Book disabled, so admins can still edit or delete them.
- **When a non-admin sends `includePast`, the request is rejected** with a "forbidden" error. It's never silently applied, and never silently ignored. (The exact status code and format follow the error decision, still open.)

### The server decides every rule that depends on time

- **The API checks every time-based rule against the server's own clock (UTC)**, whatever the UI shows:
  - booking an event that has started is rejected (brief);
  - cancelling a booking once its event has started is rejected (brief);
  - adding seats to an event that has started is rejected (#7);
  - creating an event, or moving one, to a time in the past is rejected (#6).
- **Each of these rules has its own API test.** For example, a test books an event whose start time has passed and checks that the request is rejected and the seats available haven't changed.
- **The frontend's live disabling is only a convenience.** It disables Book and Cancel as the browser clock passes the start time, but the browser clock can be wrong or changed, so it's never relied on.

**Why:** without a way to see past events, admins could never clean them up and they'd pile up in the database. Rejecting `includePast` from non-admins makes the permission rule obvious and easy to test, where ignoring it silently could hide a bug in a client. Only the server's clock can be trusted for time-based rules.

## 16. Deleting an event that has bookings

- **Deleting hides the event instead of erasing it (soft delete).** `DELETE /api/events/:id` sets a `deleted_at` time on the event. From then on:
  - it's left out of every list and search, including the admin's `includePast=true`;
  - every endpoint addressed to it (`GET`, `PUT`, `DELETE`, `book`, `add-seats`) responds as if it doesn't exist.
- **Its bookings are kept:**
  - **Upcoming event:** every `confirmed` booking becomes `cancelled`, and its tickets go back to seats available.
  - **Event that has already started:** bookings stay exactly as they are, since the event happened.
- **There are still only two booking statuses, `confirmed` and `cancelled`**, as the brief says. No "cancelled by organiser" status is added.
- **My Bookings still shows a deleted event's details** (name, venue, date) on that user's bookings. When the event was deleted **before it started**, the booking also gets the note "This event was cancelled by the organiser." The note comes from the event (its `deleted_at` is earlier than its start time), not from the booking. So it's true even on a booking the user had already cancelled themselves. Events deleted after they started get no note.
- **Event codes stay taken after deletion.** A new event can't reuse a deleted event's code, because old bookings still point to it.

### Deleting in a single all-or-nothing step, safe from bookings made at the same moment

- **Marking the event deleted and cancelling its bookings happen in one database transaction.** Either both happen or neither does.
- **Deleting and booking can't overlap.** Both operations lock the event's database row before reading it, so one always waits for the other to finish:
  - **booking finishes first:** the deletion that follows sees the new booking and cancels it as well;
  - **deletion finishes first:** the booking that follows sees the event as deleted and is rejected.
- **So a booking can never slip in after the cancel step.** After both finish, an upcoming deleted event never has a `confirmed` booking.
- **Tests:**
  - one test for each order (book then delete, delete then book) checking the result above;
  - a test that fires deletion and several bookings **at the same time** and checks that no `confirmed` booking is left on the deleted event and that seats available is correct.

**Why:** this matches what a real ticketing site does when an organiser cancels. Bookings stay visible and become cancelled instead of disappearing, the brief's booking records are kept, and admins can still clean up (#15). Doing it in one all-or-nothing step with a lock closes the gap where a booking made at the same moment could survive on a deleted event.

## 17. How seats are set and changed

- **Starting seats are set when an event is created** (`POST /api/events`): a whole number from 1 to **150,000**, the same total cap as #7. The 10,000 per-request cap from #7 doesn't apply here, because the starting seats are the event's whole capacity (a stadium event may need more than 10,000).
- **`PUT /api/events/:id` can't change seats.** It edits the event code, name, venue, category, date and time, and ticket price. A request that includes a seat field is **rejected with a clear error** naming the field and pointing to `add-seats`. It's never silently ignored, or the admin would think it worked.
- **After creation, seats change only by fixed amounts:**
  - booking: down by the number of tickets;
  - cancelling (by the user, or by deletion, #16): up by the booking's tickets;
  - `add-seats`: up by the amount requested (#7).

  Each change adds or subtracts a set amount under the event-row lock from #16 and never writes an absolute number, so no update can overwrite another.

**Why:** the brief already has `add-seats` for changing seats, so `PUT` doesn't need to. Letting `PUT` write the seat count would let an admin's stale page overwrite bookings made in the meantime, so the same tickets could be sold twice. Allowing only fixed changes avoids that without extra locking or version checks on `PUT`.

**For a real product (to go in the README):** lowering capacity or closing sales early isn't supported. Adding it would mean storing the event's total capacity and working out seats available as capacity minus tickets booked, with capacity never allowed below what's already booked. Seats available would then be calculated rather than stored, which is a data model change and is left for the future.

## 18. Bookings made at the same moment, and the order locks are taken in

### The booking runs in one transaction

`POST /api/events/:id/book` happens in a single database transaction:

1. Lock the event's row with `SELECT … FOR UPDATE`.
2. Check the rules: the event isn't deleted, hasn't started, and has enough seats available for a valid ticket count.
3. Subtract the tickets from seats available, as a fixed change (#17).
4. Save the booking.
5. Commit, which releases the lock.

If any check fails, the transaction is rolled back and nothing changes.

### Database rule as a safety net

A check constraint on the events table, `seats_available >= 0`, means the database itself refuses any change that would oversell, even if the code has a bug.

### The same lock order everywhere: event row first, then bookings

Every operation that changes seats or bookings locks in the same order: **the event row first, then any booking rows.**

| Operation | What gets locked |
|---|---|
| Book | the event, then the new booking is saved |
| Add seats | the event only |
| Delete event (#16) | the event, then its confirmed bookings |
| Cancel booking | read the booking **without a lock** to find its event; lock **the event**; then lock **the booking** and check its status again (it may have changed meanwhile) |

**Why:** if cancel locked the booking first and then the event while delete locked the event first and then the bookings, each could end up holding the lock the other needs, so both would wait forever (a deadlock). One order for every operation makes that impossible.

### Tests for bookings made at the same moment

- **They run against real PostgreSQL**, with a **connection pool larger than 1** (at least as many connections as the requests fired at once). With only one connection, the requests would simply queue and the test would pass without proving anything. This applies to every test of simultaneous requests, including the delete-versus-booking test in #16.
- **The last-seats test:** an event has 5 seats left, and 10 requests for 1 ticket each are fired at once (all released together so they really overlap). Expected: exactly 5 succeed, 5 are rejected, seats available ends at 0, and exactly 5 confirmed bookings exist.
- **It's shown failing first.** The test is committed and run **before** the lock exists, against the plain read-check-write version. It must fail there, proving it catches the oversell. Then the lock is added and it passes. To make that first failure reliable rather than lucky, the test fires many requests at once and repeats the round several times. That failing run is the "red" commit in the history.
- **The lock order is tested** by running cancel and delete on the same event at the same time, repeatedly. Every run must finish without a deadlock error, and the result must be consistent: the booking ends up `cancelled` and its tickets are counted back exactly once.

**Why:** a lock on the event row gives every seat change the same simple pattern: book, cancel, add-seats and delete all lock the event first. That pattern is easy to explain and to test. The check constraint guards against bugs. Testing against real PostgreSQL with several connections, after first seeing the test fail without the lock, is what proves the protection works rather than just assuming it does.

## 19. Error status codes and response format

### Status codes

| Status | When |
|---|---|
| **400 Bad Request** | The request itself is invalid: a missing or malformed field, a request body that isn't valid JSON, a ticket count that isn't a whole number of at least 1, a seat field in `PUT` (#17), a date in the past (#6), `from` later than `to`, or an unknown category. |
| **401 Unauthorized** | No login token, an invalid or expired token, or a wrong email or password at login. |
| **403 Forbidden** | Logged in but not allowed: a non-admin calling an admin endpoint or sending `includePast` (#15). |
| **404 Not Found** | The event or booking doesn't exist, the event is deleted (#16), or the route doesn't exist. |
| **409 Conflict** | The request is valid but clashes with the current state: an event code already taken (#4), an email already registered (#1), more tickets than seats available, the event has started, the booking is already cancelled, or a seat cap would be exceeded (#7). |
| **413 Payload Too Large** | The request body is bigger than the size limit. |
| **500 Internal Server Error** | Anything unexpected. |

**Choosing between 400 and 409:** is the request wrong on its own (400), or would it be fine if the data were different (409)?

### Response format: RFC 9457 "Problem Details"

Every error response has the content type `application/problem+json` and this shape:

```json
{
  "type": "https://<app>/problems/event-code-taken",
  "title": "Event code already in use",
  "status": 409,
  "detail": "Event code COLDPLAY-27 is already in use.",
  "code": "EVENT_CODE_TAKEN",
  "errors": [{ "field": "code", "message": "Already in use." }]
}
```

- `type`, `title`, `status` and `detail` are the standard's own fields. `code` is a fixed error name, and `errors` lists problems field by field (validation errors only). Both are extensions the standard allows.
- The frontend and the tests check `code`, never `title` or `detail`, so wording can change without breaking anything.

### One error handler for everything, including Express's own errors

- **Every error goes through one central error handler**, so every error response is problem+json.
- **This includes errors Express produces itself, which by default come back as HTML:**
  - **a request body that isn't valid JSON:** the JSON body parser's error is turned into 400 `MALFORMED_JSON`;
  - **a route that doesn't exist:** a catch-all at the end of the routes returns 404 `ROUTE_NOT_FOUND`;
  - **a body over the size limit:** the body parser's error is turned into 413 `PAYLOAD_TOO_LARGE`.
- **500 errors:**
  - **The client gets only a generic problem:** `"title": "Internal server error"`, `"code": "INTERNAL_ERROR"`, with no message, stack trace, SQL or other internal details.
  - **The server logs the real error in full**: the error, its stack trace, and the request's method and path.
- **Tests, one for each:**
  - an invalid JSON body returns 400 problem+json with `MALFORMED_JSON`, not HTML;
  - an unknown route returns 404 problem+json with `ROUTE_NOT_FOUND`, not HTML;
  - a body over the limit returns 413 problem+json with `PAYLOAD_TOO_LARGE`;
  - an unexpected thrown error returns 500 with the generic body, the response contains **nothing** from the real error, and the server's logger **was** given the real error.

**Why:** RFC 9457 is a published standard, which makes it easier to defend than a format we made up. With one handler, clients never get an HTML page where they expect JSON. Logging the real error on the server keeps failures traceable without exposing anything to the client.

## 20. Cancelling someone else's booking

- **A booking that isn't yours looks exactly like one that doesn't exist: 404**, with the same response body in both cases.
- **This applies to admins too.** The brief says only the user who made a booking can cancel it, so an admin cancelling someone else's booking also gets 404.
- **Booking IDs are random UUIDs**, not counting numbers, so they can't be guessed. A malformed ID gets 400 (the request is wrong on its own, see #19). That reveals nothing about which bookings exist.

### Order of checks in `POST /api/bookings/:id/cancel`

1. **Find the booking by ID *and* the current user together**, in a single query and without a lock (#18). **No match → 404.** Ownership is part of the query, not a separate check after it.
2. Lock the event row, then the booking row (the lock order from #18).
3. **Only now check its state:**
   - already cancelled → **409**;
   - the event has started → **409**.
4. Mark the booking `cancelled`, add its tickets back to seats available, and commit.

**The order matters:** if the state checks ran before the ownership lookup, someone else's cancelled booking would return 409 instead of 404, revealing that it exists.

**Tests:**
- another user's booking returns 404, with a body identical to a booking ID that doesn't exist;
- another user's **already cancelled** booking returns 404, **not** 409;
- another user's booking for an event that **has started** returns 404, **not** 409;
- an admin cancelling another user's booking returns 404;
- the owner cancelling an already cancelled booking returns 409, and an event that has started also returns 409;
- in every rejected case, seats available and the booking's status are unchanged.

**Why:** with ownership inside the lookup, there's no separate permission check to forget. Doing it before any state check means the response never depends on someone else's data.

## 21. Login tokens

- **One JWT, no refresh token.** Login returns a signed token, and the frontend sends it as `Authorization: Bearer <token>` on every protected request.
- **The frontend stores it in `localStorage`.** When a request comes back 401 (token expired or invalid), the frontend clears the token and sends the user to the login page.
- **The token contains only the user's ID** (`sub`), plus its issue and expiry times. **The role is looked up from the database on each request**, never trusted from the token, so a role change applies immediately.
- **Signing:** HS256, with the secret from `JWT_SECRET`. The algorithm is **fixed when tokens are checked**, so a token that names any other algorithm, including `none`, is rejected.
- **Expiry is a setting, not hardcoded:** `JWT_EXPIRES_IN` takes a duration such as `24h` or `30m`. **The default is `24h`.**
- **The app refuses to start when the settings are wrong.** Settings are read and checked once at startup, before the server starts accepting requests. The app stops with a clear message if:
  - `JWT_SECRET` is missing;
  - `JWT_SECRET` is shorter than **32 characters** (256 bits, matching HS256's key size);
  - `JWT_EXPIRES_IN` is set but isn't a valid duration.

  **The code has no fallback secret.** `.env.example` holds only a placeholder and a note on generating a real one.
- **Tests** for the settings check (a plain function from environment values to settings):
  - a missing `JWT_SECRET` raises an error that names it;
  - a 31-character secret is rejected and a 32-character one is accepted;
  - leaving `JWT_EXPIRES_IN` out gives `24h`, and an invalid value raises an error;
  - startup runs this check before it begins accepting requests, so a bad setting means no server.
- **Token tests:** a valid token is accepted; expired, tampered, wrong-secret and `alg: none` tokens all get 401.

**Why:** this is the brief's "token-based authentication (e.g., JWT)" in its simplest form. Looking the role up in the database avoids trusting stale data inside the token. A missing or default secret is a classic way for forged tokens to work in production, so the app refusing to start is safer than starting with a weak secret.

**Known tradeoff:** logout happens only in the browser. A token taken before logout keeps working until it expires. `localStorage` can also be read by a script injected into the page (XSS), a risk React's default escaping limits.

**For a real product (to go in the README):** short access tokens plus refresh tokens stored on the server, renewed on each use and kept in httpOnly cookies, so logout really ends the session and stolen tokens stop working quickly.

## 22. How the tests are set up

### Two kinds of tests

| Kind | What it tests | Database | Runs |
|---|---|---|---|
| **Unit tests** | Business rules in the services (ticket count, past events, unique codes, cancelling) and helpers (money in paise, the settings check). | **None.** Repositories are replaced by in-memory fakes passed in through the constructor (#24). | **In parallel**, the Vitest default. |
| **API tests** | Real HTTP requests through Express (Supertest): routes, logins and permissions, error formats (#19), locks and requests arriving together (#16, #18). | **Real PostgreSQL**, in a separate test database. | **One file at a time** (see below). |

The brief's "in-memory database is not sufficient" applies to the running app. The API tests cover the real database.

- **Test runner:** Vitest, set up as two projects (`unit` and `api`), so each can have its own parallel setting.
- **Test PostgreSQL:** run with Docker Compose locally, and the same image in the automated build (CI).

### API test files run one at a time

- Vitest normally runs test files in parallel, which would let one API test file empty the tables while another is in the middle of a test. So the `api` project turns off running files in parallel: **one API test file runs at a time, against one test database.**
- Inside a file, the tests for requests arriving together still use a **connection pool larger than 1** (#18). Running one file at a time limits only how many files run at once, not how many connections a test uses.
- **Why this instead of a separate database or schema for each worker:**
  - **Simpler:** one test database, one migration run, nothing to create or clean up for each worker.
  - **More reliable race tests:** the concurrency tests in #16 and #18 are timing-sensitive. Other files hitting the same PostgreSQL in parallel would compete for connections and CPU, adding noise to the very timing these tests check.
  - **Cost:** the API suite is slower. At this project's size, that's seconds, not minutes.
  - **When to change:** if the API suite takes longer than about 2 minutes, switch to one database per worker.
- Tables are **emptied before each API test** (`TRUNCATE … RESTART IDENTITY CASCADE`), except the table that records which migrations have run.

### The test database gets the real migrations

- **Before the API suite starts, a one-time setup step resets the test database and runs the project's real migrations on it**, the same files production gets. The schema is never created any other way (no schema push, no "sync").
- So the tests check the schema production actually runs, including the database rules (such as `seats_available >= 0`, #18) and unique indexes (event codes, #4; emails, #1).
- **Safety guard:** the test setup **refuses to run** unless the database URL points to a database whose name ends in `_test`. Emptying tables against the wrong database would wipe real data, so this guard makes that impossible.

### Coverage

- **Coverage reporting is on**, through Vitest's built-in coverage (`v8` provider), combining unit and API tests.
- **Reports produced:**
  - `text`: a summary in the terminal;
  - `html`: a browsable report;
  - `json-summary`: the totals.
- The README's test report includes the final test results and the coverage summary.

**Why:** fast unit tests with fakes keep red-green-refactor quick. API tests on real PostgreSQL with the real migrations check what actually ships. Running API files one at a time keeps that reliable without per-worker databases.

## 23. Frontend testing

- **Vitest with React Testing Library**, with the API faked using **MSW (Mock Service Worker)**. These tests run in the frontend's own Vitest project, in parallel.
- **Plain functions are written test-first**, keeping red-green-refactor going on the frontend:
  - **date-range conversion** (#10): a picked `from` date becomes the start of that day and a `to` date becomes its last millisecond, in the browser's time zone, sent with the offset;
  - **rupees ↔ paise** (#9): turning what's typed into paise, formatting paise as ₹ for display, and rejecting invalid input;
  - **booking rules:** whether Book is disabled (sold out, or started by the browser's clock), whether Cancel appears, and whether a ticket count is valid. These mirror the server's rules for display only; the server still decides (#15).
- **Component tests** for where those rules show on screen:
  - the Book button disabled when sold out or started;
  - the ticket-count input;
  - Cancel shown only on bookings that can still be cancelled;
  - a 401 clears the token and sends the user to the login page (#21).
- **One Playwright smoke test is optional.** It follows the demo user's flow (log in → book → My Bookings → cancel) and is written only if the work is ahead of schedule.

**Why:** the brief asks for test-first development "especially for the backend". The frontend's own rules sit in a few plain functions and components, so testing those covers the risk without slowing the work. The date-range conversion is the subtlest piece of frontend logic and gets tested first.

## 24. Tech stack

- **Backend:** Node.js with **TypeScript** and **Express**.
- **Database:** **PostgreSQL** in development, tests and production (#18).
- **Frontend:** **React** with **Tailwind CSS**, as the brief requires.

**Why Express rather than NestJS:** NestJS's decorators and built-in dependency injection handle the wiring between layers behind the scenes. With Express, the layers (routes → controllers → services → repositories) and the dependency injection are written by hand, usually wired together in one place where the app starts. That makes the SOLID structure visible in the code and easy to explain: each class's dependencies come in through its constructor, so tests can swap them out. The cost is a little more setup code that NestJS would have generated.

---

Sections 25–36 were decided at the morning review of `docs/OPEN-QUESTIONS.md` (the old OQ number is shown in brackets).

## 25. Database library and migrations [OQ-16]

- **Kysely** for queries, with the **`pg`** driver, and **Kysely's built-in migrator** for migrations.
- Migrations are hand-written TypeScript files, each with `up` and `down`, run by `npm run migrate`. The schema is never created or changed any other way (#22).
- Row locks use Kysely's `.forUpdate()` inside a transaction (#18).

**Why:** Kysely stays close to SQL, so repositories read clearly, and it supports the locks directly. Prisma would need raw SQL for the locks and tempts a schema push.

## 26. Register and login responses [OQ-1, OQ-2]

- **`POST /api/auth/login`** → `200 { token, user: { id, name, email, role } }`.
- **`POST /api/auth/register`** → `201 { token, user: { id, name, email, role } }`. The user is logged in straight away and goes to the events page.
- The frontend reads the role from `user.role` **only to decide what to show**. The server still looks the role up on every request (#21).

## 27. Unknown fields and query values [OQ-6]

- **A body or query field the endpoint doesn't define is rejected** with 400 `VALIDATION_FAILED`, naming the field. For example, `role` on register is rejected, not ignored.
- `includePast` accepts only `true` or `false`. Any other value gets 400 (from admins; non-admins get 403 first, see #28).

**Why:** the same principle as #17: nothing is silently ignored, so a client never thinks something worked when it didn't.

## 28. Order of checks [OQ-8]

Every request is checked in this order, and the first failure decides the response:

1. **401** (not logged in, or the token is invalid)
2. **403** (not allowed, e.g. a non-admin on an admin endpoint)
3. **400** (bad body, query or id)
4. **404** (the event or booking doesn't exist, isn't yours (#20), or is deleted)
5. **409** (clashes with current state, in #18's order: deleted, then started, then seats)

## 29. Settings beyond #21 [OQ-11, OQ-19, OQ-20, OQ-21]

- **`DATABASE_URL`** is **required** and checked at startup like `JWT_SECRET`.
- **`CORS_ORIGIN`** (the frontend's address) is added to the startup check when the frontend is wired in.
- **`PORT`** is optional, defaults to 3000, and must be a whole number from 1 to 65535.
- **Empty values count as not set**, and **every invalid setting is reported at once**.
- The hosting platform is chosen at CP3. The seed is run once by hand after the first deploy.

## 30. Event ids and field limits [OQ-3, OQ-4]

- **Event ids are UUIDs**, like booking ids (#20). A malformed id gets 400.
- **Name and venue** are trimmed and must be 1–200 characters.
- **Ticket price** is a whole number of paise from 0 to **100,000,000** (₹10 lakh), rejecting absurd values as #7 does for seats.

## 31. How `PUT /api/events/:id` updates [OQ-5]

- **Partial update:** only the fields sent change, and at least one editable field must be sent.
- **Resending an event's current start time isn't a change**, so it's accepted even after the event has started.
- **Once an event has started, its start time can't be changed at all**: a different `startsAt` gets **409 `EVENT_STARTED`** and nothing changes. Moving it back into the future would reopen booking on an event that already began. Its other fields stay editable (#6).
- **An upcoming event can still be moved**, but only to a time in the future (#6). Moving an upcoming event that has bookings also moves their cancel deadline, since cancelling is allowed until the event starts. That is accepted as part of rescheduling.

**Why 409:** the request is valid on its own but clashes with the event's current state (it has started), the same as booking a started event (#19).

## 32. Opening a single event [OQ-7]

- **`GET /api/events/:id` works for any logged-in user**, including for events that have started. Deleted events still return 404 (#16).

**Why:** a single event holds nothing sensitive. `includePast` (#15) controls lists, not single lookups.

## 33. Success responses, field names and error codes [OQ-15]

- **Success status codes:** 201 for create and book; 200 for reads, `PUT`, cancel and add-seats; 204 for delete.
- **Field names are camelCase** in the API (e.g. `pricePaise`, `seatsAvailable`, `startsAt`) and snake_case in the database.
- **Error codes** are those in the error-code table in `docs/SPEC.md`.

## 34. Running the seed again after sample events were deleted [OQ-10]

- **A deleted sample event is restored** by clearing its `deleted_at`. Its code stays the same, which keeps #16's "codes stay taken" rule.
- Bookings cancelled by the deletion stay `cancelled` (history isn't rewritten).
- **The seed makes the sold-out sample sold out again**, by booking its remaining seats as the demo user, so the demo always has that case.
- Other admin edits to sample events aren't undone.

## 35. Frontend design and UX details [OQ-13, OQ-14]

- **A short design session with you before Slice 6** settles the visual direction.
- **Deleting an event asks for confirmation first**, warning that its confirmed bookings will be cancelled.
- **The total in ₹ is shown before a booking is confirmed.**
- **My Bookings groups are ordered by their newest booking.**

## 36. Tooling and smaller details [OQ-9, OQ-12, OQ-17, OQ-18, OQ-22, OQ-23]

- **JSON body limit:** 100 kb.
- **Coverage:** reported, not enforced. The numbers go in the README; there's no CI threshold, since one tends to reward padding tests rather than meaningful ones.
- **Problem `type` URIs** are relative (`/problems/...`) until the live domain exists, then become absolute (a one-line change in `problem.ts`).
- **ESLint and Prettier** check the code, and run in CI.
- **Other 4xx errors raised by Express keep their own status** (e.g. 415 for an unsupported charset) instead of becoming a 500.
- **`.env.example` leaves `JWT_SECRET` empty**, with a command for generating one, so no placeholder can ever work as a known secret.

## 37. Hosting

| Part | Where | Why |
|---|---|---|
| **API** | **Render** free web service: one long-running Node process | It keeps a normal connection pool, the same setup the concurrency tests check (#18). |
| **Database** | **Neon** free tier, using its **direct** (not pooled) connection address | Render's free database expires after 30 days, a risk if interview rounds drag on. Neon's free tier doesn't expire. The API is a long-running process with its own pool, so Neon's pooler isn't needed, and its per-transaction limitations never come up. |
| **Frontend** | **Render static site** | Static sites never sleep, so the login page always loads immediately. |

- **Cost: free.** No paid plan.
- **Waking up:** Render's free API sleeps after 15 minutes without traffic, and the first request after that takes about a minute.
  - **`GET /api/health`** is public and needs no login (an exception to #14, since it carries no data). It returns 200 `{ "status": "ok" }` when the API and the database both answer. If the database doesn't answer, it returns 503 problem+json `SERVICE_UNAVAILABLE` and logs the real error.
  - **The login page calls it on load.** While waiting, it shows "Waking the server up, about a minute…" instead of looking broken, and it enables the form once the API answers.
  - **The README mentions the wake-up** next to the live link.
- **Render's health check** uses `/api/health`.
- **Migrations run against Neon** from the deploy step (`npm run migrate:prod`). The seed is run once by hand (#29).

**Known tradeoff:** the first visitor after an idle period waits about a minute, which the login page explains. A paid plan would remove the wait, but the project stays free.

## 38. Visual design

Decided in the design session before Slice 6 (#35). The full brief is **`docs/DESIGN.md`**.

- **Look:** clean and light.
- **Accent:** coral. Buttons and links use the darker `#C2412D` so text meets WCAG AA contrast.
- **Event list:** a card grid (1, 2 or 3 columns by screen size).
- **Distinguishing events without images:** a gradient and an icon per category (concert, conference, sports, theatre).
