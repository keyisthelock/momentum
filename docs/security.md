# Security

## Authentication & sessions

- **Passwords** are hashed with **scrypt** (N=2¹⁴, r=8, p=1, 16-byte salt, 64-byte key) using
  Node's built-in crypto — memory-hard, no native dependency. Comparisons are constant-time.
- Login failures return one generic message, and a dummy hash is checked for unknown emails
  so response timing doesn't reveal which emails are registered.
- **Server-side sessions.** A random 256-bit token is set in an `HttpOnly`, `SameSite=Lax`
  cookie (`Secure` and the `__Host-` prefix in production). Only its **SHA-256 hash** is
  stored, so a database leak can't be replayed as live sessions.
- Sessions expire (7 days, sliding), are revoked on logout, and changing your password signs
  out every other device. Expired sessions are purged by the scheduled job.
- **Microsoft Entra ID** sign-in uses the authorization-code flow with **PKCE** and a `state`
  check (MSAL Node). Accounts are never auto-linked by email (an Entra email address doesn't
  prove ownership of an existing Momentum account); linking is done while signed in.

## Authorization & user isolation

- Every repository query touching private data includes `WHERE UserId = @userId` (or joins
  through `Habits.UserId` / `Goals.UserId`). Ownership is enforced **in SQL**, not only in
  application code.
- Resources belonging to someone else return **404**, never 403, so ids can't be probed.
- Tested at three levels: service tests (`tests/db`), HTTP tests (`tests/api`) and browser
  tests (`tests/e2e`) all attempt cross-user reads and writes.

## Input handling

- All request bodies, params and queries are validated with **zod** (types, lengths, enums,
  date and time-zone validity). Unknown keys are stripped.
- **SQL injection:** every query is parameterised (`@name` parameters); the adapters refuse
  to run a query with a missing parameter. Identifiers are never built from user input.
- **XSS:** React escapes all text; no `dangerouslySetInnerHTML`. A strict
  **Content-Security-Policy** (`script-src 'self'`, no inline scripts — the theme bootstrap
  is an external file) blocks injected scripts.
- **CSV injection:** exported cells beginning with `= + - @` are neutralised.
- **Uploads:** profile pictures are limited to 1 MB, accepted only as PNG/JPEG/WebP verified
  by **magic bytes**, stored under server-generated names in a private container, and
  served with `X-Content-Type-Options: nosniff`.

## CSRF

Double-submit token: a random token in a separate `SameSite=Strict` cookie must be echoed in
the `X-CSRF-Token` header on every state-changing request. Combined with `SameSite=Lax`
session cookies, JSON-only bodies and a strict CORS allow-list, cross-site requests can't
change data. The machine-to-machine jobs endpoint is exempt and authenticated by a shared
key compared in constant time.

## HTTP hardening

- **Helmet**: CSP, HSTS, `frame-ancestors 'none'`, `Referrer-Policy`, `X-Content-Type-Options`.
- **CORS**: explicit origin allow-list, credentials only for allowed origins.
- **Rate limiting**: 20 auth attempts / 15 min per IP; 30 coach requests / hour per user;
  a global API limit. (In-memory store — use a shared store if you scale out to several
  instances.)
- `Cache-Control: no-store` on every API response; `x-powered-by` disabled.
- Consistent error envelope; stack traces are never returned to clients.

## Secrets

- No secret is ever in the frontend bundle, source control, screenshots or logs.
- In Azure, secrets live in **Key Vault** and are read by Managed Identity through App
  Service Key Vault references. SQL and Storage need no secrets at all (Entra auth).
- The logger redacts keys matching `password|secret|token|cookie|authorization|api key|connection string`.
- There is deliberately **no page that accepts Azure credentials**; Azure is configured
  only through the CLI, Bicep and the portal.

## Privacy

- Users can export everything (JSON) and delete their account; deletion removes every row
  and the stored avatar in one transaction.
- Insights run on the server against the user's own data only.
- The optional AI coach is off by default, requires the user's opt-in, and receives only
  aggregate statistics — never journal text; mood only with a separate opt-in.

## Known limitations

- Email verification and password reset by email are not implemented (no email service is
  provisioned). An administrator can reset a password via SQL if needed.
- The rate limiter's memory store is per instance.
- The SQL server uses "Allow Azure services" rather than a private endpoint (cost trade-off).
