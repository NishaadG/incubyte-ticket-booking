# CLAUDE.md

Event Ticket Booking System, the Incubyte TDD kata. **`docs/ASSUMPTIONS.md` is where the rules are decided. Follow it, and don't make up rules it doesn't contain.** If something needs a decision that isn't there, add it to `docs/OPEN-QUESTIONS.md` instead of guessing.

## Stack
- `backend/`: Node.js, TypeScript, Express 5, PostgreSQL. Tests use Vitest and Supertest.
- `frontend/`: React, Tailwind CSS, Vite. Tests use Vitest, React Testing Library and MSW.
- `docs/`: ASSUMPTIONS (the decided rules), SPEC, OPEN-QUESTIONS.
- `prompts/`: the unedited AI chat history, as the brief requires. **Never edit it.**

## Layers (backend)
- The request path is routes → controllers → services → repositories.
  - Services hold the business rules and know nothing about HTTP.
  - Repositories are the only code that talks to the database.
- Dependencies come in through constructors and are wired up in one place, `startServer` in `src/server.ts`. `src/main.ts` only calls it. There's no dependency injection framework.
- Settings come from `loadConfig(env)` in `src/config/`. Nothing reads `process.env` anywhere else.
- Errors are RFC 9457 problem+json, produced by one central handler (`src/http/errors/`).

## Tests
- `test/unit/`: no database, using in-memory fakes. These run in parallel.
- `test/api/`: Supertest, against real PostgreSQL once it's wired up. **These run one file at a time.**
- Run all tests from `backend/` with `npm test`, or add `--project unit` or `--project api` for one kind. `npm run test:coverage` gives coverage, and `npm run typecheck` checks types.
- PostgreSQL for development and tests: `docker compose up -d` from the repo root. It listens on host port **55432**, not 5432. `npm run migrate` applies migrations.

## Workflow
- **Strictly test-first.** Each red, green and refactor step is its own commit. Commit a failing test before the code that makes it pass.
- Commit messages use Conventional Commits: `test:` for red, `feat:` or `fix:` for green, `refactor:`, `chore:`, `docs:`, `ci:`.
  - The body says what AI did and what was decided by hand.
  - The message ends with two empty lines followed by `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Never commit `.env`, real credentials or a fallback secret.
