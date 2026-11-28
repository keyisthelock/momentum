-- Momentum — initial schema (Azure SQL Database / SQL Server, T-SQL)
-- Mirrors database/migrations/sqlite/001_initial_schema.sql. Keep both in sync.
--
-- SQL Server does not allow multiple cascade paths to the same table, so a few
-- relationships that are ON DELETE SET NULL in SQLite are NO ACTION here. The
-- application layer clears those references explicitly inside a transaction before
-- deleting a parent row (see backend/src/repositories), so behaviour is identical.

CREATE TABLE dbo.Users (
  Id              VARCHAR(36)    NOT NULL CONSTRAINT PK_Users PRIMARY KEY,
  Email           NVARCHAR(254)  NOT NULL,
  DisplayName     NVARCHAR(80)   NOT NULL,
  PasswordHash    VARCHAR(255)   NULL,
  EntraObjectId   VARCHAR(64)    NULL,
  TimeZone        VARCHAR(64)    NOT NULL CONSTRAINT DF_Users_TimeZone DEFAULT ('UTC'),
  AvatarBlobName  VARCHAR(200)   NULL,
  TotalXp         INT            NOT NULL CONSTRAINT DF_Users_TotalXp DEFAULT (0),
  IsDemo          BIT            NOT NULL CONSTRAINT DF_Users_IsDemo DEFAULT (0),
  CreatedAt       DATETIME2(3)   NOT NULL,
  UpdatedAt       DATETIME2(3)   NOT NULL,
  CONSTRAINT UQ_Users_Email UNIQUE (Email),
  CONSTRAINT CK_Users_TotalXp CHECK (TotalXp >= 0)
);
CREATE UNIQUE INDEX UX_Users_EntraObjectId ON dbo.Users (EntraObjectId) WHERE EntraObjectId IS NOT NULL;

CREATE TABLE dbo.UserPreferences (
  UserId                VARCHAR(36)  NOT NULL CONSTRAINT PK_UserPreferences PRIMARY KEY
                        CONSTRAINT FK_UserPreferences_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  Theme                 VARCHAR(10)  NOT NULL CONSTRAINT DF_UserPreferences_Theme DEFAULT ('system'),
  WeekStartsOn          TINYINT      NOT NULL CONSTRAINT DF_UserPreferences_WeekStartsOn DEFAULT (1),
  ReducedMotion         BIT          NOT NULL CONSTRAINT DF_UserPreferences_ReducedMotion DEFAULT (0),
  CelebrationsEnabled   BIT          NOT NULL CONSTRAINT DF_UserPreferences_Celebrations DEFAULT (1),
  ShowStreaks           BIT          NOT NULL CONSTRAINT DF_UserPreferences_ShowStreaks DEFAULT (1),
  ReminderNotifications BIT          NOT NULL CONSTRAINT DF_UserPreferences_Reminders DEFAULT (1),
  InsightsEnabled       BIT          NOT NULL CONSTRAINT DF_UserPreferences_Insights DEFAULT (1),
  AiCoachEnabled        BIT          NOT NULL CONSTRAINT DF_UserPreferences_AiCoach DEFAULT (0),
  AiCoachIncludeMood    BIT          NOT NULL CONSTRAINT DF_UserPreferences_AiCoachMood DEFAULT (0),
  TelemetryEnabled      BIT          NOT NULL CONSTRAINT DF_UserPreferences_Telemetry DEFAULT (1),
  HideJournalPreviews   BIT          NOT NULL CONSTRAINT DF_UserPreferences_HideJournal DEFAULT (0),
  PomodoroFocusMinutes  SMALLINT     NOT NULL CONSTRAINT DF_UserPreferences_Focus DEFAULT (25),
  PomodoroBreakMinutes  SMALLINT     NOT NULL CONSTRAINT DF_UserPreferences_Break DEFAULT (5),
  UpdatedAt             DATETIME2(3) NOT NULL,
  CONSTRAINT CK_UserPreferences_Theme CHECK (Theme IN ('system', 'light', 'dark')),
  CONSTRAINT CK_UserPreferences_WeekStartsOn CHECK (WeekStartsOn IN (0, 1)),
  CONSTRAINT CK_UserPreferences_Focus CHECK (PomodoroFocusMinutes BETWEEN 5 AND 120),
  CONSTRAINT CK_UserPreferences_Break CHECK (PomodoroBreakMinutes BETWEEN 1 AND 60)
);

