import { Link } from 'react-router-dom';
import { Logo } from '../components/layout/Logo';
import { Button } from '../components/ui';
import { SummitArt } from '../components/ui/illustrations';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <Logo />
      <SummitArt />
      <h1 className="font-display text-[28px] font-semibold">This page doesn’t exist</h1>
      <p className="max-w-sm text-[15px] text-ink-2">The link may be old or mistyped. Your habits are safe.</p>
      <Link to="/dashboard"><Button>Back to today</Button></Link>
    </div>
  );
}
