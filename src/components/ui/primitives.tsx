import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ComponentProps, type HTMLAttributes, type ReactNode } from 'react';
import { InfoNote } from './InfoNote';
import { createPortal } from 'react-dom';
import { Inbox, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

export const cx = (...values: (string | false | undefined)[]) => values.filter(Boolean).join(' ');
export type Tone = 'neutral' | 'accent' | 'profit' | 'loss' | 'warning' | 'info' | 'pink' | 'purple';
export const toneColor = (tone: Tone = 'neutral') => `var(--color-${tone === 'neutral' ? 'secondary' : tone})`;

export function Card({ title, subtitle, actions, variant = 'default', className, children, bodyClassName, ...props }: Omit<HTMLAttributes<HTMLDivElement>, 'title'> & { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; variant?: 'default' | 'hud'; bodyClassName?: string }) {
  const headed = Boolean(title || subtitle || actions);
  return <div {...props} className={cx('prism-card', variant === 'hud' && 'prism-card-hud', className)}>{headed && <div className="prism-card-header"><div className="min-w-0">{title && <h2 className="prism-card-title">{title}</h2>}{subtitle && <InfoNote className="mt-1">{subtitle}</InfoNote>}</div>{actions && <div className="shrink-0">{actions}</div>}</div>}{headed ? <div className={cx('p-5', bodyClassName)}>{children}</div> : children}</div>;
}
export function Button({ className, variant = 'secondary', type = 'button', ...props }: ComponentProps<'button'> & { variant?: 'primary' | 'secondary' | 'danger' | 'ghost' }) { return <button {...props} type={type} className={cx('prism-button', `prism-button-${variant}`, className)} />; }
export function Input({ className, ...props }: ComponentProps<'input'>) { return <input {...props} className={cx('prism-input', className)} />; }
export function Select({ className, ...props }: ComponentProps<'select'>) { return <select {...props} className={cx('prism-input prism-select', className)} />; }
export function Textarea({ className, ...props }: ComponentProps<'textarea'>) { return <textarea {...props} className={cx('prism-input', className)} />; }
export function Checkbox({ className, ...props }: ComponentProps<'input'>) { return <input {...props} type="checkbox" className={cx('prism-checkbox', className)} />; }
export function Switch({ checked, onChange, label, disabled, ...props }: Omit<ComponentProps<'button'>, 'onChange'> & { checked: boolean; onChange(checked: boolean): void; label?: ReactNode }) {
  return <button {...props} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={cx('inline-flex items-center gap-3 text-xs disabled:opacity-50', props.className)}><span className={cx('flex h-5 w-9 items-center rounded-full border border-line p-0.5', checked ? 'bg-accent' : 'bg-elevated')}><span className={cx('size-3.5 rounded-full transition-transform', checked ? 'translate-x-4 bg-accent-contrast' : 'bg-secondary')} /></span>{label}</button>;
}
export interface SegmentOption<T extends string> { value: T; label: ReactNode; disabled?: boolean }
export function SegmentedControl<T extends string>({ options, value, onChange, label, className, disabled, ...props }: Omit<HTMLAttributes<HTMLDivElement>, 'onChange'> & { options: readonly SegmentOption<T>[]; value: T; onChange(value: T): void; label?: string; disabled?: boolean }) {
  return <div {...props} role="group" aria-label={label ?? props['aria-label']} className={cx('prism-segmented', className)}>{options.map(item => <button key={item.value} type="button" className="prism-segment disabled:opacity-40" aria-pressed={value === item.value} disabled={disabled || item.disabled} onClick={() => onChange(item.value)}>{item.label}</button>)}</div>;
}
export function Tabs<T extends string>({ options, value, onChange, label, className }: { options: readonly SegmentOption<T>[]; value: T; onChange(value: T): void; label?: string; className?: string }) {
  return <div role="tablist" aria-label={label} className={cx('prism-segmented', className)}>{options.map(item => <button key={item.value} type="button" role="tab" className="prism-segment" aria-selected={value === item.value} tabIndex={value === item.value ? 0 : -1} disabled={item.disabled} onClick={() => onChange(item.value)} onKeyDown={event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const enabled = options.filter(option => !option.disabled); const index = enabled.findIndex(option => option.value === value); const next = event.key === 'Home' ? 0 : event.key === 'End' ? enabled.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + enabled.length) % enabled.length; onChange(enabled[next].value); const parent = event.currentTarget.parentElement; requestAnimationFrame(() => parent?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus()); }}>{item.label}</button>)}</div>;
}
export function StatusPill({ tone = 'neutral', children, className, style, ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) { return <span {...props} className={cx('prism-pill', className)} style={{ '--pill-color': toneColor(tone), ...style } as CSSProperties}>{children}</span>; }
export function LiveIndicator({ children, active = true, className }: { children?: ReactNode; active?: boolean; className?: string }) { return <span className={cx('inline-flex items-center gap-2 font-mono text-[10px] text-secondary', className)}><span aria-hidden="true" className={active ? 'prism-live-dot' : 'size-1.5 rounded-full bg-faint'} />{children}</span>; }
export function Skeleton({ className, ...props }: HTMLAttributes<HTMLDivElement>) { return <div {...props} aria-hidden="true" className={cx('prism-skeleton h-4 w-full', className)} />; }
export function EmptyState({ title, description, icon, action, className }: { title?: ReactNode; description?: ReactNode; icon?: ReactNode; action?: ReactNode; className?: string }) { const { t } = useTranslation(); return <div className={cx('flex min-h-36 flex-col items-center justify-center gap-3 px-5 py-8 text-center', className)}><span className="rounded-xl border border-line bg-canvas p-3 text-accent">{icon ?? <Inbox size={20} />}</span><p className="text-sm font-medium">{title ?? t('ui.empty')}</p>{description && <p className="max-w-xs text-xs leading-5 text-secondary">{description}</p>}{action}</div>; }
export function Tooltip({ label, children }: { label: string; children: ReactNode }) {
  const id = useId(); const [dismissed, setDismissed] = useState(false); const trigger = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !dismissed && (trigger.current?.matches(':hover') || trigger.current?.contains(document.activeElement))) { setDismissed(true); event.stopPropagation(); } };
    document.addEventListener('keydown', escape, true); return () => document.removeEventListener('keydown', escape, true);
  }, [dismissed]);
  return <span ref={trigger} className="prism-tooltip-trigger relative inline-flex" tabIndex={0} aria-describedby={dismissed ? undefined : id} onMouseEnter={() => setDismissed(false)} onFocus={() => setDismissed(false)}>{children}<span id={id} role="tooltip" hidden={dismissed} className="prism-tooltip">{label}</span></span>;
}
export function Toast({ children, tone = 'neutral', onClose }: { children: ReactNode; tone?: Tone; onClose?(): void }) { const { t } = useTranslation(); return <div role={tone === 'loss' ? 'alert' : 'status'} className="prism-enter flex items-center gap-4 rounded-xl border border-line bg-panel px-4 py-3 text-sm shadow-xl" style={{ borderLeft: `3px solid ${toneColor(tone)}` }}>{children}{onClose && <Button variant="ghost" onClick={onClose} aria-label={t('ui.close')} className="!p-1"><X size={15} /></Button>}</div>; }