CREATE TABLE dbo.Sessions (
  Id          VARCHAR(36)   NOT NULL CONSTRAINT PK_Sessions PRIMARY KEY,
  UserId      VARCHAR(36)   NOT NULL CONSTRAINT FK_Sessions_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  TokenHash   CHAR(64)      NOT NULL,
  CreatedAt   DATETIME2(3)  NOT NULL,
  ExpiresAt   DATETIME2(3)  NOT NULL,
  LastSeenAt  DATETIME2(3)  NOT NULL,
  UserAgent   NVARCHAR(300) NULL,
  CONSTRAINT UQ_Sessions_TokenHash UNIQUE (TokenHash)
);
CREATE INDEX IX_Sessions_UserId ON dbo.Sessions (UserId);
CREATE INDEX IX_Sessions_ExpiresAt ON dbo.Sessions (ExpiresAt);

CREATE TABLE dbo.HabitCategories (
  Id         VARCHAR(36)   NOT NULL CONSTRAINT PK_HabitCategories PRIMARY KEY,
  UserId     VARCHAR(36)   NOT NULL CONSTRAINT FK_HabitCategories_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  Name       NVARCHAR(50)  NOT NULL,
  Color      VARCHAR(20)   NOT NULL,
  Icon       VARCHAR(40)   NOT NULL,
  SortOrder  INT           NOT NULL CONSTRAINT DF_HabitCategories_SortOrder DEFAULT (0),
  CreatedAt  DATETIME2(3)  NOT NULL,
  CONSTRAINT UQ_HabitCategories_User_Name UNIQUE (UserId, Name)
);

CREATE TABLE dbo.Habits (
  Id           VARCHAR(36)    NOT NULL CONSTRAINT PK_Habits PRIMARY KEY,
  UserId       VARCHAR(36)    NOT NULL CONSTRAINT FK_Habits_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  CategoryId   VARCHAR(36)    NULL CONSTRAINT FK_Habits_HabitCategories REFERENCES dbo.HabitCategories (Id),
  Name         NVARCHAR(80)   NOT NULL,
  Description  NVARCHAR(300)  NULL,
  Notes        NVARCHAR(2000) NULL,
  Icon         VARCHAR(40)    NOT NULL,
  Color        VARCHAR(20)    NOT NULL,
  HabitType    VARCHAR(20)    NOT NULL,
  TargetValue  DECIMAL(10, 2) NOT NULL CONSTRAINT DF_Habits_TargetValue DEFAULT (1),
  Unit         NVARCHAR(30)   NULL,
  Status       VARCHAR(10)    NOT NULL CONSTRAINT DF_Habits_Status DEFAULT ('active'),
  StartDate    DATE           NOT NULL,
  SortOrder    INT            NOT NULL CONSTRAINT DF_Habits_SortOrder DEFAULT (0),
  CreatedAt    DATETIME2(3)   NOT NULL,
  UpdatedAt    DATETIME2(3)   NOT NULL,
  CONSTRAINT CK_Habits_Type CHECK (HabitType IN ('boolean', 'numeric', 'duration', 'negative', 'weekly_target')),
  CONSTRAINT CK_Habits_Status CHECK (Status IN ('active', 'paused', 'archived')),
  CONSTRAINT CK_Habits_Target CHECK (TargetValue > 0)
);
CREATE INDEX IX_Habits_UserId_Status ON dbo.Habits (UserId, Status);
CREATE INDEX IX_Habits_CategoryId ON dbo.Habits (CategoryId);

CREATE TABLE dbo.HabitSchedules (
  Id             VARCHAR(36)  NOT NULL CONSTRAINT PK_HabitSchedules PRIMARY KEY,
  HabitId        VARCHAR(36)  NOT NULL CONSTRAINT FK_HabitSchedules_Habits REFERENCES dbo.Habits (Id) ON DELETE CASCADE,
  Frequency      VARCHAR(10)  NOT NULL,
  DaysMask       TINYINT      NOT NULL CONSTRAINT DF_HabitSchedules_DaysMask DEFAULT (127),
  TimesPerWeek   TINYINT      NULL,
  EffectiveFrom  DATE         NOT NULL,
  CreatedAt      DATETIME2(3) NOT NULL,
  CONSTRAINT UQ_HabitSchedules_Habit_EffectiveFrom UNIQUE (HabitId, EffectiveFrom),
  CONSTRAINT CK_HabitSchedules_Frequency CHECK (Frequency IN ('daily', 'custom', 'weekly')),
  CONSTRAINT CK_HabitSchedules_DaysMask CHECK (DaysMask BETWEEN 1 AND 127),
  CONSTRAINT CK_HabitSchedules_TimesPerWeek CHECK (TimesPerWeek IS NULL OR TimesPerWeek BETWEEN 1 AND 7),
  CONSTRAINT CK_HabitSchedules_Weekly CHECK (Frequency <> 'weekly' OR TimesPerWeek IS NOT NULL)
);

