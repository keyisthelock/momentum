-- Momentum — example analytical queries (T-SQL) for exploring the data in Azure SQL.
-- These illustrate DP-900 concepts: aggregation, joins, grouping and windowing over the
-- transactional (OLTP) tables. Replace @UserId with a real user id.
DECLARE @UserId VARCHAR(36) = '00000000-0000-0000-0000-000000000000';

-- 1. Completions per category (GROUP BY + JOIN)
SELECT COALESCE(c.Name, 'Uncategorised') AS Category, COUNT(*) AS Completions
FROM dbo.HabitCompletions hc
JOIN dbo.Habits h ON h.Id = hc.HabitId
LEFT JOIN dbo.HabitCategories c ON c.Id = h.CategoryId
WHERE hc.UserId = @UserId AND hc.Status = 'done'
GROUP BY c.Name
ORDER BY Completions DESC;

-- 2. Weekly completion totals (date bucketing)
SELECT DATEADD(DAY, 1 - DATEPART(WEEKDAY, hc.LocalDate), hc.LocalDate) AS WeekStart, COUNT(*) AS Completions
FROM dbo.HabitCompletions hc
WHERE hc.UserId = @UserId AND hc.Status = 'done'
GROUP BY DATEADD(DAY, 1 - DATEPART(WEEKDAY, hc.LocalDate), hc.LocalDate)
ORDER BY WeekStart;

-- 3. 7-day rolling completions (window function)
WITH Daily AS (
  SELECT LocalDate, COUNT(*) AS Done
  FROM dbo.HabitCompletions
  WHERE UserId = @UserId AND Status = 'done'
  GROUP BY LocalDate
)
SELECT LocalDate, Done,
       SUM(Done) OVER (ORDER BY LocalDate ROWS BETWEEN 6 PRECEDING AND CURRENT ROW) AS Rolling7
FROM Daily
ORDER BY LocalDate;

-- 4. Average mood vs habits completed that day
SELECT m.Mood, AVG(CAST(x.Done AS FLOAT)) AS AvgHabitsDone, COUNT(*) AS Days
FROM dbo.MoodEntries m
CROSS APPLY (SELECT COUNT(*) AS Done FROM dbo.HabitCompletions hc
             WHERE hc.UserId = m.UserId AND hc.LocalDate = m.LocalDate AND hc.Status = 'done') x
WHERE m.UserId = @UserId
GROUP BY m.Mood
ORDER BY m.Mood;

-- 5. XP earned by source
SELECT Reason, SUM(Amount) AS TotalXp, COUNT(*) AS Grants
FROM dbo.ExperienceTransactions
WHERE UserId = @UserId
GROUP BY Reason;