export interface DialogProps { title: ReactNode; children: ReactNode; onClose(): void; open?: boolean; busy?: boolean; testId?: string; actions?: ReactNode; className?: string }
let openDialogs = 0;
let originalBodyOverflow = '';
function lockBody() {
  if (openDialogs++ === 0) { originalBodyOverflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; }
  return () => { if (--openDialogs === 0) document.body.style.overflow = originalBodyOverflow; };
}
function DialogSurface({ title, children, onClose, open = true, busy = false, testId, actions, className, drawer = false }: DialogProps & { drawer?: boolean }) {
  const { t } = useTranslation(); const titleId = useId(); const ref = useRef<HTMLDivElement>(null); const close = useRef(onClose); const blocked = useRef(busy); close.current = onClose; blocked.current = busy;
  const anchor = useRef<HTMLSpanElement>(null);
  const [localTheme, setLocalTheme] = useState<string | undefined>(undefined);
  useLayoutEffect(() => {
    const scope = anchor.current?.closest<HTMLElement>('[data-theme]');
    setLocalTheme(scope && scope !== document.documentElement ? scope.dataset.theme : undefined);
  }, [open]);
  useEffect(() => {
    if (!open) return; const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null; const dialog = ref.current!;
    const focusable = () => Array.from(dialog.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex]')).filter(node => node.tabIndex >= 0 && !node.hidden && node.getClientRects().length > 0 && node.closest('[role="dialog"]') === dialog);
    (dialog.querySelector<HTMLElement>('input:not(:disabled), select:not(:disabled), textarea:not(:disabled)') ?? focusable()[0] ?? dialog).focus();
    const key = (event: KeyboardEvent) => {
      if (document.activeElement?.closest('[role="dialog"]') !== dialog) return;
      // Let the native picker consume Escape before closing its parent dialog.
      if (event.key === 'Escape' && dialog.querySelector('select:open')) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); if (!blocked.current) close.current(); }
      if (event.key !== 'Tab') return; const elements = focusable(); const first = elements[0]; const last = elements.at(-1);
      if (!first || !last) { event.preventDefault(); dialog.focus(); } else if (!dialog.contains(document.activeElement) || document.activeElement === dialog) { event.preventDefault(); (event.shiftKey ? last : first).focus(); } else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); } else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', key); const unlock = lockBody();
    return () => { document.removeEventListener('keydown', key); unlock(); if (previous?.isConnected) previous.focus(); };
  }, [open]);
  useEffect(() => { if (open && ref.current && !ref.current.contains(document.activeElement)) ref.current.focus(); }, [open, testId]);
  if (!open) return null;
  return <><span ref={anchor} hidden />{createPortal(<div data-theme={localTheme} className={cx('fixed inset-0 z-40 flex bg-overlay text-foreground backdrop-blur-sm', drawer ? 'justify-end' : 'items-center justify-center p-5')}><div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} aria-busy={busy} tabIndex={-1} data-testid={testId} className={cx('prism-enter w-full overflow-y-auto border border-line bg-panel shadow-2xl outline-none', drawer ? 'h-full max-w-3xl p-6' : 'max-h-[90vh] max-w-lg rounded-[14px] p-6', className)}><div className="mb-6 flex items-start justify-between gap-4"><h2 id={titleId} className="text-lg font-semibold">{title}</h2><Button variant="ghost" onClick={onClose} disabled={busy} aria-label={t('ui.close')} className="!p-1.5"><X size={18} /></Button></div>{children}{actions && <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line pt-4">{actions}</div>}</div></div>, document.body)}</>;
}
export function Modal(props: DialogProps) { return <DialogSurface {...props} />; }
export function Drawer(props: DialogProps) { return <DialogSurface {...props} drawer />; }
