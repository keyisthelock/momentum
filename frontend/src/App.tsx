import { lazy, type ReactNode, Suspense, useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { Skeleton } from './components/ui';
import { useSession } from './lib/session';

const Landing = lazy(() => import('./pages/Landing'));
const Auth = lazy(() => import('./pages/Auth'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Habits = lazy(() => import('./pages/Habits'));
const HabitDetail = lazy(() => import('./pages/HabitDetail'));
const CalendarPage = lazy(() => import('./pages/Calendar'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Insights = lazy(() => import('./pages/Insights'));
const Achievements = lazy(() => import('./pages/Achievements'));
const Focus = lazy(() => import('./pages/Focus'));
const Journal = lazy(() => import('./pages/Journal'));
const Goals = lazy(() => import('./pages/Goals'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Profile = lazy(() => import('./pages/Profile'));
const Settings = lazy(() => import('./pages/Settings'));
const NotFound = lazy(() => import('./pages/NotFound'));

function PageFallback() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-56" />
      <Skeleton className="h-5 w-80" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
        <Skeleton className="h-40" />
      </div>
    </div>
  );
}

const TITLES: Record<string, string> = {
  '/dashboard': 'Today',
  '/habits': 'Habits',
  '/calendar': 'Calendar',
  '/analytics': 'Analytics',
  '/insights': 'Insights',
  '/achievements': 'Achievements',
  '/focus': 'Focus',
  '/journal': 'Journal',
  '/goals': 'Goals',
  '/notifications': 'Notifications',
  '/profile': 'Profile',
  '/settings': 'Settings',
  '/login': 'Sign in',
  '/register': 'Create account',
};

function Private({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const location = useLocation();
  if (status === 'loading')
    return (
      <div className="flex min-h-dvh items-center justify-center" aria-busy="true">
        <Skeleton className="h-10 w-40" />
      </div>
    );
  if (status === 'signed-out') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return (
    <AppShell>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </AppShell>
  );
}

function PublicOnly({ children }: { children: ReactNode }) {
  const { status } = useSession();
  if (status === 'signed-in') return <Navigate to="/dashboard" replace />;
  return <Suspense fallback={null}>{children}</Suspense>;
}

export function App() {
  const location = useLocation();
  useEffect(() => {
    const key = Object.keys(TITLES).find((k) => location.pathname.startsWith(k));
    document.title = key ? `${TITLES[key]} · Momentum` : 'Momentum — Become better, one day at a time';
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <Routes>
      <Route path="/" element={<Suspense fallback={null}><Landing /></Suspense>} />
      <Route path="/login" element={<PublicOnly><Auth mode="login" /></PublicOnly>} />
      <Route path="/register" element={<PublicOnly><Auth mode="register" /></PublicOnly>} />
      <Route path="/dashboard" element={<Private><Dashboard /></Private>} />
      <Route path="/habits" element={<Private><Habits /></Private>} />
      <Route path="/habits/:id" element={<Private><HabitDetail /></Private>} />
      <Route path="/calendar" element={<Private><CalendarPage /></Private>} />
      <Route path="/analytics" element={<Private><Analytics /></Private>} />
      <Route path="/insights" element={<Private><Insights /></Private>} />
      <Route path="/achievements" element={<Private><Achievements /></Private>} />
      <Route path="/focus" element={<Private><Focus /></Private>} />
      <Route path="/journal" element={<Private><Journal /></Private>} />
      <Route path="/goals" element={<Private><Goals /></Private>} />
      <Route path="/notifications" element={<Private><Notifications /></Private>} />
      <Route path="/profile" element={<Private><Profile /></Private>} />
      <Route path="/settings" element={<Private><Settings /></Private>} />
      <Route path="*" element={<Suspense fallback={null}><NotFound /></Suspense>} />
    </Routes>
  );
}
