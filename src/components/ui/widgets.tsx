import { useEffect, useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { Card, EmptyState, StatusPill, cx } from './primitives';

export const chartColors = ['var(--color-accent)', 'var(--color-purple)', 'var(--color-blue)', 'var(--color-pink)', 'var(--color-warning)', 'var(--color-lime)'] as const;
export function useCountUp(value: number, enabled = true): number {
  const [display, setDisplay] = useState(value);
  useEffect(() => {
    if (!enabled || !Number.isFinite(value) || matchMedia('(prefers-reduced-motion: reduce)').matches) { setDisplay(value); return; }
    let frame = 0; const started = performance.now();
    const tick = (now: number) => { const progress = Math.min(1, (now - started) / 450); setDisplay(value * (1 - (1 - progress) ** 3)); if (progress < 1) frame = requestAnimationFrame(tick); };
    frame = requestAnimationFrame(tick); return () => cancelAnimationFrame(frame);
  }, [value, enabled]);
  return display;
}
export function AnimatedNumber({ value, format }: { value: number; format?(value: number): ReactNode }) { const count = useCountUp(value); return <>{format ? format(count) : Math.round(count).toLocaleString()}</>; }
/** Preserve time positions and every bucket's extrema without unbounded SVG paths. */
export function sampleSparkline(data: readonly number[]): { index: number; value: number }[] {
  const valid: { index: number; value: number }[] = [];
  data.forEach((value, index) => { if (Number.isFinite(value)) valid.push({ index, value }); });
  if (valid.length <= 120) return valid;
  const output = [valid[0]];
  const bucketSize = Math.ceil((valid.length - 2) / 59);
  for (let start = 1; start < valid.length - 1; start += bucketSize) {
    let min = start, max = start;
    for (let i = start + 1; i < Math.min(start + bucketSize, valid.length - 1); i++) { if (valid[i].value < valid[min].value) min = i; if (valid[i].value > valid[max].value) max = i; }
    output.push(valid[Math.min(min, max)]);
    if (min !== max) output.push(valid[Math.max(min, max)]);
  }
  output.push(valid[valid.length - 1]);
  return output;
}
export function Sparkline({ data, color = 'var(--color-accent)', height = 44, label, className }: { data: readonly number[]; color?: string; height?: number; label?: string; className?: string }) {
  const id = useId().replace(/:/g, ''); const values = sampleSparkline(data);
  if (!values.length) return <div aria-hidden="true" className={cx('border-b border-dashed border-line', className)} style={{ height }} />;
  const min = Math.min(...values.map(item => item.value)); const max = Math.max(...values.map(item => item.value)); const spread = max - min || 1;
  const first = values[0].index, last = values[values.length - 1].index;
  const points = values.map(({ value, index }) => [4 + ((index - first) / Math.max(1, last - first)) * 192, max === min ? height / 2 : 4 + (1 - (value - min) / spread) * (height - 8)]);
  const path = points.map(([x,y], i) => `${i ? 'L' : 'M'}${x},${y}`).join(' '); const end = points.at(-1)!;
  return <svg role={label ? 'img' : undefined} aria-label={label} aria-hidden={!label || undefined} viewBox={`0 0 200 ${height}`} preserveAspectRatio="none" className={cx('w-full overflow-visible', className)} style={{ height }}><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity={.2} /><stop offset="100%" stopColor={color} stopOpacity={0} /></linearGradient></defs><path d={`${path} L${end[0]},${height} L${points[0][0]},${height} Z`} fill={`url(#${id})`} /><path d={path} fill="none" stroke={color} strokeWidth={1.6} vectorEffect="non-scaling-stroke" /><circle cx={end[0]} cy={end[1]} r={2.6} fill={color} /></svg>;
}
export function KpiTile({ label, value, subtitle, delta, deltaLabel, sparkline, color, className, numericValue, format }: { label: ReactNode; value: ReactNode; subtitle?: ReactNode; delta?: number | null; deltaLabel?: ReactNode; sparkline?: readonly number[]; color?: string; className?: string; numericValue?: number; format?(value: number): ReactNode }) {
  return <Card variant="hud" className={cx('overflow-hidden p-5', className)}><p className="prism-caption uppercase tracking-wider">{label}</p><div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 truncate text-[32px] font-semibold leading-tight tracking-tight" title={typeof value === 'string' ? value : undefined}>{numericValue === undefined ? value : <AnimatedNumber value={numericValue} format={format} />}</p>{delta !== undefined && delta !== null && <StatusPill tone={delta >= 0 ? 'profit' : 'loss'}>{delta >= 0 ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}{deltaLabel ?? `${delta > 0 ? '+' : ''}${delta.toFixed(1)}%`}</StatusPill>}</div>{subtitle && <p className="prism-caption mt-2">{subtitle}</p>}{sparkline && <Sparkline data={sparkline} color={color} className="mt-4" />}</Card>;
}
export interface DonutItem { name: string; value: number; color?: string; valueLabel?: string }
export function DonutChart({ data, centerValue, centerLabel, emptyLabel, className }: { data: readonly DonutItem[]; centerValue?: ReactNode; centerLabel?: ReactNode; emptyLabel?: string; className?: string }) {
  const { i18n } = useTranslation(); const values = data.filter(item => Number.isFinite(item.value) && item.value >= 0); const total = values.reduce((sum, item) => sum + item.value, 0);
  if (total <= 0) return <EmptyState title={emptyLabel} />;
  const radius = 49; const perimeter = 2 * Math.PI * radius; let offset = 0;
  return <div className={cx('flex flex-wrap items-center justify-center gap-6', className)}><div className="relative h-36 w-36 shrink-0"><svg viewBox="0 0 128 128" role="img" aria-label={values.map(item => `${item.name}: ${item.valueLabel ?? item.value}`).join(', ')} className="size-full -rotate-90"><circle cx="64" cy="64" r={radius} stroke="var(--color-line)" fill="none" strokeWidth="13" />{values.map((item, i) => { const segment = item.value / total * perimeter; const start = offset; offset += segment; return <circle key={`${item.name}-${i}`} cx="64" cy="64" r={radius} fill="none" stroke={item.color ?? chartColors[i % chartColors.length]} strokeWidth="13" strokeDasharray={`${Math.max(0, segment - (values.length > 1 ? 2 : 0))} ${perimeter}`} strokeDashoffset={-start} />; })}</svg><div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center"><span className="max-w-full truncate text-2xl font-semibold">{centerValue ?? total}</span>{centerLabel && <span className="prism-caption mt-1 line-clamp-2">{centerLabel}</span>}</div></div><ul className="min-w-36 flex-1 space-y-3">{values.map((item, i) => <li key={`${item.name}-${i}`} className="flex items-center justify-between gap-4 text-xs"><span className="flex min-w-0 items-center gap-2"><span className="size-2 shrink-0 rounded-full" style={{ background: item.color ?? chartColors[i % chartColors.length] }} /><span className="truncate text-secondary" title={item.name}>{item.name}</span></span><span className="shrink-0 font-mono text-[11px]" title={item.valueLabel}>{item.valueLabel && <span className="mr-2 text-secondary">{item.valueLabel}</span>}{new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(item.value / total * 100)}%</span></li>)}</ul></div>;
}
export function Gauge({ value, label, valueLabel, className }: { value: number | null; label?: ReactNode; valueLabel?: ReactNode; className?: string }) {
  const { i18n } = useTranslation(); const clamped = Math.max(0, Math.min(100, value ?? 0)); const theta = Math.PI - clamped / 100 * Math.PI; const x = 100 + Math.cos(theta) * 59; const y = 89 - Math.sin(theta) * 59;
  return <div className={cx('relative mx-auto max-w-64 text-center', className)} role="img" aria-label={`${typeof label === 'string' ? label : ''} ${value === null ? '—' : `${clamped}%`}`}><svg viewBox="0 0 200 120" className="w-full"><path d="M 20 89 A 80 80 0 0 1 180 89" pathLength={100} fill="none" stroke="var(--color-line)" strokeWidth={10} strokeLinecap="round" /><path d="M 20 89 A 80 80 0 0 1 180 89" pathLength={100} fill="none" stroke="var(--color-accent)" strokeWidth={10} strokeLinecap="round" strokeDasharray={`${clamped} 100`} />{Array.from({ length: 11 }, (_, i) => { const a = Math.PI - i / 10 * Math.PI; return <line key={i} x1={100 + Math.cos(a) * 66} y1={89 - Math.sin(a) * 66} x2={100 + Math.cos(a) * 71} y2={89 - Math.sin(a) * 71} stroke="var(--color-secondary)" strokeWidth={1} />; })}{value !== null && <><line x1={100} y1={89} x2={x} y2={y} stroke="var(--color-foreground)" strokeWidth={2} /><circle cx={100} cy={89} r={4} fill="var(--color-accent)" /></>}<text x="14" y="108" fill="var(--color-secondary)" fontSize={9}>0</text><text x="171" y="108" fill="var(--color-secondary)" fontSize={9}>100</text></svg><div className="-mt-5"><p className="text-3xl font-semibold">{valueLabel ?? (value === null ? '—' : `${new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(clamped)}%`)}</p><p className="prism-caption mt-1">{label}</p></div></div>;
}
export function ProgressBarRow({ label, value, max = 100, displayValue, target, color = 'var(--color-accent)', className }: { label: ReactNode; value: number; max?: number; displayValue?: ReactNode; target?: number; color?: string; className?: string }) {
  const width = max > 0 ? Math.min(100, Math.max(0, value / max * 100)) : 0;
  return <div className={cx('space-y-2', className)}><div className="flex items-start justify-between gap-4 text-xs"><span className="min-w-0 text-secondary">{label}</span><span className="shrink-0 font-mono text-[11px]">{displayValue ?? value}</span></div><div role="progressbar" aria-label={typeof label === 'string' ? label : undefined} aria-valuenow={Math.max(0, Math.min(value, max))} aria-valuemin={0} aria-valuemax={Math.max(0, max)} className="relative h-1.5 rounded-full bg-elevated"><div className="h-full rounded-full" style={{ width: `${width}%`, background: color }} />{target !== undefined && max > 0 && <span aria-hidden="true" className="absolute -top-1 h-3.5 w-px bg-secondary" style={{ left: `${Math.max(0, Math.min(100, target / max * 100))}%` }} />}</div></div>;
}
