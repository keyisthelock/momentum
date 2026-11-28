# REST API

Interactive documentation (Swagger UI) is served at **`/api/docs`**; the OpenAPI 3.1
document is at **`/api/openapi.json`**.

## Conventions

- Base path: `/api`. JSON in, JSON out.
- **Auth:** HTTP-only session cookie set by `POST /auth/register`, `/auth/login` or `/auth/demo`.
- **CSRF:** call `GET /auth/csrf` once and send its `csrfToken` as `X-CSRF-Token` on every
  `POST/PUT/PATCH/DELETE`.
- **Dates** are calendar dates `YYYY-MM-DD` in the user's time zone. Timestamps are ISO-8601 UTC.
- **Pagination** (`journal`, `focus-sessions`, `notifications`): `?page=1&pageSize=20` →
  `{ items, page, pageSize, total }`.
- **Errors** always look like:
  ```json
  { "error": { "code": "validation_error", "message": "Some fields are invalid.", "details": [{ "path": "email", "message": "Invalid email" }], "requestId": "…" } }
  ```

| Status | Meaning |
| --- | --- |
| 200 / 201 / 204 | OK / created / no content |
| 400 | Bad request (e.g. future date) |
| 401 | Not signed in |
| 403 | CSRF failure, or forbidden action (e.g. deleting the demo account) |
| 404 | Not found **or not yours** |
| 409 | Conflict (duplicate email, already-written reflection, archived habit) |
| 413 / 422 | Payload too large / validation error |
| 429 | Rate limited |
| 503 | Optional feature not configured (AI coach, Microsoft sign-in) |

## Endpoints

| Area | Endpoints |
| --- | --- |
| Authentication | `GET /auth/csrf` · `GET /auth/providers` · `GET /auth/session` · `POST /auth/register` · `POST /auth/login` · `POST /auth/demo` · `POST /auth/logout` · `GET /auth/me` · `POST /auth/password` · `GET /auth/microsoft/start` · `GET /auth/microsoft/callback` |
| Dashboard | `GET /dashboard` |
| Habits | `GET/POST /habits` · `POST /habits/reorder` · `GET/PATCH/DELETE /habits/:id` · `POST /habits/:id/{pause,resume,archive,unarchive}` · `GET /habits/:id/history` |
| Habit completion | `POST /habits/:id/completions` · `DELETE /habits/:id/completions/:date` · `GET /completions` |
| Habit schedules | part of `POST/PATCH /habits` (`schedule: { frequency, days, timesPerWeek }`) — changes create a new schedule version from today |
| Categories | `GET/POST /categories` · `PATCH/DELETE /categories/:id` |
| Analytics | `GET /analytics/summary` · `GET /analytics/heatmap` · `GET /habits/:id/report` · `GET /analytics/export.csv` |
| Achievements | `GET /gamification` |
| Insights | `GET /insights` · `POST /insights/coach` |
| Journal & mood | `GET/POST /journal` · `GET /journal/today` · `GET/PATCH/DELETE /journal/:id` · `GET /mood` · `PUT/DELETE /mood/:date` |
| Focus sessions | `GET/POST /focus-sessions` · `POST /focus-sessions/:id/finish` |
| Goals | `GET/POST /goals` · `GET/PATCH/DELETE /goals/:id` · `POST /goals/:id/milestones` · `PATCH/DELETE /goals/:id/milestones/:milestoneId` |
| User profile | `PATCH /users/me` · `GET/PATCH /users/me/preferences` · `PUT/GET/DELETE /users/me/avatar` · `GET /users/me/export` · `POST /users/me/delete` |
| Notifications | `GET /notifications` · `POST /notifications/read-all` · `POST /notifications/:id/read` · `DELETE /notifications/:id` |
| System | `GET /health` · `POST /internal/jobs/reminders` (`X-Jobs-Key`) |

## Example: log a habit

```http
POST /api/habits/4b1f…/completions
X-CSRF-Token: …
Content-Type: application/json

{ "mode": "increment", "value": 1 }
```

```json
{
  "habit": { "id": "4b1f…", "name": "Drink water", "today": { "value": 8, "target": 8, "done": true }, "streak": { "current": 6, "longest": 14, "unit": "day" } },
  "rewards": { "xpGained": 10, "totalXp": 460, "level": 3, "leveledUp": false, "newAchievements": [], "milestone": null, "completedChallenges": [] },
  "celebrate": true
}
```

Logging is idempotent per habit per day: `mode: "set"` replaces the day's value,
`increment` adds to it, `status: "skipped"` marks a rest day (neutral for streaks), and
`DELETE /habits/:id/completions/:date` undoes the day and reverses its XP.
