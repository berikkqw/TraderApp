import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { IpcContract, IpcChannel } from '../../../shared/ipc';
import type { PlanningError, PlanningResult, ValidationCode } from '../../../shared/tradePlans';
import type { Strategy } from '../../../shared/strategies';

export const inputClass = 'mt-2 w-full rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm text-foreground outline-none focus:border-accent disabled:opacity-50';
export const primaryClass = 'rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-contrast disabled:opacity-40';
export const secondaryClass = 'rounded-lg border border-line px-3 py-2 text-sm text-muted hover:bg-foreground/5 disabled:opacity-40';
export function Field({ id, label, children, hint }: { id: string; label: string; children: ReactNode; hint?: string }) {
  return <div><label htmlFor={id} className="font-mono text-[11px] text-secondary">{label}</label>{children}{hint && <p className="mt-1 text-xs leading-5 text-muted">{hint}</p>}</div>;
}
export function today() { const date = new Date(); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; }
export function decimal(value: string) { return Number(value.trim().replace(',', '.')); }
export type Failure = { error: PlanningError; issues?: ValidationCode[] };
export function ErrorNotice({ failure }: { failure: Failure | null }) {
  const { t } = useTranslation();
  return failure ? <div role="alert" className="my-4 rounded-lg border border-loss/20 bg-loss/5 p-3 text-sm text-loss"><p>{t(`dailyPlan.errors.${failure.error}`)}</p>{failure.issues?.length ? <ul className="mt-2 list-inside list-disc">{failure.issues.map(issue => <li key={issue}>{t(`dailyPlan.validation.${issue}`)}</li>)}</ul> : null}</div> : null;
}
type PlanningChannel = { [K in IpcChannel]: IpcContract[K]['response'] extends PlanningResult<unknown> ? K : never }[IpcChannel];
export function usePlanningAction() {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const pending = useRef(false);
  async function run<C extends PlanningChannel>(channel: C, request: IpcContract[C]['request']): Promise<IpcContract[C]['response'] | null> {
    if (pending.current) return null;
    pending.current = true; setBusy(true); setFailure(null);
    try {
      const result = await window.desktop.invoke(channel, request);
      if (!result.ok) setFailure(result);
      return result;
    } catch { setFailure({ error: 'PLANNING_FAILED' }); return null; }
    finally { pending.current = false; setBusy(false); }
  }
  return { busy, failure, setFailure, run };
}
export function useStrategy(id: string) {
  const [strategy, setStrategy] = useState<Strategy | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true; setStrategy(null); setFailed(false);
    if (id) void window.desktop.invoke('strategies:get', { id }).then(result => {
      if (!current) return;
      if (result.ok) setStrategy(result.value.strategy); else setFailed(true);
    }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [id]);
  return { strategy, failed };
}
