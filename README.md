<div align="center">

<img src="frontend/public/favicon.svg" width="56" alt="" />

# Momentum

**Become better, one day at a time.**

A full-stack habit tracker that counts the days you *planned* — not every day on the calendar.
React · TypeScript · Express · Azure SQL · Azure Functions · Bicep

</div>

![Momentum dashboard (dark theme)](docs/screenshots/dashboard-dark.png)

> Screenshots in this README were captured from a sandbox build during development. To
> regenerate them from your own production build, run `npm run build && npm run screenshots`.

---

## Contents

- [Overview](#overview) · [Features](#features) · [Tech stack](#technology-stack)
- [Architecture](#azure-architecture) · [Database](#database-er-diagram) · [DP-900 concepts](#dp-900-concepts-demonstrated)
- [Run it locally](#local-installation) · [Deploy to Azure](#azure-configuration-and-deployment) · [Deploy to Cloudflare](#cloudflare-deployment)
- [API](#api-documentation) · [Security](#security) · [Testing](#testing) · [Limitations](#known-limitations) · [Roadmap](#roadmap)

## Overview

Most habit trackers assume every habit happens every day, so a Mon/Wed/Fri gym habit
"breaks" every Tuesday. Momentum evaluates streaks over **scheduled occurrences**:
daily habits by day, custom-day habits only on their days, and "4× per week" habits by the
week. Pausing a habit or skipping a day is neutral — taking a break is never punished.

Everything the app shows is computed from real records: analytics, streaks, achievements,
and a deterministic **insights engine** that only says something when the data supports it,
and always shows the numbers behind it.

| | |
| --- | --- |
| ![Analytics](docs/screenshots/analytics-dark.png) | ![Insights](docs/screenshots/insights-dark.png) |
| ![Habits](docs/screenshots/habits-dark.png) | ![Dashboard, light theme](docs/screenshots/dashboard-light.png) |
| ![Achievements](docs/screenshots/achievements-dark.png) | ![Journal](docs/screenshots/journal-dark.png) |

## Features

**Habits** — yes/no, count ("8 glasses"), time ("2 hours"), avoid ("no social media") and
weekly-target ("4× per week") habits · daily or specific-day schedules (versioned, so edits
never rewrite history) · categories, icons, colours, notes · reminders at local times ·
pause, resume, archive, delete · backfill or correct past days.

**Today** — a segmented day ring (one arc per habit), one-tap logging with the control that
fits each type, streaks, level progress, weekly challenges, upcoming reminders, recent
achievements, a mood check-in and a situation-aware message.

**Analytics** — GitHub-style annual heatmap · weekly completion bars · daily/monthly
consistency · category distribution · per-habit reports (day-of-week profile, value trend
vs. target, history) · current vs. best streaks · most consistent / needs attention ·
period, habit and category filters · CSV export.

**Momentum Insights** — weekday/weekend patterns, week-over-week change, targets that look
too ambitious (with a suggested target), strongest weekday, slipping habits, mood
correlation (labelled as correlation). Each insight shows its evidence and sample size.
Optional **Azure OpenAI coach**, grounded only in those computed statistics.

**Gamification without pressure** — XP and levels, 10 achievements (First Step, The
Foundation, Unbreakable, Renaissance, The Comeback, Century, …), streak milestones,
personal records, weekly challenges sized to *your* plan. Nothing is ever taken away;
celebrations and streak counts can be switched off.

**Wellbeing** — journal with search and pagination, daily reflection prompts, mood
check-ins, a Pomodoro/custom focus timer that logs minutes into time-based habits,
goals with milestones linked to habits.

**Account** — profile picture (Azure Blob Storage), time zone, notification centre,
theme (system/light/dark), reduced motion, privacy settings, full JSON export, account
deletion, optional **Sign in with Microsoft**.

**Design** — distinctive dark/light themes (charcoal, emerald, a little violet), Bricolage
Grotesque + Inter, collapsible sidebar and mobile bottom navigation, custom empty-state
illustrations, skeleton loading, keyboard-accessible dialogs with focus trapping, visible
focus, `prefers-reduced-motion` support.

## Technology stack

| Layer | Technologies |
| --- | --- |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Recharts, Lucide icons, React Router |
| Backend | Node.js 22, Express, TypeScript, zod validation, Helmet, CORS, express-rate-limit, Swagger UI |
| Data | Azure SQL Database (T-SQL) · SQLite via built-in `node:sqlite` for local development |
| Azure | App Service · Azure SQL · Azure Functions (Flex Consumption) · Blob Storage · Key Vault · Application Insights / Azure Monitor · Microsoft Entra ID · Managed Identity · Bicep · GitHub Actions (OIDC) |
| Testing | Node test runner (unit, database, API), Playwright (end-to-end, mobile, screenshots) |

## Azure architecture

```mermaid
flowchart LR
    user([Browser]) -- HTTPS --> web
    subgraph RG["Azure resource group"]
      web["App Service<br/>Express API + React build"]
      func["Azure Functions<br/>timer · every 5 min"]
      sql[("Azure SQL Database<br/>serverless · free offer")]
      blob[("Blob Storage<br/>avatars")]
      kv["Key Vault"]
      ai["Application Insights"]
    end
    web -- Managed Identity --> sql
    web -- Managed Identity --> blob
    web -. Key Vault references .-> kv
    func -- "POST /api/internal/jobs/reminders" --> web
    func -. Managed Identity .-> kv
    web --> ai
    func --> ai
    web -. optional .-> entra["Microsoft Entra ID"]
    web -. "optional, opt-in" .-> aoai["Azure OpenAI"]
```

A modular monolith on one origin; passwordless access to SQL, Storage and Key Vault via
Managed Identity; Entra-only SQL authentication. Details: [docs/architecture.md](docs/architecture.md).

## Database ER diagram

```mermaid
erDiagram
    Users ||--|| UserPreferences : has
    Users ||--o{ Habits : owns
    Users ||--o{ HabitCategories : defines
    HabitCategories |o--o{ Habits : groups
    Habits ||--|{ HabitSchedules : "versioned schedule"
    Habits ||--o{ HabitPauses : pauses
    Habits ||--o{ HabitCompletions : "logged in"
    Habits ||--o{ HabitReminders : reminders
    Users ||--o{ Goals : sets
    Goals ||--o{ GoalMilestones : milestones
    Achievements ||--o{ UserAchievements : awarded
    Users ||--o{ UserAchievements : earns
    Users ||--o{ ExperienceTransactions : "XP ledger"
    Users ||--o{ WeeklyChallenges : challenges
    Users ||--o{ JournalEntries : writes
    Users ||--o{ MoodEntries : "checks in"
    Users ||--o{ FocusSessions : focuses
    Users ||--o{ Notifications : receives
    Users ||--o{ Sessions : "signs in"
```

19 normalised tables with primary/foreign keys, `CHECK` constraints and unique constraints
that make duplicate completions, achievements, XP grants and notifications impossible.
Full column-level diagram, indexes and integrity rules: [docs/database.md](docs/database.md)
(SVG versions in [docs/diagrams](docs/diagrams)).

## DP-900 concepts demonstrated

Structured / semi-structured / unstructured data (SQL tables, JSON export, blobs) ·
transactional vs. analytical workloads · normalisation, keys, constraints, indexes · DDL,
DML and analytical queries (`GROUP BY`, window functions) · Azure SQL serverless and the
free offer · Blob Storage tiers and redundancy · batch processing with Azure Functions ·
monitoring with Application Insights and Log Analytics · data visualisation.
Mapping to the exam outline: [docs/dp-900.md](docs/dp-900.md).

## Local installation

**Requirements:** Node.js **22.13 or newer** (uses the built-in `node:sqlite`) and npm.
No database server, Docker or Azure account is needed.

```bash
git clone <your-fork-url> momentum && cd momentum
npm install
cp .env.example backend/.env     # optional — defaults work out of the box
npm run db:seed                  # creates the database and the labelled demo account
npm run dev                      # API on :4000, web app on http://localhost:5173
```

**Windows shortcut:** double-click `start-momentum.cmd` — it checks Node, installs, seeds and opens the browser.

Open **http://localhost:5173**, then either create an account or choose **Explore the demo**
(about four months of clearly labelled sample data). API docs: http://localhost:4000/api/docs.

| Mode | How |
| --- | --- |
| Local development | the default: SQLite file in `backend/data`, uploads on disk, reminders run in-process |
| Seeded demonstration | `npm run db:seed`, `DEMO_MODE=true` — demo user shows a banner on every page |
| Azure | `APP_MODE=azure` — Azure SQL, Blob Storage, Key Vault, App Insights (set by Bicep) |
| Production build locally | `npm run build && npm start` → everything on http://localhost:4000 |

Useful scripts: `npm run db:migrate` · `npm run typecheck` · `npm test` · `npm run test:e2e`.

## Azure configuration and deployment

Infrastructure is defined in [`infrastructure/bicep`](infrastructure/bicep) and is **never
created automatically** — you run the deployment yourself.

```bash
az group create -n rg-momentum -l centralindia
az deployment group what-if -g rg-momentum -f infrastructure/bicep/main.bicep -p infrastructure/bicep/main.bicepparam
az deployment group create  -g rg-momentum -f infrastructure/bicep/main.bicep -p infrastructure/bicep/main.bicepparam
```

Then grant the app's Managed Identity access to SQL (one script) and deploy the code with the
**Deploy to Azure** GitHub Actions workflow (OIDC — no stored passwords). Step-by-step guide,
optional Entra sign-in and Azure OpenAI setup, monitoring and cleanup:
[docs/azure-deployment.md](docs/azure-deployment.md).

**Cost:** the defaults (F1 App Service, Azure SQL free offer, Flex Consumption) are designed
to cost about **USD 0–1/month** — see [docs/azure-cost.md](docs/azure-cost.md).
**Cleanup:** `az group delete -n rg-momentum --yes`.

## Cloudflare deployment

Cloudflare Pages serves the React build and proxies `/api/*` through a Cloudflare Tunnel
to the Express API and SQLite database on the laptop. The browser uses the Pages origin
for the frontend, session cookies and CSRF. Sign-in and habit tracking require the laptop,
backend and tunnel to stay running. See [the Cloudflare runbook](docs/cloudflare-deployment.md)
for the deployment and reboot commands.

## API documentation

REST API under `/api` with Swagger UI at `/api/docs` and OpenAPI 3.1 at `/api/openapi.json`.
Consistent error envelope, proper status codes, pagination for growing lists, CSRF-protected
writes. Reference: [docs/api.md](docs/api.md).

## Security

scrypt password hashing · server-side sessions with hashed tokens in `HttpOnly`/`Secure`/
`SameSite` cookies · CSRF double-submit tokens · Helmet with a strict CSP · CORS allow-list ·
rate limiting · zod validation · parameterised SQL only · ownership enforced in every SQL
query (cross-user access returns 404 and is tested at three levels) · magic-byte upload
checks · CSV-injection protection · secrets only in Key Vault · passwordless Azure access.
Details and limitations: [docs/security.md](docs/security.md).

## Testing

```bash
npm run test:unit   # streaks, schedules, time zones & DST, XP, achievements, insights
npm run test:db     # services on a real database: integrity, isolation, reminders, deletion
npm run test:api    # real HTTP: auth, CSRF, validation, lifecycle, cross-user 404s
npm run build && npm run test:e2e   # Playwright: full user journey, mobile layout, a11y
```

See [docs/testing.md](docs/testing.md). The engineering report in
[docs/engineering-report.md](docs/engineering-report.md) records what was verified and how.

## Known limitations

- No email delivery: no email verification or password-reset emails; reminders appear in the
  in-app notification centre (no push or email notifications).
- The focus timer runs in the browser tab; closing the tab abandons a running session.
- Rate limiting uses an in-memory store (per instance).
- SQL is reached over its public endpoint with "Allow Azure services" (private endpoints cost more).
- The Bicep templates and the Azure SQL / Blob / Key Vault / Entra code paths have not yet been
  run against a live Azure subscription — run `az deployment group what-if` first and see
  the engineering report for exactly what was and wasn't verified.

## Roadmap

Web push notifications · email reminders via Azure Communication Services · Power BI report
over Azure SQL · habit stacking and templates · shared accountability groups · offline-first
PWA · private networking for SQL · localisation.

## Project structure

```
momentum/
├── frontend/              React + Vite + Tailwind app
├── backend/               Express API (config, db, domain, repositories, services, http)
├── azure-functions/       Timer-triggered reminder job (Flex Consumption)
├── database/
│   ├── migrations/        sqlite/ and mssql/ (kept in sync)
│   ├── seeds/             demo data notes (generator: backend/src/scripts/seedDemo.ts)
│   └── scripts/           Entra grant script, analytical T-SQL queries
├── infrastructure/bicep/  main.bicep + modules
├── docs/                  architecture, database, DP-900, Azure, cost, API, security, testing, report
├── tests/                 unit/, db/, api/, e2e/
├── .github/workflows/     ci.yml, deploy.yml
└── .env.example
```

## License

MIT
