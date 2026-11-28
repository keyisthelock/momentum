import { Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { NotebookArt } from '../components/ui/illustrations';
import { Button, EmptyState, ErrorState, Field, IconButton, Input, Modal, PageHeader, Panel, PanelHeader, Segmented, Skeleton, Textarea } from '../components/ui';
import { ApiError, del, patch, post } from '../lib/api';
import { useCelebrate } from '../lib/celebrate';
import { fmtDate } from '../lib/format';
import { invalidate, useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import type { JournalEntry, Paged, Rewards } from '../lib/types';

const MOOD_LABEL = ['', 'Rough', 'Low', 'Okay', 'Good', 'Great'];

function Reflection() {
  const { data } = useQuery<{ date: string; prompt: string; reflection: JournalEntry | null }>('/journal/today');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const celebrate = useCelebrate();
  const { preferences } = useSession();
  useEffect(() => setBody(data?.reflection?.body ?? ''), [data?.reflection?.body]);
  if (!data) return <Skeleton className="h-48" />;
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    try {
      if (data!.reflection) await patch(`/journal/${data!.reflection.id}`, { body });
      else {
        const r = await post<{ rewards: Rewards }>('/journal', { kind: 'reflection', body });
        celebrate(r.rewards, preferences?.celebrationsEnabled ?? true);
      }
      invalidate('/journal', '/dashboard', '/gamification');
      toast({ kind: 'success', message: 'Reflection saved' });
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Panel>
      <PanelHeader title="Today’s reflection" subtitle={fmtDate(data.date, { weekday: 'long', month: 'long', day: 'numeric' })} />
      <form onSubmit={save} className="px-5 pb-5 pt-3">
        <label htmlFor="reflection" className="mb-2 block font-display text-[19px] font-medium leading-snug">{data.prompt}</label>
        <Textarea id="reflection" value={body} onChange={(e) => setBody(e.target.value)} rows={4} maxLength={20000} placeholder="A sentence or two is plenty." />
        <div className="mt-3 flex justify-end">
          <Button type="submit" loading={saving} disabled={!body.trim()}>{data.reflection ? 'Update reflection' : 'Save reflection'}</Button>
        </div>
      </form>
    </Panel>
  );
}

function EntryEditor({ entry, open, onClose }: { entry: JournalEntry | null; open: boolean; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [saving, setSaving] = useState(false);
  const toast = useToast();
  const celebrate = useCelebrate();
  const { preferences } = useSession();
  useEffect(() => {
    if (open) {
      setTitle(entry?.title ?? '');
      setBody(entry?.body ?? '');
    }
  }, [open, entry]);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setSaving(true);
    try {
      if (entry) await patch(`/journal/${entry.id}`, { title: title || null, body });
      else {
        const r = await post<{ rewards: Rewards }>('/journal', { kind: 'journal', title: title || null, body });
        celebrate(r.rewards, preferences?.celebrationsEnabled ?? true);
      }
      invalidate('/journal', '/gamification', '/dashboard');
      toast({ kind: 'success', message: entry ? 'Entry updated' : 'Entry saved' });
      onClose();
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setSaving(false);
    }
  }
  return (
    <Modal open={open} onClose={onClose} title={entry ? 'Edit entry' : 'New journal entry'} size="lg" footer={<><Button variant="ghost" onClick={onClose}>Cancel</Button><Button type="submit" form="journal-form" loading={saving} disabled={!body.trim()}>Save entry</Button></>}>
      <form id="journal-form" onSubmit={save} className="space-y-4">
        <Field label="Title (optional)" id="j-title"><Input id="j-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></Field>
        <Field label="Entry" id="j-body"><Textarea id="j-body" value={body} onChange={(e) => setBody(e.target.value)} rows={10} maxLength={20000} /></Field>
      </form>
    </Modal>
  );
}

export default function Journal() {
  const [params] = useSearchParams();
  const { preferences } = useSession();
  const [kind, setKind] = useState<'journal' | 'reflection'>('journal');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [editor, setEditor] = useState<{ open: boolean; entry: JournalEntry | null }>({ open: false, entry: null });
  const [expanded, setExpanded] = useState<string | null>(null);
  const toast = useToast();
  const key = `/journal?${new URLSearchParams({ kind, page: String(page), pageSize: '10', ...(query ? { q: query } : {}) })}`;
  const { data, error, loading, reload } = useQuery<Paged<JournalEntry>>(key);
  const { data: moods } = useQuery<{ items: { date: string; mood: number }[] }>('/mood');
  useEffect(() => setPage(1), [kind, query]);
  useEffect(() => {
    if (params.get('reflect') === '1') document.getElementById('reflection')?.focus();
  }, [params]);
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Journal" description="A private place for reflection. Entries are never used by insights or shared with the AI coach." actions={<Button icon={<Plus size={16} />} onClick={() => setEditor({ open: true, entry: null })}>New entry</Button>} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Reflection />
        <Panel>
          <PanelHeader title="Mood, last 30 days" subtitle={moods ? `${moods.items.length} check-ins` : undefined} />
          <div className="flex h-[150px] items-end gap-[3px] px-5 pb-5 pt-4" role="img" aria-label="Mood check-ins over the last 30 days">
            {moods?.items.map((m) => (
              <div key={m.date} className="flex-1 rounded-t-[3px] bg-violet/70" style={{ height: `${(m.mood / 5) * 100}%` }} title={`${fmtDate(m.date)}: ${MOOD_LABEL[m.mood]}`} />
            ))}
            {moods?.items.length === 0 && <p className="text-[14px] text-ink-3">Check in from the Today page to see your mood here.</p>}
          </div>
        </Panel>
      </div>

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
          <Segmented label="Entry type" value={kind} onChange={setKind} options={[{ value: 'journal', label: 'Entries' }, { value: 'reflection', label: 'Reflections' }]} />
          <form onSubmit={(e) => { e.preventDefault(); setQuery(q.trim()); }} className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" />
            <Input aria-label="Search journal" placeholder="Search" value={q} onChange={(e) => setQ(e.target.value)} className="w-56 pl-9" />
          </form>
        </div>
        <div className="px-5 pb-5 pt-4">
          {error ? (
            <ErrorState message={error.message} onRetry={reload} />
          ) : loading ? (
            <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16" />)}</div>
          ) : !data?.items.length ? (
            <EmptyState illustration={<NotebookArt />} title={query ? 'No matching entries' : 'Nothing written yet'} body={query ? 'Try a different word.' : 'Write a few lines about your day. Nobody else can see this.'} />
          ) : (
            <>
              <ul className="divide-y divide-line">
                {data.items.map((e) => (
                  <li key={e.id} className="py-4">
                    <div className="flex items-start justify-between gap-3">
                      <button className="min-w-0 text-left" onClick={() => setExpanded(expanded === e.id ? null : e.id)} aria-expanded={expanded === e.id}>
                        <p className="text-[12.5px] text-ink-3">{fmtDate(e.date, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</p>
                        <p className="mt-0.5 text-[15px] font-medium">{e.title || e.prompt || 'Untitled'}</p>
                        {(expanded === e.id || !preferences?.hideJournalPreviews) && (
                          <p className={expanded === e.id ? 'mt-1.5 whitespace-pre-wrap text-[14px] leading-6 text-ink-2' : 'mt-1 line-clamp-2 text-[14px] text-ink-2'}>{e.body}</p>
                        )}
                      </button>
                      <div className="flex shrink-0">
                        <IconButton label="Edit entry" onClick={() => setEditor({ open: true, entry: e })}><Pencil size={15} /></IconButton>
                        <IconButton
                          label="Delete entry"
                          className="hover:text-danger"
                          onClick={async () => {
                            try {
                              await del(`/journal/${e.id}`);
                              invalidate('/journal');
                              toast({ kind: 'success', message: 'Entry deleted' });
                            } catch (err) {
                              toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not delete.' });
                            }
                          }}
                        >
                          <Trash2 size={15} />
                        </IconButton>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
              {pages > 1 && (
                <nav className="mt-4 flex items-center justify-between text-[13px] text-ink-3" aria-label="Pagination">
                  <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Newer</Button>
                  <span>Page {page} of {pages}</span>
                  <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => setPage(page + 1)}>Older</Button>
                </nav>
              )}
            </>
          )}
        </div>
      </Panel>
      <EntryEditor open={editor.open} entry={editor.entry} onClose={() => setEditor({ open: false, entry: null })} />
    </div>
  );
}
