# Event Tickets: an event ticket booking system

A full-stack app for browsing upcoming events and booking tickets, built test-first for the Incubyte TDD kata. People register, log in, search events, book tickets and cancel bookings. Admins create, edit and delete events and add seats. Seat counts stay correct even when many people book the last seats at the same moment.

**Stack:** Node.js 24, TypeScript, Express 5, PostgreSQL 18 with Kysely, JWT login, argon2id passwords, Vitest and Supertest (backend). React 19, Vite, Tailwind CSS 4, React Router, Vitest with Testing Library and MSW (frontend). Hosted on Render, with the database on Neon.

## Live demo

| | |
|---|---|
| **App** | **https://ticket-booking-web-jgpb.onrender.com** |
| API | https://ticket-booking-api-swif.onrender.com (health: [`/api/health`](https://ticket-booking-api-swif.onrender.com/api/health)) |

> **First visit after a quiet spell:** the API runs on Render's free tier, which sleeps after 15 minutes without traffic. The first request then takes **about a minute** while it wakes up. The login page shows "Waking the server up, about a minute…" and enables the form once the API answers. After that, everything is fast.

| Login | Email | Password |
|---|---|---|
| **Demo user** (or click "Log in as demo user") | `demo@example.com` | `123456789` |
| **Admin** | `admin@example.com` | `123456789` |

**Nightly reseed.** Because the admin login is public, anyone could delete or edit the sample events. A GitHub Actions workflow ([`.github/workflows/reseed.yml`](.github/workflows/reseed.yml)) runs the seed against production every night at 02:00 IST. It restores deleted sample events and makes the sold-out sample sold out again, so a reviewer always finds a populated demo. It reads the database address and seed credentials from GitHub Actions secrets only.

## Screenshots

| Login | Events with search |
|---|---|
| ![Login page](docs/screenshots/login.png) | ![Events with search](docs/screenshots/events-search.png) |
| **Booking dialog** | **My Bookings** |
| ![Booking dialog](docs/screenshots/booking-dialog.png) | ![My Bookings](docs/screenshots/my-bookings.png) |
| **Admin** | **Events on a phone (375 px)** |
| ![Admin](docs/screenshots/admin.png) | <img src="docs/screenshots/events-mobile.png" alt="Events on a 375 px phone screen" width="260"> |

All but the admin screen are from the live site, logged in through the demo button. The admin screen is from a local run with the same seed data. Login, events, the booking dialog and My Bookings were checked at 375, 768, 1024 and 1440 px: no horizontal scrolling, nothing cut off, and a visible focus outline on every tab stop.

## Where the decisions are

- **[`docs/ASSUMPTIONS.md`](docs/ASSUMPTIONS.md):** every rule the brief left open (38 sections), each with its reason. Agreed before and during building.
- **[`docs/SPEC.md`](docs/SPEC.md):** the spec, split into slices with checkable acceptance criteria. Ticked criteria are covered by tests or were checked on the live site.
- **[`docs/DESIGN.md`](docs/DESIGN.md):** the visual design: clean and light, a coral accent, a card grid, and a gradient and icon per category.

## Bookings made at the same moment

The hardest part of the brief is never overselling: two people must not both get "the last 2 seats". Every operation that changes an event's seats or bookings (book, cancel, add seats, delete) runs in **one database transaction that first locks the event's row** with `SELECT … FOR UPDATE`. Other operations on the same event wait their turn, and the rules are checked against the current, locked row. Seats change only by a fixed amount (`seats_available - n`), never by writing back a number computed earlier. A database check constraint (`seats_available >= 0`) is a final safety net. Locks are always taken event first, then bookings, so cancel and delete can't deadlock each other (ASSUMPTIONS #16, #18).

**The race test failed first, and the git history shows it.** Booking was first built as a plain read, check and write. Then the race test went in (10 simultaneous requests for 5 seats, 5 rounds, on real PostgreSQL with a 20-connection pool). It failed on every run: **10 confirmed bookings for 5 seats**, with the counter still showing seats left because writes overwrote each other. Then the lock went in, changing only the repository, and the test has passed on every run since. See commits `37e2985` (plain version), `2defea1` (failing race test, with the observed numbers) and `3dea4b4` (the lock). Further tests cover delete-versus-booking, cancel-versus-delete (no deadlocks, tickets returned exactly once), and an all-or-nothing delete that rolls back completely when its last step fails.

## Running it locally

**Needs:** Node.js 24+, Docker.

### 1. Database

```bash
docker compose up -d        # from the repo root
```

