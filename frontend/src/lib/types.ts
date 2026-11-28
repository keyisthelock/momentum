/** Shapes returned by the Momentum API (mirrors backend DTOs). */
export type HabitType = 'boolean' | 'numeric' | 'duration' | 'negative' | 'weekly_target';
export type HabitStatus = 'active' | 'paused' | 'archived';

export interface User {
  id: string;
  email: string;
  displayName: string;
  timeZone: string;
  hasAvatar: boolean;
  hasPassword: boolean;
  microsoftLinked: boolean;
  totalXp: number;
  isDemo: boolean;
  createdAt: string;
}

export interface Preferences {
  theme: 'system' | 'light' | 'dark';
  weekStartsOn: 0 | 1;
  reducedMotion: boolean;
  celebrationsEnabled: boolean;
  showStreaks: boolean;
  reminderNotifications: boolean;
  insightsEnabled: boolean;
  aiCoachEnabled: boolean;
  aiCoachIncludeMood: boolean;
  telemetryEnabled: boolean;
  hideJournalPreviews: boolean;
  pomodoroFocusMinutes: number;
  pomodoroBreakMinutes: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  icon: string;
  sortOrder: number;
}

export interface Habit {
  id: string;
  categoryId: string | null;
  name: string;
  description: string | null;
  notes: string | null;
  icon: string;
  color: string;
  type: HabitType;
  targetValue: number;
  unit: string | null;
  status: HabitStatus;
  startDate: string;
  schedule: { frequency: 'daily' | 'custom' | 'weekly'; days: number[]; timesPerWeek: number | null; effectiveFrom: string };
  reminders: { id: string; time: string; enabled: boolean }[];
  today: { scheduledToday: boolean; value: number; target: number; done: boolean; skipped: boolean; weekly?: { count: number; required: number; weekStart: string } };
  streak: { current: number; longest: number; unit: 'day' | 'week' };
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  icon: string;
  tier: 'bronze' | 'silver' | 'gold';
  xpReward: number;
}

export interface Rewards {
  xpGained: number;
  totalXp: number;
  level: number;
  leveledUp: boolean;
  newAchievements: Achievement[];
  milestone: { habitId: string; streak: number; unit: 'day' | 'week' } | null;
  completedChallenges: { code: string; title: string; xpReward: number }[];
}

export interface Challenge {
  id: string;
  code: string;
  title: string;
  target: number;
  progress: number;
  xpReward: number;
  completed: boolean;
}

export interface Dashboard {
  today: string;
  timeZone: string;
  displayName: string;
  isDemo: boolean;
  habits: Habit[];
  otherHabits: Pick<Habit, 'id' | 'name' | 'icon' | 'color' | 'status' | 'schedule'>[];
  stats: {
    scheduledToday: number;
    completedToday: number;
    todayRate: number | null;
    weekRate: number | null;
    bestCurrentStreak: number;
    longestStreak: number;
    totalCompleted: number;
    activeHabits: number;
  };
  trend: { date: string; met: number; scheduled: number; rate: number | null }[];
  month: { date: string; met: number; scheduled: number }[];
  reminders: { habitId: string; name: string; icon: string; color: string; time: string }[];
  recentAchievements: (Achievement & { earnedAt: string })[];
  level: { level: number; totalXp: number; progress: number; nextLevelXp: number; currentLevelXp: number };
  challenges: Challenge[];
  checkins: { mood: { mood: number; energy: number | null; note: string | null } | null; reflectionWritten: boolean };
  unreadNotifications: number;
  message: string;
  preferences: { showStreaks: boolean; celebrationsEnabled: boolean };
  scheduledTomorrow: number;
}

export interface HabitPerf {
  habitId: string;
  name: string;
  icon: string;
  color: string;
  categoryId: string | null;
  type: HabitType;
  status: HabitStatus;
  unit: 'day' | 'week';
  met: number;
  missed: number;
  skipped: number;
  rate: number | null;
  currentStreak: number;
  longestStreak: number;
  recentMisses: number;
}

export interface AnalyticsSummary {
  range: { from: string; to: string; today: string };
  totals: { scheduled: number; met: number; rate: number | null; allTimeCompleted: number; allTimeActiveDays: number; focusMinutes: number; averageMood: number | null };
  daily: { date: string; scheduled: number; met: number; rate: number | null }[];
  weekly: { weekStart: string; scheduled: number; met: number; rate: number | null }[];
  monthly: { month: string; scheduled: number; met: number; rate: number | null }[];
  dayOfWeek: { day: number; scheduled: number; met: number; rate: number | null }[];
  categories: { categoryId: string | null; name: string; color: string; completions: number }[];
  habits: HabitPerf[];
  mostConsistent: HabitPerf[];
  needsAttention: HabitPerf[];
  mood: { date: string; mood: number; energy: number | null }[];
  focus: { date: string; minutes: number; sessions: number }[];
}

export interface Heatmap {
  from: string;
  to: string;
  days: { date: string; met: number; scheduled: number; rate: number | null }[];
  totalMet: number;
}

export interface Insight {
  id: string;
  rule: string;
  tone: 'positive' | 'neutral' | 'suggestion';
  title: string;
  message: string;
  evidence: string;
  habitId?: string;
}

export interface Paged<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface JournalEntry {
  id: string;
  date: string;
  kind: 'journal' | 'reflection';
  title: string | null;
  body: string;
  prompt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  id: string;
  habitId: string | null;
  title: string;
  description: string | null;
  targetDate: string | null;
  status: 'active' | 'completed' | 'archived';
  completedAt: string | null;
  milestones: { id: string; title: string; done: boolean; doneAt: string | null }[];
  progress: number;
}

export interface Notification {
  id: string;
  type: 'reminder' | 'achievement' | 'level' | 'milestone' | 'challenge' | 'system';
  title: string;
  body: string | null;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface FocusSession {
  id: string;
  habitId: string | null;
  mode: 'pomodoro' | 'custom';
  plannedMinutes: number;
  actualSeconds: number;
  status: 'running' | 'completed' | 'cancelled';
  date: string;
  startedAt: string;
}
