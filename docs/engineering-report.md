# Engineering report

## Summary

Momentum is a complete habit-tracking web application: a React/TypeScript frontend, an
Express/TypeScript REST API, a normalised relational database for SQLite (local) and Azure
SQL (cloud), a timer-triggered Azure Function, Bicep infrastructure-as-code, GitHub Actions
CI/CD and full documentation.

| Area | Size |
| --- | --- |
| Database | 19 tables, 2 migration sets (SQLite + T-SQL), 10 seeded achievements |
| API | ~70 endpoints, OpenAPI 3.1 document, Swagger UI |
| Frontend | 16 pages, shared UI kit, custom illustrations, light/dark themes |
| Tests | 24 unit · 12 database · 8 API integration · 5 Playwright specs |
| Azure | 7 Bicep files (App Service, SQL, Functions Flex, Storage, Key Vault, Monitor, RBAC) |

## Key engineering decisions

1. **Modular monolith, one origin.** The API serves the built SPA, so session cookies are
   first-party and CORS stays simple. Background work is the only separately deployed unit.
2. **Streaks over scheduled occurrences.** A pure domain module evaluates each habit
   day-by-day (or week-by-week for weekly targets) as met / missed / skipped / pending /
   not scheduled. Paused and skipped occurrences are neutral, and today's open occurrence
   is "pending", never "missed".
3. **Versioned schedules** (`HabitSchedules.EffectiveFrom`) so editing a schedule never
   rewrites the past.
4. **Time zones.** The user's IANA zone decides their calendar date (`Intl` API); completions
   store a `DATE`. Date arithmetic is done on UTC midnights, immune to DST and server zone.
5. **Idempotent rewards.** XP, achievements, challenge rewards and notifications are keyed by
   unique constraints, so concurrent or repeated requests can't double-reward. Undoing a
   completion removes exactly its XP.
6. **Zero-install local database.** Node's built-in `node:sqlite` means no native module to
   compile on Windows/macOS/Linux. A thin adapter normalises SQLite and Azure SQL behaviour.
7. **Passwordless cloud.** Entra-only SQL authentication and Managed Identity for SQL, Blob
   Storage and Key Vault; GitHub deploys with OIDC. The only shared secret (the job key) is
   generated at deploy time and stored only in Key Vault.
8. **Explainable insights first.** Rule-based insights with minimum sample sizes and
   evidence strings; the optional Azure OpenAI coach is grounded in those numbers.
9. **Student budget.** F1 App Service, Azure SQL free offer with auto-pause on exhaustion,
   Flex Consumption Functions, capped Log Analytics ingestion.

## Verification performed

The project was built in a sandbox that had Node 22, TypeScript, Chromium/Playwright and a
few libraries, but **no package registry access**. That determined what could be run.

| Check | Result | How |
| --- | --- | --- |
| Unit tests (streaks, schedules, time zones/DST, XP, achievements, challenges, insights) | **24/24 pass** | `node --test` |
| Database tests on real SQLite (constraints, transactions, isolation, reminders, seed, deletion) | **12/12 pass** | `node --test` against migrated in-memory DB |
| API integration tests over real HTTP (cookies, CSRF, validation, cross-user 404s) | **8/8 pass** | run against a minimal Express-compatible stand-in (see below) |
| SQLite migrations | applied and idempotent | tests |
| Backend type-check (`strict`, `noUncheckedIndexedAccess`) | clean for config, db, domain, repositories, services, controllers | `tsc` with stubbed third-party typings |
| Frontend bundles and renders | all 16 routes, **0 console errors**, dark + light, 1440 px and 390 px | esbuild + Tailwind v4 `compile()` + Chromium |
| End-to-end user journey (16 steps) | **16/16 pass** | Playwright script: register → create habits → validation → log → celebration → pause/resume → mood → journal → goals → focus → analytics/insights → settings persistence → focus trap → sign-out guard → account deletion |
| Persistence across restart | data and session survive | restart + API check |
| Mermaid diagrams | all render | mermaid-cli |

### Defects found and fixed during verification

| Defect | Fix |
| --- | --- |
| Pausing a habit on a day already completed dropped that day from the streak | pause starts tomorrow when today is logged |
| `@` inside SQL string literals (e.g. an email) was treated as a parameter | parameter scanner ignores quoted literals and comments |
| Focus sessions used the wall clock instead of the injected clock (cap check wrong in tests) | repositories accept explicit timestamps |
| Weekly-habit milestone notifications could repeat within a week | dedupe key uses the week start |
| "−1" on count habits was rejected by validation | negative values allowed only as decrements |
| Habit report query key changed every render → endless refetching | memoised date range |
| Toggle switch thumbs rendered off-track | explicit `left-0` on the thumb |
| Mobile: grid columns refused to shrink, panels overflowed the screen | `grid-cols-1` (minmax(0,1fr)) on responsive grids |
| Mobile: habit rows squeezed text into one word per line | row wraps actions below; badges don't wrap |
| Analytics filter selects stretched full width | fixed-width wrappers |
| Landing theme previews used an arbitrary grid class that broke | inline grid template |
| Signed-out visitors logged a 401 console error on every page | `GET /auth/session` returns `{ user: null }` |

## What was NOT verified here (please run these)

Be clear about this when presenting the project:

- **`npm install` and the real builds.** Package installs were blocked, so `vite build`, the
  real Express/Helmet/CORS/rate-limit middleware, real Recharts charts, Motion animations,
  Lucide icons (a Lucide-equivalent set was used) and the self-hosted fonts were not run.
  The API tests and UI checks used small stand-ins for those libraries, kept outside the
  repository. Run `npm install && npm run typecheck && npm test && npm run build && npm run test:e2e`.
- **Frontend type-check** with real React typings (only unused-symbol checks were possible).
- **Azure.** No Azure resources were created and no credentials were available. The Bicep
  templates were not compiled (`az bicep build` is in CI), and the Azure SQL, Blob Storage,
  Key Vault, Application Insights, Entra ID sign-in and Azure OpenAI code paths have not run
  against real services. They are implemented against the official SDKs, but treat cloud
  deployment as **unverified** until you run the deployment guide.

## Recommended next steps

1. `npm install`, then the full check above; fix anything the real type-checker reports.
2. `npm run screenshots` to replace the README preview images with real captures.
3. Push to GitHub and let CI validate Bicep.
4. Deploy with `what-if` first, following `docs/azure-deployment.md`; set a USD 5 budget alert.
5. Add Power BI over Azure SQL as a DP-900 extension.
