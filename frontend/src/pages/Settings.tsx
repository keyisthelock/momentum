import { Download, FileSpreadsheet } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Field, Input, Modal, PageHeader, Panel, PanelHeader, Segmented, Switch } from '../components/ui';
import { ApiError, post } from '../lib/api';
import { downloadUrl } from '../lib/format';
import { useQuery } from '../lib/query';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import type { Preferences } from '../lib/types';

export default function Settings() {
  const { preferences: p, updatePreferences, theme, setTheme, user, signOut } = useSession();
  const { data: providers } = useQuery<{ microsoft: boolean }>('/auth/providers');
  const { data: insight } = useQuery<{ coachConfigured?: boolean }>('/insights');
  const [params] = useSearchParams();
  const toast = useToast();
  const navigate = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  if (!p || !user) return null;

  const set = async (patch: Partial<Preferences>) => {
    try {
      await updatePreferences(patch);
    } catch (e) {
      toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not save the setting.' });
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" />
      {params.get('linked') === 'microsoft' && <p role="status" className="rounded-[12px] border border-accent/30 bg-accent-soft px-4 py-3 text-[14px]">Your Microsoft account is now linked.</p>}

      <Panel>
        <PanelHeader title="Appearance" />
        <div className="divide-y divide-line px-5 pb-2">
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="text-[14px] font-medium">Theme</span>
            <Segmented label="Theme" value={theme} onChange={setTheme} options={[{ value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="text-[14px] font-medium">Week starts on</span>
            <Segmented label="Week starts on" value={p.weekStartsOn} onChange={(v) => set({ weekStartsOn: v })} options={[{ value: 1, label: 'Monday' }, { value: 0, label: 'Sunday' }]} />
          </div>
          <Switch label="Reduce motion" description="Turns off animations and confetti, even if your device allows them." checked={p.reducedMotion} onChange={(v) => set({ reducedMotion: v })} />
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Motivation" subtitle="Momentum should feel encouraging, never stressful. Tune it to suit you." />
        <div className="divide-y divide-line px-5 pb-2">
          <Switch label="Celebrations" description="Show a short celebration for milestones, achievements and new levels." checked={p.celebrationsEnabled} onChange={(v) => set({ celebrationsEnabled: v })} />
          <Switch label="Show streaks" description="Hide streak counts if they make you feel pressured. Your history is kept either way." checked={p.showStreaks} onChange={(v) => set({ showStreaks: v })} />
          <Switch label="Reminder notifications" description="Nudge me at the reminder times I set — only if the habit isn’t done yet." checked={p.reminderNotifications} onChange={(v) => set({ reminderNotifications: v })} />
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Focus timer" />
        <div className="grid gap-4 px-5 pb-5 pt-4 sm:grid-cols-2">
          <Field label="Focus length (minutes)" id="s-focus"><Input id="s-focus" type="number" min={5} max={120} defaultValue={p.pomodoroFocusMinutes} onBlur={(e) => { const v = Math.max(5, Math.min(120, Number(e.target.value) || 25)); if (v !== p.pomodoroFocusMinutes) void set({ pomodoroFocusMinutes: v }); }} /></Field>
          <Field label="Break length (minutes)" id="s-break"><Input id="s-break" type="number" min={1} max={60} defaultValue={p.pomodoroBreakMinutes} onBlur={(e) => { const v = Math.max(1, Math.min(60, Number(e.target.value) || 5)); if (v !== p.pomodoroBreakMinutes) void set({ pomodoroBreakMinutes: v }); }} /></Field>
        </div>
      </Panel>

      <Panel>
        <PanelHeader title="Privacy" />
        <div className="divide-y divide-line px-5 pb-2">
          <Switch label="Momentum Insights" description="Analyse your completion patterns to suggest improvements. Runs on the server using only your own records." checked={p.insightsEnabled} onChange={(v) => set({ insightsEnabled: v })} />
          <Switch
            label="AI coach (Azure OpenAI)"
            description={insight?.coachConfigured ? 'Sends aggregate statistics (rates and streaks — never journal text) to Azure OpenAI when you chat with the coach.' : 'Not configured on this server.'}
            checked={p.aiCoachEnabled}
            disabled={!insight?.coachConfigured}
            onChange={(v) => set({ aiCoachEnabled: v })}
          />
          {p.aiCoachEnabled && <Switch label="Share average mood with the coach" description="Off by default." checked={p.aiCoachIncludeMood} onChange={(v) => set({ aiCoachIncludeMood: v })} />}
          <Switch label="Hide journal previews" description="Show only titles in your journal list until you open an entry." checked={p.hideJournalPreviews} onChange={(v) => set({ hideJournalPreviews: v })} />
        </div>
      </Panel>

      {providers?.microsoft && !user.isDemo && (
        <Panel>
          <PanelHeader title="Connected accounts" />
          <div className="flex items-center justify-between px-5 pb-5 pt-4 text-[14px]">
            <span>Microsoft {user.microsoftLinked ? '— linked' : ''}</span>
            {!user.microsoftLinked && <a className="font-medium text-accent hover:underline" href="/api/auth/microsoft/start?mode=link">Link Microsoft account</a>}
          </div>
        </Panel>
      )}

      <Panel>
        <PanelHeader title="Your data" subtitle="You own your data. Take it with you, or delete it." />
        <div className="flex flex-wrap gap-3 px-5 pb-5 pt-4">
          <Button variant="secondary" icon={<Download size={16} />} onClick={() => downloadUrl('/api/users/me/export')}>Export everything (JSON)</Button>
          <Button variant="secondary" icon={<FileSpreadsheet size={16} />} onClick={() => downloadUrl('/api/analytics/export.csv')}>Habit history (CSV)</Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-5 py-4">
          <div>
            <p className="text-[14px] font-medium">Delete account</p>
            <p className="text-[13px] text-ink-3">Permanently removes your account, habits, journal and all history.</p>
          </div>
          <Button variant="danger" disabled={user.isDemo} onClick={() => setDeleting(true)}>{user.isDemo ? 'Not available for the demo' : 'Delete account'}</Button>
        </div>
      </Panel>

      <Modal
        open={deleting}
        onClose={() => setDeleting(false)}
        title="Delete your account?"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDeleting(false)}>Cancel</Button>
            <Button
              variant="danger"
              loading={busy}
              disabled={!confirm}
              onClick={async () => {
                setBusy(true);
                try {
                  await post('/users/me/delete', user.hasPassword ? { password: confirm } : { email: confirm });
                  await signOut();
                  navigate('/', { replace: true });
                } catch (e) {
                  toast({ kind: 'error', message: e instanceof ApiError ? e.message : 'Could not delete the account.' });
                } finally {
                  setBusy(false);
                }
              }}
            >
              Delete everything
            </Button>
          </>
        }
      >
        <p className="mb-4 text-[14px] leading-6 text-ink-2">This can’t be undone. Consider exporting your data first.</p>
        <Field label={user.hasPassword ? 'Enter your password to confirm' : `Type ${user.email} to confirm`} id="del-confirm">
          <Input id="del-confirm" type={user.hasPassword ? 'password' : 'text'} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete={user.hasPassword ? 'current-password' : 'off'} />
        </Field>
      </Modal>
    </div>
  );
}
