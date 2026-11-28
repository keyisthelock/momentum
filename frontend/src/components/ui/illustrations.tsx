/**
 * Custom empty-state illustrations. Drawn as simple line art on the theme tokens so they
 * sit naturally in both light and dark mode. Decorative: hidden from assistive tech.
 */
const base = { width: 168, height: 120, viewBox: '0 0 168 120', fill: 'none', 'aria-hidden': true } as const;
const S = { stroke: 'var(--m-line-strong)', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
const A = { ...S, stroke: 'var(--m-accent)' };

export function SeedlingArt() {
  return (
    <svg {...base}>
      <path d="M24 98h120" {...S} />
      <path d="M58 98c2-10 10-14 26-14s24 4 26 14" {...S} />
      <path d="M84 84V52" {...A} />
      <path d="M84 62c-14 0-22-8-22-22 14 0 22 8 22 22Z" fill="var(--m-accent-soft)" {...A} />
      <path d="M84 54c0-14 8-22 24-22 0 14-8 22-24 22Z" fill="var(--m-accent-soft)" {...A} />
      <circle cx="132" cy="30" r="8" {...S} />
      <path d="M132 14v4M132 42v4M116 30h4M144 30h4" {...S} />
    </svg>
  );
}

export function QuietBellArt() {
  return (
    <svg {...base}>
      <path d="M64 80V58a20 20 0 0 1 40 0v22l6 8H58l6-8Z" fill="var(--m-raised)" {...S} />
      <path d="M78 96a6 6 0 0 0 12 0" {...S} />
      <path d="M118 40c4 0 8-3 8-8M126 52c6 0 10-4 10-10" {...A} />
      <path d="M34 92h20M114 92h20" {...S} />
    </svg>
  );
}

export function NotebookArt() {
  return (
    <svg {...base}>
      <rect x="50" y="18" width="68" height="86" rx="8" fill="var(--m-raised)" {...S} />
      <path d="M62 18v86" {...S} />
      <path d="M74 40h32M74 52h32M74 64h20" {...S} />
      <path d="M118 78l16-30 8 4-16 30-10 4 2-8Z" fill="var(--m-accent-soft)" {...A} />
    </svg>
  );
}

export function SummitArt() {
  return (
    <svg {...base}>
      <path d="M20 100 62 44l18 22 18-30 50 64H20Z" fill="var(--m-raised)" {...S} />
      <path d="M98 36V14l16 6-16 6" fill="var(--m-accent-soft)" {...A} />
      <path d="M40 100c10-12 22-10 30-22s20-10 28-22" strokeDasharray="4 6" {...A} />
    </svg>
  );
}

export function ChartArt() {
  return (
    <svg {...base}>
      <path d="M28 98h112M28 98V22" {...S} />
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <rect key={i} x={40 + i * 16} y={86 - [16, 28, 22, 40, 34, 52][i]!} width="9" height={[16, 28, 22, 40, 34, 52][i]} rx="3" fill={i === 5 ? 'var(--m-accent)' : 'var(--m-line-strong)'} opacity={i === 5 ? 1 : 0.6} />
      ))}
      <path d="M44 66 60 54l16 6 16-18 16 8 18-20" {...A} />
    </svg>
  );
}

export function HourglassArt() {
  return (
    <svg {...base}>
      <path d="M64 16h40M64 104h40" {...S} />
      <path d="M68 16c0 22 32 24 32 44s-32 22-32 44M100 16c0 22-32 24-32 44s32 22 32 44" {...S} />
      <path d="M74 98c4-8 16-8 20 0Z" fill="var(--m-accent-soft)" {...A} />
      <path d="M84 62v10" {...A} />
    </svg>
  );
}

export function TrophyArt() {
  return (
    <svg {...base}>
      <path d="M64 20h40v24a20 20 0 0 1-40 0V20Z" fill="var(--m-violet-soft)" stroke="var(--m-violet)" strokeWidth={2} strokeLinejoin="round" />
      <path d="M64 28H52a10 10 0 0 0 14 16M104 28h12a10 10 0 0 1-14 16" {...S} />
      <path d="M84 64v16M70 96h28l-4-16H74l-4 16Z" {...S} />
    </svg>
  );
}