CREATE TABLE dbo.HabitPauses (
  Id         VARCHAR(36)  NOT NULL CONSTRAINT PK_HabitPauses PRIMARY KEY,
  HabitId    VARCHAR(36)  NOT NULL CONSTRAINT FK_HabitPauses_Habits REFERENCES dbo.Habits (Id) ON DELETE CASCADE,
  StartDate  DATE         NOT NULL,
  EndDate    DATE         NULL,
  CreatedAt  DATETIME2(3) NOT NULL,
  CONSTRAINT CK_HabitPauses_Range CHECK (EndDate IS NULL OR EndDate >= StartDate)
);
CREATE INDEX IX_HabitPauses_HabitId ON dbo.HabitPauses (HabitId);

CREATE TABLE dbo.HabitCompletions (
  Id           VARCHAR(36)    NOT NULL CONSTRAINT PK_HabitCompletions PRIMARY KEY,
  HabitId      VARCHAR(36)    NOT NULL CONSTRAINT FK_HabitCompletions_Habits REFERENCES dbo.Habits (Id) ON DELETE CASCADE,
  UserId       VARCHAR(36)    NOT NULL CONSTRAINT FK_HabitCompletions_Users REFERENCES dbo.Users (Id),
  LocalDate    DATE           NOT NULL,
  Value        DECIMAL(10, 2) NOT NULL CONSTRAINT DF_HabitCompletions_Value DEFAULT (1),
  Status       VARCHAR(10)    NOT NULL CONSTRAINT DF_HabitCompletions_Status DEFAULT ('done'),
  Note         NVARCHAR(500)  NULL,
  CompletedAt  DATETIME2(3)   NOT NULL,
  UpdatedAt    DATETIME2(3)   NOT NULL,
  CONSTRAINT UQ_HabitCompletions_Habit_Date UNIQUE (HabitId, LocalDate),
  CONSTRAINT CK_HabitCompletions_Value CHECK (Value >= 0),
  CONSTRAINT CK_HabitCompletions_Status CHECK (Status IN ('done', 'skipped'))
);
CREATE INDEX IX_HabitCompletions_User_Date ON dbo.HabitCompletions (UserId, LocalDate) INCLUDE (HabitId, Value, Status);

CREATE TABLE dbo.HabitReminders (
  Id                 VARCHAR(36)  NOT NULL CONSTRAINT PK_HabitReminders PRIMARY KEY,
  HabitId            VARCHAR(36)  NOT NULL CONSTRAINT FK_HabitReminders_Habits REFERENCES dbo.Habits (Id) ON DELETE CASCADE,
  UserId             VARCHAR(36)  NOT NULL CONSTRAINT FK_HabitReminders_Users REFERENCES dbo.Users (Id),
  LocalTime          CHAR(5)      NOT NULL,
  IsEnabled          BIT          NOT NULL CONSTRAINT DF_HabitReminders_IsEnabled DEFAULT (1),
  LastSentLocalDate  DATE         NULL,
  CreatedAt          DATETIME2(3) NOT NULL,
  CONSTRAINT UQ_HabitReminders_Habit_Time UNIQUE (HabitId, LocalTime),
  CONSTRAINT CK_HabitReminders_LocalTime CHECK (LocalTime LIKE '[0-2][0-9]:[0-5][0-9]')
);
CREATE INDEX IX_HabitReminders_Enabled ON dbo.HabitReminders (IsEnabled, LocalTime);

CREATE TABLE dbo.Goals (
  Id           VARCHAR(36)    NOT NULL CONSTRAINT PK_Goals PRIMARY KEY,
  UserId       VARCHAR(36)    NOT NULL CONSTRAINT FK_Goals_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  HabitId      VARCHAR(36)    NULL CONSTRAINT FK_Goals_Habits REFERENCES dbo.Habits (Id),
  Title        NVARCHAR(120)  NOT NULL,
  Description  NVARCHAR(1000) NULL,
  TargetDate   DATE           NULL,
  Status       VARCHAR(10)    NOT NULL CONSTRAINT DF_Goals_Status DEFAULT ('active'),
  CompletedAt  DATETIME2(3)   NULL,
  CreatedAt    DATETIME2(3)   NOT NULL,
  UpdatedAt    DATETIME2(3)   NOT NULL,
  CONSTRAINT CK_Goals_Status CHECK (Status IN ('active', 'completed', 'archived'))
);
CREATE INDEX IX_Goals_UserId_Status ON dbo.Goals (UserId, Status);

