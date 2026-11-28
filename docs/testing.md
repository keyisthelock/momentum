# Testing

| Suite | Command | What it covers | Needs |
| --- | --- | --- | --- |
| Unit | `npm run test:unit` | Time zones & DST, schedules, streaks (daily, custom days, weekly targets, pauses, skips, schedule versions), XP/levels, achievements, weekly challenges, insights (incl. "no data → no claims") | nothing |
| Database | `npm run test:db` | Real services on an in-memory SQLite DB: migrations, registration/login, duplicate-completion constraint, idempotent XP & achievements, **user isolation**, pause semantics, reminders at local time, demo seed, account deletion removes every row | nothing |
| API integration | `npm run test:api` | Real HTTP server + cookies + CSRF: auth lifecycle, validation errors, full habit lifecycle, CSV export, **cross-user access returns 404**, demo read models, jobs key | `npm install` |
| End-to-end | `npm run build && npm run test:e2e` | Playwright in Chromium (desktop + Pixel 7): landing, register → habits → complete → celebration → mood → journal → goals → analytics → settings persistence → account deletion; demo pages with zero console errors; user isolation in the browser; focus trap & Escape; no horizontal overflow on mobile | `npx playwright install chromium` |
| Screenshots | `npm run build && npm run screenshots` | Regenerates `docs/screenshots/*.png` (dark + light) for the README | as above |
| Infrastructure | `npm run infra:validate` | `az bicep build` (syntax/type check of all Bicep modules) | Azure CLI |

All unit, database and API tests use Node's built-in test runner (`node --test`) — no test
framework to install. CI (`.github/workflows/ci.yml`) runs everything on every push and
pull request, plus Bicep build and lint.

## Testing against Azure SQL locally (optional)

The SQL Server dialect can be exercised with a local SQL Server container:

```bash
docker run -e ACCEPT_EULA=Y -e MSSQL_SA_PASSWORD='Local-Dev-Only-1' -p 1433:1433 -d mcr.microsoft.com/mssql/server:2022-latest
docker exec -it <container> /opt/mssql-tools18/bin/sqlcmd -S localhost -U sa -P 'Local-Dev-Only-1' -C -Q "CREATE DATABASE momentum"
# backend/.env
DB_DRIVER=mssql
AZURE_SQL_SERVER=localhost
AZURE_SQL_DATABASE=momentum
AZURE_SQL_AUTH=sql-password
AZURE_SQL_USER=sa
AZURE_SQL_PASSWORD=Local-Dev-Only-1
```

Then `npm run db:migrate && npm run db:seed && npm run dev`.
