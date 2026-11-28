/**
 * Shared chart styling. Recharts draws SVG presentation attributes, which can't read CSS
 * variables, so we resolve the theme's tokens to concrete colours here.
 */
import { useSession } from '../../lib/session';

// Mirrors the tokens in styles.css (kept in sync by hand; values only used by charts).
const TOKENS = {
  light: { accent: '#047857', violet: '#6d4fd8', ink: '#15181b', ink2: '#4a5259', ink3: '#6f777e', line: '#e1e4df', lineStrong: '#c9cec7', surface: '#ffffff', raised: '#eef0ed' },
  dark: { accent: '#34d399', violet: '#a78bfa', ink: '#eceff1', ink2: '#b1b9c1', ink3: '#8b949d', line: '#2a2f35', lineStrong: '#3a4047', surface: '#1a1d21', raised: '#22262b' },
};

export function useChartColors() {
  const { resolvedTheme } = useSession();
  return TOKENS[resolvedTheme];
}

export const axisProps = { tickLine: false, axisLine: false, tickMargin: 8 } as const;

interface TooltipPayload {
  value: number;
  name: string;
  color?: string;
  payload: Record<string, unknown>;
}

export function ChartTooltip({ active, payload, label, format }: { active?: boolean; payload?: TooltipPayload[]; label?: string; format?: (p: TooltipPayload) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[10px] border border-line bg-surface px-3 py-2 text-[12px] shadow-lg shadow-black/10">
      {label && <p className="mb-1 font-medium text-ink">{label}</p>}
      {payload.map((p, i) => (
        <p key={i} className="flex items-center gap-2 text-ink-2">
          {payload.length > 1 && <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} />}
          {format ? format(p) : `${p.name}: ${p.value}`}
        </p>
      ))}
    </div>
  );
}