CREATE TABLE dbo.GoalMilestones (
  Id         VARCHAR(36)   NOT NULL CONSTRAINT PK_GoalMilestones PRIMARY KEY,
  GoalId     VARCHAR(36)   NOT NULL CONSTRAINT FK_GoalMilestones_Goals REFERENCES dbo.Goals (Id) ON DELETE CASCADE,
  Title      NVARCHAR(120) NOT NULL,
  IsDone     BIT           NOT NULL CONSTRAINT DF_GoalMilestones_IsDone DEFAULT (0),
  DoneAt     DATETIME2(3)  NULL,
  SortOrder  INT           NOT NULL CONSTRAINT DF_GoalMilestones_SortOrder DEFAULT (0),
  CreatedAt  DATETIME2(3)  NOT NULL
);
CREATE INDEX IX_GoalMilestones_GoalId ON dbo.GoalMilestones (GoalId);

CREATE TABLE dbo.Achievements (
  Id           VARCHAR(40)   NOT NULL CONSTRAINT PK_Achievements PRIMARY KEY,
  Name         NVARCHAR(60)  NOT NULL,
  Description  NVARCHAR(200) NOT NULL,
  Icon         VARCHAR(40)   NOT NULL,
  Tier         VARCHAR(10)   NOT NULL,
  XpReward     INT           NOT NULL,
  SortOrder    INT           NOT NULL CONSTRAINT DF_Achievements_SortOrder DEFAULT (0),
  CONSTRAINT CK_Achievements_Tier CHECK (Tier IN ('bronze', 'silver', 'gold')),
  CONSTRAINT CK_Achievements_Xp CHECK (XpReward >= 0)
);

CREATE TABLE dbo.UserAchievements (
  Id             VARCHAR(36)  NOT NULL CONSTRAINT PK_UserAchievements PRIMARY KEY,
  UserId         VARCHAR(36)  NOT NULL CONSTRAINT FK_UserAchievements_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  AchievementId  VARCHAR(40)  NOT NULL CONSTRAINT FK_UserAchievements_Achievements REFERENCES dbo.Achievements (Id),
  EarnedAt       DATETIME2(3) NOT NULL,
  CONSTRAINT UQ_UserAchievements_User_Achievement UNIQUE (UserId, AchievementId)
);

CREATE TABLE dbo.ExperienceTransactions (
  Id         VARCHAR(36)   NOT NULL CONSTRAINT PK_ExperienceTransactions PRIMARY KEY,
  UserId     VARCHAR(36)   NOT NULL CONSTRAINT FK_ExperienceTransactions_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  Amount     INT           NOT NULL,
  Reason     VARCHAR(20)   NOT NULL,
  SourceKey  VARCHAR(200)  NOT NULL,
  CreatedAt  DATETIME2(3)  NOT NULL,
  CONSTRAINT UQ_ExperienceTransactions_User_Source UNIQUE (UserId, SourceKey),
  CONSTRAINT CK_ExperienceTransactions_Reason CHECK (Reason IN ('completion', 'achievement', 'challenge', 'focus'))
);
CREATE INDEX IX_ExperienceTransactions_User_Created ON dbo.ExperienceTransactions (UserId, CreatedAt);

CREATE TABLE dbo.WeeklyChallenges (
  Id           VARCHAR(36)   NOT NULL CONSTRAINT PK_WeeklyChallenges PRIMARY KEY,
  UserId       VARCHAR(36)   NOT NULL CONSTRAINT FK_WeeklyChallenges_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  WeekStart    DATE          NOT NULL,
  Code         VARCHAR(40)   NOT NULL,
  Title        NVARCHAR(120) NOT NULL,
  Target       INT           NOT NULL,
  XpReward     INT           NOT NULL,
  CompletedAt  DATETIME2(3)  NULL,
  CreatedAt    DATETIME2(3)  NOT NULL,
  CONSTRAINT UQ_WeeklyChallenges_User_Week_Code UNIQUE (UserId, WeekStart, Code),
  CONSTRAINT CK_WeeklyChallenges_Target CHECK (Target > 0)
);

