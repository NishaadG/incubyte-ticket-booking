# Open questions

These are decisions that `docs/ASSUMPTIONS.md` doesn't cover. Each row gives a recommendation, but **nothing here is decided until it's reviewed.** Once an answer is agreed, it moves into ASSUMPTIONS.md and the row is deleted. `docs/SPEC.md` refers to these as (OQ-n).

## Needed before Slice 2 (auth) can start

| # | Gap | Options | Recommendation |
|---|---|---|---|
| OQ-16 | **Database library and migration tool.** Slice 2 needs one, so this blocks it. | (a) **Kysely** with its built-in migrator; (b) **Drizzle** with drizzle-kit (`generate` + `migrate`); (c) **Prisma**; (d) plain `pg` with node-pg-migrate | **(a) Kysely.** Its typed queries stay close to SQL, so repositories remain readable. It has `.forUpdate()` and transactions for the A#18 locks. Migrations are hand-written TypeScript with up and down steps, with no schema push and no code generation, which matches A#22's "real migrations only". (b) is a close second and produces readable SQL migration files. (c) isn't recommended: row locks need raw SQL, and `db push` invites exactly what A#22 forbids. |
| OQ-1 | How the frontend learns the user's role (A#21 keeps it out of the token) | (a) the login response includes `user {id, name, email, role}`; (b) a new `GET /api/auth/me` | (a): no new endpoint, and the server still checks the role on every request |
| OQ-2 | What happens after a successful registration | (a) 201 with the user, then the login page; (b) 201 with the user and a token, logging them in | (b): fewer steps, then the events page as in A#14 |
| OQ-6 | Unknown fields in a body or query (for example `role` on register), and `includePast` values other than `true`/`false` | reject with 400, or ignore | reject with 400 `VALIDATION_FAILED`, in line with A#17's "never silently ignored" |
| OQ-8 | Which check comes first: 401, 403, 400 (bad body or id), 404, 409 | as listed in the SPEC conventions table, or a different order | 401, then 403, then 400, then 404, then 409 in A#18's order (deleted, then started, then seats) |
| OQ-11 | Hosting platform, and settings not covered by A#21 (`DATABASE_URL`, CORS origin) | any platform; check these settings at startup or not | settle the platform at CP3; add `DATABASE_URL` (required) and the CORS origin to the startup check; run the seed once by hand after the first deploy |

## Needed before Slice 3 (events)

| # | Gap | Options | Recommendation |
|---|---|---|---|
| OQ-3 | Event id format, and the response to a malformed event id | serial id or UUID; 400 or 404 | UUID, with a malformed id returning 400, the same as bookings (A#20) |
| OQ-4 | Limits for event name, venue and price | none; lengths only; lengths plus a price cap | name and venue trimmed, 1–200 characters; price 0–100,000,000 paise (₹10 lakh), rejecting absurd values as A#7 does for seats |
| OQ-5 | Whether PUT is partial or a full replacement, and whether resending a started event's current start time counts as "moving it into the past" | partial or full; reject or accept | partial (at least one editable field); an unchanged start time isn't a move, so it's accepted |
| OQ-7 | Whether non-admins can open a started event through `GET /api/events/:id` | yes, or only through `includePast` | yes: it holds nothing sensitive, and deleted events still return 404 |
| OQ-15 | Success status codes, API field names, and error codes beyond those in A#19 | as drafted in SPEC.md, or different | as drafted: 201 for create and book; 200 for reads, PUT, cancel and add-seats; 204 for delete; camelCase fields; the proposed code table |

## Needed before Slice 5 (seed)

| # | Gap | Options | Recommendation |
|---|---|---|---|
| OQ-10 | **A real conflict between two sections.** A#13 says running the seed again adds back deleted sample events, but A#16 keeps a deleted event's code taken, so it can't simply be recreated. | (a) the seed restores the event by clearing `deleted_at`; (b) the seed skips it, and the A#13 tradeoff text is corrected; (c) the seed recreates it under a new code | (a): keeps both rules, with the cancelled bookings staying cancelled. The restored sold-out event may then no longer be sold out. |

## Needed before Slice 6 (frontend)

| # | Gap | Options | Recommendation |
|---|---|---|---|
| OQ-13 | Visual design direction | a short design session with you, or plain Tailwind defaults | a 10-minute design session before Slice 6 |
| OQ-14 | Frontend details not covered by ASSUMPTIONS | confirm before deleting; preview the total before booking; how My Bookings groups are ordered | a confirm dialog on delete warning that confirmed bookings will be cancelled; show the total in ₹ before confirming; order groups by their newest booking |

## Smaller items, any time

| # | Gap | Options | Recommendation |
|---|---|---|---|
| OQ-12 | Coverage threshold | report only, or fail CI below a set percentage | report only, with the numbers in the README. A threshold tends to reward padding tests rather than meaningful ones. |
| OQ-17 | Problem `type` URIs are currently **relative** (`/problems/event-code-taken`). RFC 9457 allows that but recommends absolute URIs. | keep them relative, or switch to `https://<live-domain>/problems/...` after deploying | switch to absolute once the live domain exists. It's a one-line change in `problem.ts`. |
| OQ-18 | No linter or formatter yet | add ESLint and Prettier and run them in CI, or skip | add them: about 15 minutes, and a cheap clean-code signal for reviewers |

## Already built in CP1: please confirm

These came up while building CP1. Each seemed the obvious choice, so I built it rather than stop, and it's easy to change.

| # | What was built | Why |
|---|---|---|
| OQ-9 | The JSON body limit is **100 kb** (Express's default, set explicitly) | the spec recommended it; nothing in this API needs more |
| OQ-19 | **`PORT` setting**: optional, default 3000, whole number 1–65535, checked at startup like the others | hosting platforms set `PORT`, and a bad value should stop startup the same way a bad secret does |
| OQ-20 | **Empty environment values count as not set**: `JWT_SECRET=` counts as missing, and `JWT_EXPIRES_IN=` falls back to `24h` | that's how `.env` files are usually written; it means an empty `JWT_SECRET=` in `.env.example` can never start the app |
| OQ-21 | **Every invalid setting is reported at once**, not just the first | fixing settings one restart at a time is slow |
| OQ-22 | **Other 4xx errors from Express keep their status.** For example, an unsupported charset returns 415 `UNSUPPORTED_MEDIA_TYPE` instead of a 500, and isn't logged as a server failure. | found while building: without it, a client mistake looked like a server crash. It has its own red/green commits. |
| OQ-23 | **`.env.example` leaves `JWT_SECRET` empty**, with a command for generating one, instead of filling in a placeholder | a filled-in placeholder that's long enough would work as a known secret, the "fallback default" problem in another form |
