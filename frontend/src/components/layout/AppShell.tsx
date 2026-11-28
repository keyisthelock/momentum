import {
  BarChart3, Bell, CalendarDays, ChevronsLeft, ChevronsRight, Flag, LayoutGrid, Lightbulb, LogOut, Menu, Moon, NotebookPen, Settings, Sun, Timer, Trophy, User, X, ListChecks,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { clsx } from '../../lib/format';
import { useQuery } from '../../lib/query';
import { useSession } from '../../lib/session';
import { Logo } from './Logo';

const NAV = [
  { to: '/dashboard', label: 'Today', icon: LayoutGrid },
  { to: '/habits', label: 'Habits', icon: ListChecks },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  { to: '/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/insights', label: 'Insights', icon: Lightbulb },
  { to: '/achievements', label: 'Achievements', icon: Trophy },
  { to: '/focus', label: 'Focus', icon: Timer },
  { to: '/journal', label: 'Journal', icon: NotebookPen },
  { to: '/goals', label: 'Goals', icon: Flag },
];
const MOBILE_NAV = [NAV[0]!, NAV[1]!, NAV[3]!, NAV[6]!, NAV[7]!];

function useCollapsed() {
  const [collapsed, set] = useState(() => {
    try {
      return localStorage.getItem('momentum-sidebar') === 'collapsed';
    } catch {
      return false;
    }
  });
  const toggle = () =>
    set((c) => {
      try {
        localStorage.setItem('momentum-sidebar', c ? 'expanded' : 'collapsed');
      } catch {
        /* ignore */
      }
      return !c;
    });
  return [collapsed, toggle] as const;
}

export function AppShell({ children }: { children: ReactNode }) {
  const { user, signOut, resolvedTheme, setTheme } = useSession();
  const [collapsed, toggle] = useCollapsed();
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { data: notes } = useQuery<{ unread: number }>('/notifications?unread=true&pageSize=1');
  useEffect(() => setDrawer(false), [location.pathname]);

  const nav = (compact: boolean) => (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-3">
      {NAV.map(({ to, label, icon: I }) => (
        <NavLink
          key={to}
          to={to}
          title={compact ? label : undefined}
          className={({ isActive }) =>
            clsx(
              'group relative flex h-9 items-center gap-3 rounded-[10px] px-2.5 text-[14px] font-medium transition-colors',
              isActive ? 'bg-raised text-ink' : 'text-ink-2 hover:bg-raised/60 hover:text-ink',
              compact && 'justify-center px-0',
            )
          }
        >
          {({ isActive }) => (
            <>
              {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent" aria-hidden="true" />}
              <I size={18} strokeWidth={1.9} className={isActive ? 'text-accent' : ''} />
              {!compact && <span>{label}</span>}
            </>
          )}
        </NavLink>
      ))}
    </nav>
  );

  const footer = (compact: boolean) => (
    <div className={clsx('flex flex-col gap-0.5 border-t border-line px-3 py-3', compact && 'items-center')}>
      {[
        { to: '/notifications', label: 'Notifications', icon: Bell, count: notes?.unread ?? 0 },
        { to: '/settings', label: 'Settings', icon: Settings, count: 0 },
        { to: '/profile', label: user?.displayName ?? 'Profile', icon: User, count: 0 },
      ].map(({ to, label, icon: I, count }) => (
        <NavLink
          key={to}
          to={to}
          title={compact ? label : undefined}
          className={({ isActive }) =>
            clsx('relative flex h-9 w-full items-center gap-3 rounded-[10px] px-2.5 text-[14px] text-ink-2 hover:bg-raised/60 hover:text-ink', isActive && 'bg-raised text-ink', compact && 'justify-center px-0')
          }
        >
          <I size={18} strokeWidth={1.9} />
          {!compact && <span className="truncate">{label}</span>}
          {count > 0 && (
            <span className={clsx('rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-[18px] text-accent-ink tabular', compact ? 'absolute right-0.5 top-0.5' : 'ml-auto')} aria-label={`${count} unread`}>
              {count > 99 ? '99+' : count}
            </span>
          )}
        </NavLink>
      ))}
    </div>
  );

  return (
    <div className="min-h-dvh bg-bg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside className={clsx('fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-line bg-surface transition-[width] duration-200 lg:flex', collapsed ? 'w-[72px]' : 'w-[240px]')}>
        <div className={clsx('flex h-16 items-center px-4', collapsed ? 'justify-center' : 'justify-between')}>
          <Link to="/dashboard" aria-label="Momentum home">
            <Logo compact={collapsed} />
          </Link>
          {!collapsed && (
            <button onClick={toggle} aria-label="Collapse sidebar" className="rounded-md p-1 text-ink-3 hover:bg-raised hover:text-ink">
              <ChevronsLeft size={18} />
            </button>
          )}
        </div>
        {collapsed && (
          <button onClick={toggle} aria-label="Expand sidebar" className="mx-auto mb-2 rounded-md p-1 text-ink-3 hover:bg-raised hover:text-ink">
            <ChevronsRight size={18} />
          </button>
        )}
        {nav(collapsed)}
        {footer(collapsed)}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur lg:hidden">
        <button aria-label="Open menu" onClick={() => setDrawer(true)} className="-ml-2 rounded-md p-2 text-ink-2">
          <Menu size={20} />
        </button>
        <Link to="/dashboard" aria-label="Momentum home">
          <Logo />
        </Link>
        <Link to="/notifications" aria-label="Notifications" className="relative -mr-2 rounded-md p-2 text-ink-2">
          <Bell size={20} />
          {(notes?.unread ?? 0) > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent" />}
        </Link>
      </header>

      {/* Mobile drawer */}
      <AnimatePresence>
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div className="absolute inset-0 bg-black/50" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setDrawer(false)} />
            <motion.aside
              className="absolute inset-y-0 left-0 flex w-[272px] flex-col bg-surface"
              initial={{ x: -280 }}
              animate={{ x: 0, transition: { duration: 0.22, ease: [0.22, 1, 0.36, 1] } }}
              exit={{ x: -280, transition: { duration: 0.15 } }}
              aria-label="Menu"
            >
              <div className="flex h-14 items-center justify-between px-4">
                <Logo />
                <button aria-label="Close menu" onClick={() => setDrawer(false)} className="rounded-md p-2 text-ink-2">
                  <X size={18} />
                </button>
              </div>
              {nav(false)}
              {footer(false)}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className={clsx('transition-[padding] duration-200', collapsed ? 'lg:pl-[72px]' : 'lg:pl-[240px]')}>
        {/* Desktop utility bar */}
        <div className="hidden h-16 items-center justify-end gap-1 px-8 lg:flex">
          <button
            onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}
            className="rounded-[10px] p-2 text-ink-3 hover:bg-raised hover:text-ink"
            aria-label={`Switch to ${resolvedTheme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {resolvedTheme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            onClick={async () => {
              await signOut();
              navigate('/login');
            }}
            className="flex items-center gap-2 rounded-[10px] px-3 py-2 text-[13px] text-ink-3 hover:bg-raised hover:text-ink"
          >
            <LogOut size={16} /> Sign out
          </button>
        </div>
        {user?.isDemo && (
          <div className="mx-4 mt-4 rounded-[12px] border border-violet/30 bg-violet-soft px-4 py-2.5 text-[13px] text-ink lg:mx-8 lg:mt-0">
            You're exploring the demo account. Everything you see is sample data — <Link className="font-medium text-violet underline-offset-2 hover:underline" to="/register">create your own account</Link> to start fresh.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1200px] px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-12 lg:pt-4">
          {children}
        </main>
      </div>

      {/* Mobile bottom navigation */}
      <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {MOBILE_NAV.map(({ to, label, icon: I }) => (
          <NavLink key={to} to={to} className={({ isActive }) => clsx('flex flex-1 flex-col items-center gap-0.5 py-2 text-[11px] font-medium', isActive ? 'text-accent' : 'text-ink-3')}>
            <I size={20} strokeWidth={1.9} />
            {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
