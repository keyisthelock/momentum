# Database design

A normalised relational schema (3NF) in two dialect-specific migration sets that are kept
structurally identical:

- `database/migrations/sqlite/` — local development (SQLite via Node's built-in `node:sqlite`)
- `database/migrations/mssql/` — Azure SQL Database / SQL Server (T-SQL)

Migrations are forward-only, versioned, recorded in `SchemaMigrations`, and each runs in a
transaction. `npm run db:migrate` applies pending migrations; the API also applies them on
startup (`AUTO_MIGRATE=true`).

## Entity-relationship diagram

```mermaid
erDiagram
    Users ||--|| UserPreferences : has
    Users ||--o{ Sessions : "signs in with"
    Users ||--o{ HabitCategories : defines
    Users ||--o{ Habits : owns
    HabitCategories |o--o{ Habits : groups
    Habits ||--|{ HabitSchedules : "is scheduled by (versioned)"
    Habits ||--o{ HabitPauses : "is paused during"
    Habits ||--o{ HabitCompletions : "is logged in"
    Habits ||--o{ HabitReminders : "reminds via"
    Users ||--o{ HabitCompletions : records
    Users ||--o{ Goals : sets
    Goals ||--o{ GoalMilestones : "broken into"
    Habits |o--o{ Goals : supports
    Achievements ||--o{ UserAchievements : "awarded as"
    Users ||--o{ UserAchievements : earns
    Users ||--o{ ExperienceTransactions : "gains XP"
    Users ||--o{ WeeklyChallenges : "is given"
    Users ||--o{ JournalEntries : writes
    Users ||--o{ MoodEntries : "checks in"
    Users ||--o{ FocusSessions : focuses
    Habits |o--o{ FocusSessions : "credited to"
    Users ||--o{ Notifications : receives

    Users {
      varchar Id PK
      nvarchar Email UK
      nvarchar DisplayName
      varchar PasswordHash "nullable (Entra-only users)"
      varchar EntraObjectId UK "filtered unique"
      varchar TimeZone "IANA, e.g. Asia/Kolkata"
      int TotalXp "cached sum, CHECK >= 0"
      bit IsDemo
    }
    Habits {
      varchar Id PK
      varchar UserId FK
      varchar CategoryId FK "nullable"
      nvarchar Name
      varchar HabitType "boolean|numeric|duration|negative|weekly_target"
      decimal TargetValue "CHECK > 0"
      varchar Status "active|paused|archived"
      date StartDate
    }
    HabitSchedules {
      varchar Id PK
      varchar HabitId FK
      varchar Frequency "daily|custom|weekly"
      tinyint DaysMask "bit per weekday"
      tinyint TimesPerWeek "weekly targets"
      date EffectiveFrom "UK with HabitId"
    }
    HabitCompletions {
      varchar Id PK
      varchar HabitId FK
      varchar UserId FK
      date LocalDate "UK with HabitId"
      decimal Value
      varchar Status "done|skipped"
    }
    ExperienceTransactions {
      varchar Id PK
      varchar UserId FK
      int Amount
      varchar Reason
      varchar SourceKey "UK with UserId"
    }
    UserAchievements {
      varchar Id PK
      varchar UserId FK
      varchar AchievementId FK "UK with UserId"
      datetime2 EarnedAt
    }
    Notifications {
      varchar Id PK
      varchar UserId FK
      varchar Type
      varchar DedupeKey "UK with UserId"
      datetime2 ReadAt
    }
```

(`UserPreferences`, `Sessions`, `HabitCategories`, `HabitPauses`, `HabitReminders`,
`Goals`, `GoalMilestones`, `Achievements`, `WeeklyChallenges`, `JournalEntries`,
`MoodEntries` and `FocusSessions` are shown as relationships; their full column lists are
in the migration files.)

## Integrity rules enforced by the database

| Rule | Mechanism |
| --- | --- |
| One completion per habit per local day | `UQ_HabitCompletions_Habit_Date (HabitId, LocalDate)` |
| An achievement is earned at most once | `UQ_UserAchievements_User_Achievement` |
| XP is never granted twice for the same thing | `UQ_ExperienceTransactions_User_Source (UserId, SourceKey)` |
| A reminder/milestone notification is never duplicated | `UQ_Notifications_User_Dedupe (UserId, DedupeKey)` |
| One mood check-in and one reflection per day | `UQ_MoodEntries_User_Date`, filtered unique index on reflections |
| Unique emails; unique Entra object IDs (when present) | `UQ_Users_Email`, filtered `UX_Users_EntraObjectId` |
| Valid enumerations and ranges | `CHECK` constraints (types, statuses, mood 1–5, XP ≥ 0, times/week 1–7, …) |
| Referential integrity | Foreign keys on every relationship |

The application catches unique-violation errors (SQL Server 2627/2601, SQLite
`UNIQUE constraint failed`) and treats them as "already done", which makes rewards and
notifications **idempotent** and race-safe.

### Why schedules are versioned

Changing a habit from "every day" to "weekends" must not retroactively break last month's
streak. `HabitSchedules` stores each version with an `EffectiveFrom` date; streaks for any
past day are evaluated against the schedule in force on that day.

### Why `LocalDate` is a DATE, not a timestamp

A habit is done "on Tuesday" in the user's own time zone. The server computes the user's
local date from their IANA time zone (`Intl` API) and stores a calendar `DATE`, so a
completion logged at 23:30 in Kolkata is never attributed to the wrong day.

## Indexes

| Index | Supports |
| --- | --- |
| `IX_HabitCompletions_User_Date (UserId, LocalDate) INCLUDE (HabitId, Value, Status)` | dashboards, analytics, heatmap (covering index) |
| `IX_Habits_UserId_Status` | habit lists by status |
| `IX_Sessions_ExpiresAt` | expired-session cleanup |
| `IX_HabitReminders_Enabled (IsEnabled, LocalTime)` | reminder job |
| `IX_Notifications_User_Created` | notification centre pagination |
| `IX_JournalEntries_User_Date`, `IX_FocusSessions_User_Date`, `IX_Goals_UserId_Status`, … | per-user lists |

## SQL Server specifics

SQL Server rejects schemas with multiple cascade paths to one table, so a few
`ON DELETE SET NULL` relationships in SQLite are `NO ACTION` in T-SQL. The repositories
clear those references explicitly inside the same transaction before deleting a parent row
(e.g. deleting a habit unlinks its goals and focus sessions), so behaviour is identical on
both engines. Account deletion deletes every child table explicitly in one transaction.

## Transactions

Every multi-step write runs in a transaction: logging a completion together with its XP,
achievements and notifications; creating a habit with its first schedule version and
reminders; goals with milestones; account deletion. The SQLite adapter serialises
transactions with an async lock so concurrent requests can't interleave statements.

## Example analytical queries

`database/scripts/analytics-queries.sql` contains T-SQL you can run in the Azure portal
query editor: completions per category, weekly totals, a 7-day rolling window
(`SUM() OVER`), mood vs. completion, and XP by source.
