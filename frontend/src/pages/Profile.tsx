import { Camera, Trash2 } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useState } from 'react';
import { Button, Field, Input, PageHeader, Panel, PanelHeader, Select } from '../components/ui';
import { ApiError, del, patch, post, put } from '../lib/api';
import { fmtDate } from '../lib/format';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import type { Preferences, User } from '../lib/types';

function zones(): string[] {
  try {
    return (Intl as unknown as { supportedValuesOf(k: string): string[] }).supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Asia/Kolkata', 'Europe/London', 'America/New_York', 'America/Los_Angeles'];
  }
}

export default function Profile() {
  const { user, setUser, refresh } = useSession();
  const toast = useToast();
  const [name, setName] = useState(user?.displayName ?? '');
  const [tz, setTz] = useState(user?.timeZone ?? 'UTC');
  const [saving, setSaving] = useState(false);
  const [avatarV, setAvatarV] = useState(0);
  const [pw, setPw] = useState({ current: '', next: '' });
  const [pwSaving, setPwSaving] = useState(false);
  const allZones = useMemo(zones, []);
  const browserTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  useEffect(() => {
    setName(user?.displayName ?? '');
    setTz(user?.timeZone ?? 'UTC');
  }, [user]);
  if (!user) return null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const r = await patch<{ user: User; preferences: Preferences }>('/users/me', { displayName: name.trim(), timeZone: tz });
      setUser(r.user);
      toast({ kind: 'success', message: 'Profile saved' });
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not save.' });
    } finally {
      setSaving(false);
    }
  }

  async function upload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) return toast({ kind: 'error', message: 'Choose a PNG, JPEG or WebP image.' });
    if (file.size > 1024 * 1024) return toast({ kind: 'error', message: 'Images must be 1 MB or smaller.' });
    const dataUrl = await new Promise<string>((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result));
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    try {
      const r = await put<{ user: User }>('/users/me/avatar', { dataUrl });
      setUser(r.user);
      setAvatarV((v) => v + 1);
      toast({ kind: 'success', message: 'Profile picture updated' });
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Upload failed.' });
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    if (pw.next.length < 10) return toast({ kind: 'error', message: 'Use at least 10 characters for your new password.' });
    setPwSaving(true);
    try {
      await post('/auth/password', { currentPassword: pw.current || undefined, newPassword: pw.next });
      setPw({ current: '', next: '' });
      toast({ kind: 'success', message: 'Password changed. Other devices have been signed out.' });
    } catch (err) {
      toast({ kind: 'error', message: err instanceof ApiError ? err.message : 'Could not change the password.' });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Profile" description={`Member since ${fmtDate(user.createdAt.slice(0, 10), { month: 'long', year: 'numeric' })}`} />
      <Panel>
        <PanelHeader title="Your details" />
        <form onSubmit={save} className="grid gap-6 px-5 pb-5 pt-4 md:grid-cols-[auto_1fr]">
          <div className="flex flex-col items-center gap-3">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full bg-raised font-display text-[34px] font-semibold text-ink-2">
              {user.hasAvatar ? <img src={`/api/users/me/avatar?v=${avatarV}`} alt="Your profile picture" className="h-full w-full object-cover" /> : user.displayName.slice(0, 1).toUpperCase()}
            </div>
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[10px] border border-line px-3 text-[13px] font-medium hover:border-line-strong focus-within:outline focus-within:outline-2 focus-within:outline-accent">
              <Camera size={14} /> {user.hasAvatar ? 'Change' : 'Upload'}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={upload} />
            </label>
            {user.hasAvatar && (
              <button type="button" className="inline-flex items-center gap-1 text-[12px] text-ink-3 hover:text-danger" onClick={async () => { await del('/users/me/avatar'); await refresh(); }}>
                <Trash2 size={12} /> Remove
              </button>
            )}
          </div>
          <div className="space-y-4">
            <Field label="Display name" id="p-name"><Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} /></Field>
            <Field label="Email" id="p-email" hint={user.microsoftLinked ? 'Linked to your Microsoft account' : undefined}><Input id="p-email" value={user.email} disabled /></Field>
            <Field label="Time zone" id="p-tz" hint={tz !== browserTz ? `Your device is set to ${browserTz}.` : 'Days, streaks and reminders follow this time zone.'}>
              <Select id="p-tz" value={tz} onChange={(e) => setTz(e.target.value)}>
                {allZones.map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
              </Select>
            </Field>
            <div className="flex justify-end"><Button type="submit" loading={saving}>Save profile</Button></div>
          </div>
        </form>
      </Panel>

      {!user.isDemo && (
        <Panel>
          <PanelHeader title={user.hasPassword ? 'Change password' : 'Set a password'} subtitle={user.hasPassword ? 'Changing it signs you out everywhere else.' : 'Add a password so you can also sign in with your email.'} />
          <form onSubmit={changePassword} className="grid gap-4 px-5 pb-5 pt-4 sm:grid-cols-2">
            {user.hasPassword && <Field label="Current password" id="pw-cur"><Input id="pw-cur" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
            <Field label="New password" id="pw-new" hint="At least 10 characters"><Input id="pw-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <div className="sm:col-span-2 flex justify-end"><Button type="submit" variant="secondary" loading={pwSaving}>Update password</Button></div>
          </form>
        </Panel>
      )}
    </div>
  );
}
