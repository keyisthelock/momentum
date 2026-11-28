# Architecture

Momentum is a **modular monolith**: one Express application with clear internal module
boundaries, deployed as a single App Service. Background work runs in Azure Functions.
There are no microservices — the domain is small and a single deployable keeps the
system simple, cheap and easy to reason about.

## Azure architecture

```mermaid
flowchart LR
    user([Browser / mobile browser])

    subgraph Azure["Azure resource group"]
      direction LR
      subgraph AS["App Service (Linux, Node 22)"]
        spa["React build<br/>(static files)"]
        api["Express API<br/>/api/*"]
      end
      func["Azure Functions<br/>Flex Consumption<br/>timer every 5 min"]
      sql[("Azure SQL Database<br/>serverless · free offer")]
      blob[("Blob Storage<br/>private 'avatars' container")]
      kv["Key Vault<br/>jobs key · Entra secret · OpenAI key"]
      ai["Application Insights<br/>+ Log Analytics"]
      aoai["Azure OpenAI<br/>(optional)"]
    end
    entra["Microsoft Entra ID<br/>(optional sign-in)"]

    user -- HTTPS --> spa
    user -- "HTTPS + HTTP-only cookie" --> api
    api -- "Managed Identity (Entra token)" --> sql
    api -- "Managed Identity" --> blob
    api -. "Key Vault references" .-> kv
    func -- "POST /api/internal/jobs/reminders<br/>(X-Jobs-Key from Key Vault)" --> api
    func -. "Managed Identity" .-> kv
    api -- telemetry --> ai
    func -- telemetry --> ai
    api -. "OIDC (MSAL)" .-> entra
    api -. "opt-in, aggregates only" .-> aoai
```

- **One origin.** The API also serves the built frontend, so the session cookie is
  first-party (`SameSite=Lax`, `HttpOnly`, `Secure`, `__Host-` prefix) and no CORS
  credentials are needed in production.
- **Passwordless.** The web app and function app use system-assigned Managed Identities.
  Azure SQL uses Microsoft Entra-only authentication, so no database password exists.
  Storage has shared-key access disabled.
- **Secrets** live only in Key Vault and reach the apps via App Service Key Vault
  references. Nothing secret is in source control, the frontend bundle, or logs.

## Local development architecture

```mermaid
flowchart LR
    browser([Browser]) --> vite["Vite dev server :5173<br/>React + HMR"]
    vite -- "proxy /api" --> express["Express API :4000<br/>(tsx watch)"]
    express --> sqlite[("SQLite file<br/>backend/data/momentum.db<br/>node:sqlite — no install")]
    express --> disk[("backend/uploads")]
    express -. "setInterval 60 s" .-> jobs["Reminder job<br/>(same code as Azure)"]
```

The same code runs in both modes. A small database adapter normalises SQLite and Azure
SQL (dates, booleans, decimals, unique-violation errors), and repositories write portable
parameterised SQL. The production integrations (Azure SQL, Blob, Key Vault, App
Insights, Entra ID, Azure OpenAI) are real implementations selected by configuration —
not mocks.

## Backend layers

```
backend/src
├── config/          env parsing (validated), Key Vault bootstrap
├── db/              Db interface, SQLite + Azure SQL adapters, migrator
├── domain/          pure logic: schedules, streaks, XP, achievements, insights (no I/O)
├── repositories/    SQL — every private query scoped by UserId
├── services/        use cases & transactions (habits, completions, analytics, …)
├── http/            Express app, middleware, zod schemas, controllers, routes, OpenAPI
├── scripts/         migrate, seed
├── bootstrap.ts     wires config → db → migrations → storage
└── server.ts        HTTP server + local scheduler
```

Dependencies point inwards: `http → services → repositories/domain → db`. The domain
layer is pure and unit-tested in isolation; services are tested against a real (in-memory)
database; the HTTP layer is tested over real HTTP.

## Key flows

### Logging a habit

```mermaid
sequenceDiagram
    participant UI as React (HabitRow)
    participant API as POST /api/habits/:id/completions
    participant S as completionService
    participant DB as Database (transaction)
    UI->>API: { mode: "increment", value: 1 } + X-CSRF-Token
    API->>S: validated input, userId from session
    S->>DB: BEGIN
    S->>DB: SELECT habit WHERE Id = @id AND UserId = @userId
    S->>DB: upsert HabitCompletions (UNIQUE HabitId+LocalDate)
    S->>DB: INSERT ExperienceTransactions (UNIQUE UserId+SourceKey) if newly met
    S->>DB: evaluate achievements / milestones / challenges (all idempotent)
    S->>DB: COMMIT
    API-->>UI: habit state + streak + rewards
    UI->>UI: update ring, invalidate caches, optional celebration
```

### Reminders

The Azure Functions timer calls the API job endpoint every five minutes. For each enabled
reminder the job computes the user's *local* time from their IANA time zone, and creates a
notification only if the habit is scheduled today, not yet done, and the reminder time has
passed within the last 90 minutes. `Notifications (UserId, DedupeKey)` is unique, so a
reminder can never be delivered twice — even if the timer fires twice.
