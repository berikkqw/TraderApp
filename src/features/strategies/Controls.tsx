import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const inputClass = 'mt-2 w-full rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm text-foreground focus:outline-2 focus:outline-accent disabled:opacity-50';
export const secondaryButton = 'rounded-lg border border-line px-3 py-2 text-xs text-muted hover:bg-foreground/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';
export const primaryButton = 'rounded-lg bg-accent px-4 py-2.5 text-sm font-semibold text-accent-contrast disabled:cursor-not-allowed disabled:opacity-40';

export function Field({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return <div><label htmlFor={id} className="block font-mono text-[11px] font-medium text-secondary">{label}</label>{children}</div>;
}

export function StrategyError({ error }: { error: string | null }) {
  const { t } = useTranslation();
  return error ? <p role="alert" className="rounded-lg border border-loss/20 bg-loss/5 p-3 text-xs leading-5 text-loss">{t(`strategies.errors.${error}`)}</p> : null;
}
