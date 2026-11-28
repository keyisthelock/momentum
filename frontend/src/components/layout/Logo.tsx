/** The Momentum mark: an arc that has travelled most of the way around — progress, not perfection. */
export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
        <circle cx="14" cy="14" r="10" fill="none" stroke="var(--m-line-strong)" strokeWidth="3.5" />
        <path d="M14 4a10 10 0 1 1-9.4 13.4" fill="none" stroke="var(--m-accent)" strokeWidth="3.5" strokeLinecap="round" />
        <circle cx="4.6" cy="17.4" r="2.4" fill="var(--m-violet)" />
      </svg>
      {!compact && <span className="font-display text-[19px] font-semibold tracking-[-0.03em] text-ink">momentum</span>}
    </span>
  );
}