This starts PostgreSQL 18 on **port 55432**, not 5432, so it never clashes with a PostgreSQL installed directly on the machine. It's bound to `127.0.0.1` only. It creates `ticket_booking` for development and `ticket_booking_test` for tests. It's a local throwaway database: its password comes from `LOCAL_DB_PASSWORD` (default `postgres`).

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env        # then fill it in, see below
npm run migrate             # apply the database migrations
npm run seed                # admin, demo user and six sample events
npm run dev                 # API on http://localhost:3000
```

In `.env`:
- in `DATABASE_URL`, replace `LOCAL_DB_PASSWORD` with your local password (`postgres` by default);
- set `JWT_SECRET` to a random string of at least 32 characters, for example from `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`. The app refuses to start without one; there is no default;
- set the `ADMIN_*` and `DEMO_USER_*` values the seed should create.

### 3. Frontend

```bash
cd frontend
npm install
npm run dev                 # app on http://localhost:5173
```

The dev server forwards `/api` to the API on port 3000, so no CORS setup is needed locally. Optionally, set `VITE_DEMO_EMAIL` and `VITE_DEMO_PASSWORD` in `frontend/.env.local` to show the "Log in as demo user" button.

### 4. Tests

```bash
cd backend
npm test                    # all backend tests (needs the Docker database running)
npm test -- --project unit  # unit tests only: no database, run in parallel
npm test -- --project api   # API tests only: real PostgreSQL, one file at a time
npm run test:coverage       # with coverage (HTML report in coverage/)

cd ../frontend
npm test                    # frontend tests
npm run test:coverage
```

Both apps also have `npm run lint`, `npm run typecheck` and `npm run format:check`. CI (GitHub Actions) runs all of them, plus both builds, on every push.

## How the code is organised

```
backend/
  src/
    auth/       register, login, JWT, argon2, guards
    events/     create, edit, soft delete, list, search, add seats
    bookings/   book, cancel, My Bookings, the locked per-event scope
    seed/       the seed command
    config/     every setting, read and checked once at startup
    db/         Kysely, schema types, hand-written migrations
    http/       Express app, validation, central problem+json error handler
    server.ts   the composition root: everything is wired here
  test/unit/    no database, in-memory fakes, run in parallel
  test/api/     real HTTP and real PostgreSQL, one file at a time
frontend/src/
  lib/          plain functions: dates, money, booking rules
  api/          API client and typed endpoints
  components/   event card, booking dialog, booking item, shared UI
  pages/        login, register, events, My Bookings, admin
docs/           ASSUMPTIONS, SPEC, DESIGN, screenshots
```

**Layers.** A request goes routes → controller → service → repository. Controllers parse and validate the request and shape the response. Services hold the business rules and know nothing about HTTP; they throw domain errors that the central handler turns into status codes. Repositories are the only code that talks to the database. **Dependencies come in through constructors** and are wired by hand in one place, `buildApp` in `backend/src/server.ts`, with no dependency-injection framework, so the whole object graph is visible. Tests use the same wiring, and unit tests pass in-memory fakes through the same constructors. Express was chosen over NestJS for exactly this: the layering and injection are in the code to see, not behind decorators (ASSUMPTIONS #24).

## API

Every endpoint except register, login and health needs `Authorization: Bearer <token>`. Money is in whole paise and times are ISO 8601 with an offset (ASSUMPTIONS #8, #9).

| Method and path | Login | Role | What it does |
|---|---|---|---|
| `GET /api/health` | no | — | API and database are up (used by the login page and Render) |
| `POST /api/auth/register` | no | — | Create an account (always a normal user); returns `{ token, user }` |
| `POST /api/auth/login` | no | — | Returns `{ token, user }` |
| `GET /api/events` | yes | any | Upcoming events, earliest first (`?includePast=true`: admins only) |
| `GET /api/events/search` | yes | any | Filter by `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice` |
| `GET /api/events/:id` | yes | any | One event |
| `POST /api/events` | yes | admin | Create an event |
| `PUT /api/events/:id` | yes | admin | Edit some fields (not seats; a started event's start time can't change) |
| `DELETE /api/events/:id` | yes | admin | Soft delete; an upcoming event's confirmed bookings are cancelled |
| `POST /api/events/:id/add-seats` | yes | admin | Add 1 to 10,000 seats (at most 150,000 in total) |
| `POST /api/events/:id/book` | yes | any | Book `{ "tickets": n }` |
| `GET /api/bookings/me` | yes | any | The caller's bookings, cancelled ones too, newest first |
| `POST /api/bookings/:id/cancel` | yes | owner | Cancel your own booking before the event starts |

Errors use **RFC 9457 problem+json** everywhere, including Express's own errors for unknown routes and malformed JSON. Clients and tests check `code`, never the wording. For example, booking more tickets than are left:

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "/problems/insufficient-seats",
  "title": "Not enough seats",
  "status": 409,
  "detail": "Only 3 seats left.",
  "code": "INSUFFICIENT_SEATS",
  "errors": [{ "field": "tickets", "message": "At most 3." }]
}
```

