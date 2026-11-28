import { Award, Bell, CheckCheck, Flag, Mountain, Sprout, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { QuietBellArt } from '../components/ui/illustrations';
import { Button, EmptyState, ErrorState, IconButton, PageHeader, Panel, Segmented, Skeleton } from '../components/ui';
import { del, post } from '../lib/api';
import { clsx, relativeTime } from '../lib/format';
import { invalidate, useQuery } from '../lib/query';
import type { Notification, Paged } from '../lib/types';

const ICON = { reminder: Bell, achievement: Award, level: Mountain, milestone: Sprout, challenge: Flag, system: Bell };

export default function Notifications() {
  const [filter, setFilter] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useQuery<Paged<Notification> & { unread: number }>(`/notifications?page=${page}&pageSize=20${filter === 'unread' ? '&unread=true' : ''}`);
  const refresh = () => invalidate('/notifications', '/dashboard');
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div>
      <PageHeader
        title="Notifications"
        description="Reminders, milestones and achievements."
        actions={data && data.unread > 0 ? <Button variant="secondary" icon={<CheckCheck size={16} />} onClick={async () => { await post('/notifications/read-all'); refresh(); }}>Mark all as read</Button> : undefined}
      />
      <div className="mb-4">
        <Segmented label="Filter" value={filter} onChange={(f) => { setFilter(f); setPage(1); }} options={[{ value: 'all', label: 'All' }, { value: 'unread', label: `Unread${data?.unread ? ` (${data.unread})` : ''}` }]} />
      </div>
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading ? (
        <div className="space-y-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-16" />)}</div>
      ) : !data?.items.length ? (
        <Panel><EmptyState illustration={<QuietBellArt />} title={filter === 'unread' ? 'You’re all caught up' : 'No notifications yet'} body="Set a reminder on a habit and Momentum will nudge you at that time — only if it isn’t done yet." /></Panel>
      ) : (
        <Panel as="div">
          <ul className="divide-y divide-line">
            {data.items.map((n) => {
              const I = ICON[n.type];
              const body = (
                <>
                  <p className={clsx('text-[14.5px]', n.readAt ? 'text-ink-2' : 'font-medium text-ink')}>{n.title}</p>
                  {n.body && <p className="mt-0.5 text-[13px] text-ink-3">{n.body}</p>}
                  <p className="mt-1 text-[12px] text-ink-3">{relativeTime(n.createdAt)}</p>
                </>
              );
              return (
                <li key={n.id} className="flex items-start gap-3 px-5 py-4">
                  <span className={clsx('mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full', n.type === 'achievement' || n.type === 'level' ? 'bg-violet-soft text-violet' : 'bg-accent-soft text-accent')}>
                    <I size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    {n.link ? (
                      <Link to={n.link} onClick={() => !n.readAt && post(`/notifications/${n.id}/read`).then(refresh)} className="block hover:underline">{body}</Link>
                    ) : (
                      body
                    )}
                  </div>
                  {!n.readAt && (
                    <Button size="sm" variant="ghost" onClick={async () => { await post(`/notifications/${n.id}/read`); refresh(); }}>Mark read</Button>
                  )}
                  <IconButton label="Delete notification" className="hover:text-danger" onClick={async () => { await del(`/notifications/${n.id}`); refresh(); }}>
                    <Trash2 size={15} />
                  </IconButton>
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <nav className="flex items-center justify-between border-t border-line px-5 py-3 text-[13px] text-ink-3" aria-label="Pagination">
              <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
              <span>Page {page} of {pages}</span>
              <Button size="sm" variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</Button>
            </nav>
          )}
        </Panel>
      )}
    </div>
  );
}
