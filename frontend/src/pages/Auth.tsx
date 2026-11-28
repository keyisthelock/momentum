import { type FormEvent, useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Logo } from '../components/layout/Logo';
import { Button, Field, Input } from '../components/ui';
import { ApiError } from '../lib/api';
import { useQuery } from '../lib/query';
import { useSession } from '../lib/session';

const OAUTH_ERRORS: Record<string, string> = {
  entra_email_exists: 'An account with this email already exists. Sign in with your password, then link Microsoft in Settings.',
  oauth_state: 'The Microsoft sign-in expired. Please try again.',
  oauth_failed: 'Microsoft sign-in didn’t complete. Please try again.',
};

export default function Auth({ mode }: { mode: 'login' | 'register' }) {
  const { status, signIn, signUp, signInDemo } = useSession();
  const location = useLocation();
  const [params] = useSearchParams();
  const { data: providers } = useQuery<{ microsoft: boolean; demo: boolean }>('/auth/providers');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(OAUTH_ERRORS[params.get('error') ?? ''] ?? null);
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null);
  const [redirectTo, setRedirectTo] = useState('/dashboard');
  const from = (location.state as { from?: string } | null)?.from ?? '/dashboard';
  const isLogin = mode === 'login';

  useEffect(() => {
    setErrors({});
    setFormError(OAUTH_ERRORS[params.get('error') ?? ''] ?? null);
  }, [mode, params]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) errs.email = 'Enter a valid email address';
    if (isLogin ? !password : password.length < 10) errs.password = isLogin ? 'Enter your password' : 'Use at least 10 characters';
    if (!isLogin && !name.trim()) errs.displayName = 'Tell us what to call you';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setRedirectTo(isLogin ? from : '/habits?new=1');
    setBusy('form');
    setFormError(null);
    try {
      if (isLogin) await signIn(email, password);
      else await signUp({ email, password, displayName: name.trim() });
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors());
        setFormError(err.message);
      } else setFormError('Something went wrong. Please try again.');
    } finally {
      setBusy(null);
    }
  }

  async function demo() {
    setRedirectTo('/dashboard');
    setBusy('demo');
    setFormError(null);
    try {
      await signInDemo();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'The demo is unavailable right now.');
    } finally {
      setBusy(null);
    }
  }

  if (status === 'signed-in') return <Navigate to={redirectTo} replace />;

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="px-6 py-5">
        <Link to="/" aria-label="Momentum home">
          <Logo />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 pb-16">
        <div className="w-full max-w-[400px]">
          <h1 className="font-display text-[30px] font-semibold tracking-[-0.025em]">{isLogin ? 'Welcome back' : 'Create your account'}</h1>
          <p className="mt-1.5 text-[15px] text-ink-2">{isLogin ? 'Sign in to pick up where you left off.' : 'Your habits, journal and progress stay private to you.'}</p>

          {params.get('demo') === '1' && providers?.demo && (
            <div className="mt-6 rounded-[12px] border border-violet/30 bg-violet-soft p-4 text-[14px]">
              <p className="text-ink">The demo account is filled with about four months of sample data so you can see every feature.</p>
              <Button className="mt-3" variant="secondary" loading={busy === 'demo'} onClick={demo}>
                Open the demo
              </Button>
            </div>
          )}

          {formError && (
            <p role="alert" className="mt-6 rounded-[10px] border border-danger/30 bg-danger-soft px-3 py-2.5 text-[14px] text-ink">
              {formError}
            </p>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            {!isLogin && (
              <Field label="Name" id="name" error={errors.displayName}>
                <Input id="name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} aria-invalid={!!errors.displayName} maxLength={80} />
              </Field>
            )}
            <Field label="Email" id="email" error={errors.email}>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} />
            </Field>
            <Field label="Password" id="password" error={errors.password} hint={isLogin ? undefined : 'At least 10 characters. A short phrase works well.'}>
              <Input id="password" type="password" autoComplete={isLogin ? 'current-password' : 'new-password'} value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!errors.password} />
            </Field>
            <Button type="submit" className="w-full" size="lg" loading={busy === 'form'}>
              {isLogin ? 'Sign in' : 'Create account'}
            </Button>
          </form>

          {(providers?.microsoft || (providers?.demo && params.get('demo') !== '1')) && (
            <div className="mt-6 space-y-2.5">
              <div className="flex items-center gap-3 text-[12px] text-ink-3">
                <span className="h-px flex-1 bg-line" /> or <span className="h-px flex-1 bg-line" />
              </div>
              {providers?.microsoft && (
                <a href="/api/auth/microsoft/start" className="flex h-11 w-full items-center justify-center gap-2.5 rounded-[10px] border border-line bg-surface text-[14px] font-medium hover:border-line-strong">
                  <svg width="16" height="16" viewBox="0 0 21 21" aria-hidden="true"><path fill="#f25022" d="M0 0h10v10H0z" /><path fill="#7fba00" d="M11 0h10v10H11z" /><path fill="#00a4ef" d="M0 11h10v10H0z" /><path fill="#ffb900" d="M11 11h10v10H11z" /></svg>
                  Continue with Microsoft
                </a>
              )}
              {providers?.demo && params.get('demo') !== '1' && (
                <Button variant="secondary" className="w-full" size="lg" loading={busy === 'demo'} onClick={demo}>
                  Explore the demo
                </Button>
              )}
            </div>
          )}

          <p className="mt-8 text-[14px] text-ink-2">
            {isLogin ? 'New to Momentum? ' : 'Already have an account? '}
            <Link to={isLogin ? '/register' : '/login'} className="font-medium text-accent hover:underline">
              {isLogin ? 'Create an account' : 'Sign in'}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