400 means the request is wrong on its own; 409 means it's valid but clashes with the current data. Checks run in a fixed order: 401, 403, 400, 404, then 409. Someone else's booking answers exactly like a missing one (404), so it reveals nothing (ASSUMPTIONS #19, #20, #28).

## Test report

Run on 13 Dec 2026 with `npm run test:coverage` in each app (Vitest 5, v8 coverage).

| | Test files | Tests | Statements | Branches | Functions | Lines |
|---|---|---|---|---|---|---|
| **Backend** | 28 | **306 passed** | 97.3% | 90.57% | 100% | **99.05%** |
| **Frontend** | 8 | **66 passed** | 51.5% | 55.31% | 50% | **51.62%** |

- **Backend:** unit tests for the services, schemas, settings and token rules, using in-memory fakes. API tests drive real HTTP against real PostgreSQL with the real migrations: every endpoint, permission and error format, the concurrency tests above, and a check that production really uses the strong argon2 settings. The only files not counted are three thin command-line entry points (`main.ts`, `migrate-cli.ts`, `seed-cli.ts`) that just pass the environment to tested functions.
- **Frontend:** by design (ASSUMPTIONS #23), the tests cover the logic and the components where the rules show on screen: date-range conversion across time zones, exact rupee and paise maths, booking rules, the API client, the event card, the booking dialog, the booking item, the 401 redirect and the wake-up banner. The page components (forms and layout) are mostly not unit-tested, which is why frontend coverage is about half. They were checked by running the full flow against the API locally and on the live site.

Coverage is reported, not enforced: a threshold tends to reward padding tests rather than meaningful ones (ASSUMPTIONS #36).

## What I'd change for a real product

- **Public browsing.** The brief marks event listing as protected, so this app follows it. A real product would let anyone browse and search, and ask for a login only to book: people want to see what's on before signing up, and an event list has nothing to protect (ASSUMPTIONS #14).
- **Lowering capacity.** Seats can only be added here. Supporting "reduce capacity" or "close sales early" means storing total capacity and working out seats available as capacity minus tickets booked, never letting capacity drop below what's booked (ASSUMPTIONS #17).
- **Refresh tokens.** Here a single 24-hour JWT is kept in `localStorage`. A real product would use short-lived access tokens with refresh tokens stored on the server and sent in httpOnly cookies, so logging out really ends the session and a stolen token stops working quickly (ASSUMPTIONS #21).

## Known tradeoffs

- **Registering with an email that's already in use says so,** which reveals that the account exists. That's accepted for clearer messages. The proper fix (the same response either way, plus an email to the owner) needs an email service (ASSUMPTIONS #1).
- **The admin login is public,** so anyone can edit or delete sample events. The nightly reseed restores deleted samples, but other edits stay until an admin changes them back (ASSUMPTIONS #13).
- **Logging out only clears the token in the browser,** and a token in `localStorage` could be read by an injected script. React's escaping limits that risk (ASSUMPTIONS #21).
- **Money is stored as whole paise,** so the database shows `250000` rather than `2500.00`. The `_paise` column names make the unit clear (ASSUMPTIONS #9).
- **Lists and search aren't split into pages** (ASSUMPTIONS #10).
- **API test files run one at a time** against one test database. That's simpler and keeps the timing-sensitive race tests reliable. If the suite grows past about 2 minutes, switch to one database per worker (ASSUMPTIONS #22).
- **The first request after 15 idle minutes takes about a minute** on the free hosting, and the login page explains it (ASSUMPTIONS #37).

## My AI Usage

My AI Usage

I'll be upfront: Claude Code (Claude Opus) wrote 100% of the code in this repo. I didn't write a single line by hand. What I owned was every decision about how it should work.

I started by giving Claude access to my email so it could read the assessment and FAQ itself and brief me. Then I had it list everything the brief leaves open, with options and tradeoffs for each one. I made every call: how admins are created, logging in to browse, soft delete, row locking for simultaneous bookings, 404 vs 403, the error format, and the hosting setup. All of it is written down in docs/ASSUMPTIONS.md. I used Incubyte's Bee plugin to write the spec, kept a CLAUDE.md with the project rules, and had Claude commit each red, green and refactor step separately, with the AI co-author line on every commit.

I reviewed what it produced and pushed back where it was wrong or incomplete:
- tests that would wipe each other's data when run in parallel
- sample events that would expire during the interview window
- a public admin login that anyone could use to wipe the demo, so I added a nightly reseed
- started events whose start time could still be moved
- Claude ticking my "Reviewed" box on the spec, which is my sign-off, not its

I deployed it myself on Render and Neon and fixed the URLs and CORS when the site couldn't reach the API.

AI made writing code cheap, so the real work was deciding what to build, questioning the spec, and reviewing what came back. The transcripts in prompts/ are exactly as Claude Code saved them. The only change is that my email address and local file paths are replaced with [REDACTED], as the brief allows.
