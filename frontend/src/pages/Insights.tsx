import { Lightbulb, MessageCircle, Send, Sparkles, ThumbsUp, Wrench } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChartArt } from '../components/ui/illustrations';
import { Badge, Button, EmptyState, ErrorState, Input, PageHeader, Panel, PanelHeader, Skeleton } from '../components/ui';
import { ApiError, post } from '../lib/api';
import { fmtDate } from '../lib/format';
import { useQuery } from '../lib/query';
import type { Insight } from '../lib/types';

const TONE = {
  positive: { icon: ThumbsUp, label: 'Going well', badge: 'accent' as const },
  suggestion: { icon: Wrench, label: 'Suggestion', badge: 'warn' as const },
  neutral: { icon: Lightbulb, label: 'Pattern', badge: 'neutral' as const },
};

function Coach() {
  const [history, setHistory] = useState<{ role: 'user' | 'assistant'; content: string }[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(e: FormEvent) {
    e.preventDefault();
    if (!message.trim()) return;
    const m = message.trim();
    setMessage('');
    setBusy(true);
    setError(null);
    try {
      const r = await post<{ reply: string }>('/insights/coach', { message: m, history });
      setHistory((h) => [...h, { role: 'user', content: m }, { role: 'assistant', content: r.reply }]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'The coach is unavailable.');
      setMessage(m);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel>
      <PanelHeader title="Ask the coach" subtitle="Answers are grounded only in your computed statistics and the insights above. Journal entries are never shared." />
      <div className="space-y-3 px-5 pb-5 pt-4">
        {history.map((m, i) => (
          <div key={i} className={m.role === 'user' ? 'ml-auto max-w-[80%] rounded-[14px] bg-accent-soft px-3.5 py-2.5 text-[14px]' : 'max-w-[85%] whitespace-pre-wrap rounded-[14px] bg-raised px-3.5 py-2.5 text-[14px] leading-6'}>
            {m.content}
          </div>
        ))}
        {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
        <form onSubmit={send} className="flex gap-2">
          <Input value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Which habit should I focus on this week?" aria-label="Message to the coach" maxLength={1000} />
          <Button type="submit" loading={busy} icon={<Send size={15} />} aria-label="Send">Send</Button>
        </form>
      </div>
    </Panel>
  );
}

export default function Insights() {
  const { data, error, loading, reload } = useQuery<{ enabled: boolean; insights: Insight[]; window: { from: string; to: string; days: number } | null; coachAvailable: boolean; coachConfigured: boolean }>('/insights');
  return (
    <div className="space-y-6">
      <PageHeader title="Momentum Insights" description="Patterns found in the last eight weeks of your records. Each one shows the numbers behind it, and nothing is said without enough data." />
      {error ? (
        <ErrorState message={error.message} onRetry={reload} />
      ) : loading || !data ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div>
      ) : !data.enabled ? (
        <Panel>
          <EmptyState illustration={<ChartArt />} title="Insights are turned off" body="You can switch them back on in Settings under Privacy." action={<Link to="/settings"><Button variant="secondary">Open settings</Button></Link>} />
        </Panel>
      ) : data.insights.length === 0 ? (
        <Panel>
          <EmptyState illustration={<ChartArt />} title="Not enough data yet" body="Insights need a couple of weeks of scheduled days before they can say anything reliable. Keep logging and check back." />
        </Panel>
      ) : (
        <>
          {data.window && <p className="text-[13px] text-ink-3">Analysed {fmtDate(data.window.from)} – {fmtDate(data.window.to)}</p>}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {data.insights.map((i) => {
              const t = TONE[i.tone];
              return (
                <Panel as="article" key={i.id} className="flex flex-col p-5">
                  <div className="mb-3 flex items-center justify-between">
                    <Badge tone={t.badge}><t.icon size={12} /> {t.label}</Badge>
                    {i.habitId && <Link to={`/habits/${i.habitId}`} className="text-[12.5px] text-ink-3 hover:text-ink">View habit</Link>}
                  </div>
                  <h2 className="font-display text-[18px] font-semibold leading-snug">{i.title}</h2>
                  <p className="mt-1.5 text-[14.5px] leading-6 text-ink-2">{i.message}</p>
                  <p className="mt-auto border-t border-line pt-3 text-[12.5px] leading-5 text-ink-3">
                    <span className="font-medium text-ink-2">Why: </span>
                    {i.evidence}
                  </p>
                </Panel>
              );
            })}
          </div>
        </>
      )}
      {data?.coachAvailable ? (
        <Coach />
      ) : (
        data?.enabled && (
          <Panel className="flex items-start gap-3 p-5 text-[14px] text-ink-2">
            {data.coachConfigured ? <MessageCircle size={18} className="mt-0.5 shrink-0" /> : <Sparkles size={18} className="mt-0.5 shrink-0" />}
            <p>
              {data.coachConfigured
                ? <>A conversational coach powered by Azure OpenAI is available. <Link to="/settings" className="font-medium text-accent hover:underline">Turn it on in Settings</Link> if you’d like to use it.</>
                : 'The optional AI coach isn’t configured on this server. Everything above is produced by Momentum’s own rules and works without it.'}
            </p>
          </Panel>
        )
      )}
    </div>
  );
}