CREATE TABLE dbo.JournalEntries (
  Id         VARCHAR(36)    NOT NULL CONSTRAINT PK_JournalEntries PRIMARY KEY,
  UserId     VARCHAR(36)    NOT NULL CONSTRAINT FK_JournalEntries_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  LocalDate  DATE           NOT NULL,
  Kind       VARCHAR(12)    NOT NULL CONSTRAINT DF_JournalEntries_Kind DEFAULT ('journal'),
  Title      NVARCHAR(120)  NULL,
  Body       NVARCHAR(MAX)  NOT NULL,
  Prompt     NVARCHAR(200)  NULL,
  CreatedAt  DATETIME2(3)   NOT NULL,
  UpdatedAt  DATETIME2(3)   NOT NULL,
  CONSTRAINT CK_JournalEntries_Kind CHECK (Kind IN ('journal', 'reflection'))
);
CREATE INDEX IX_JournalEntries_User_Date ON dbo.JournalEntries (UserId, LocalDate);
CREATE UNIQUE INDEX UX_JournalEntries_Reflection ON dbo.JournalEntries (UserId, LocalDate) WHERE Kind = 'reflection';

CREATE TABLE dbo.MoodEntries (
  Id         VARCHAR(36)   NOT NULL CONSTRAINT PK_MoodEntries PRIMARY KEY,
  UserId     VARCHAR(36)   NOT NULL CONSTRAINT FK_MoodEntries_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  LocalDate  DATE          NOT NULL,
  Mood       TINYINT       NOT NULL,
  Energy     TINYINT       NULL,
  Note       NVARCHAR(500) NULL,
  CreatedAt  DATETIME2(3)  NOT NULL,
  UpdatedAt  DATETIME2(3)  NOT NULL,
  CONSTRAINT UQ_MoodEntries_User_Date UNIQUE (UserId, LocalDate),
  CONSTRAINT CK_MoodEntries_Mood CHECK (Mood BETWEEN 1 AND 5),
  CONSTRAINT CK_MoodEntries_Energy CHECK (Energy IS NULL OR Energy BETWEEN 1 AND 5)
);

CREATE TABLE dbo.FocusSessions (
  Id              VARCHAR(36)  NOT NULL CONSTRAINT PK_FocusSessions PRIMARY KEY,
  UserId          VARCHAR(36)  NOT NULL CONSTRAINT FK_FocusSessions_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  HabitId         VARCHAR(36)  NULL CONSTRAINT FK_FocusSessions_Habits REFERENCES dbo.Habits (Id),
  Mode            VARCHAR(10)  NOT NULL,
  PlannedMinutes  SMALLINT     NOT NULL,
  ActualSeconds   INT          NOT NULL CONSTRAINT DF_FocusSessions_Actual DEFAULT (0),
  Status          VARCHAR(10)  NOT NULL CONSTRAINT DF_FocusSessions_Status DEFAULT ('running'),
  LocalDate       DATE         NOT NULL,
  StartedAt       DATETIME2(3) NOT NULL,
  EndedAt         DATETIME2(3) NULL,
  CONSTRAINT CK_FocusSessions_Mode CHECK (Mode IN ('pomodoro', 'custom')),
  CONSTRAINT CK_FocusSessions_Planned CHECK (PlannedMinutes BETWEEN 1 AND 240),
  CONSTRAINT CK_FocusSessions_Actual CHECK (ActualSeconds >= 0),
  CONSTRAINT CK_FocusSessions_Status CHECK (Status IN ('running', 'completed', 'cancelled'))
);
CREATE INDEX IX_FocusSessions_User_Date ON dbo.FocusSessions (UserId, LocalDate);

CREATE TABLE dbo.Notifications (
  Id         VARCHAR(36)   NOT NULL CONSTRAINT PK_Notifications PRIMARY KEY,
  UserId     VARCHAR(36)   NOT NULL CONSTRAINT FK_Notifications_Users REFERENCES dbo.Users (Id) ON DELETE CASCADE,
  Type       VARCHAR(12)   NOT NULL,
  Title      NVARCHAR(120) NOT NULL,
  Body       NVARCHAR(400) NULL,
  Link       VARCHAR(200)  NULL,
  DedupeKey  VARCHAR(200)  NOT NULL,
  ReadAt     DATETIME2(3)  NULL,
  CreatedAt  DATETIME2(3)  NOT NULL,
  CONSTRAINT UQ_Notifications_User_Dedupe UNIQUE (UserId, DedupeKey),
  CONSTRAINT CK_Notifications_Type CHECK (Type IN ('reminder', 'achievement', 'level', 'milestone', 'challenge', 'system'))
);
CREATE INDEX IX_Notifications_User_Created ON dbo.Notifications (UserId, CreatedAt DESC);
