import type { ReactNode } from 'react';

export const controlClass = 'mt-2 w-full rounded-lg border border-line bg-canvas px-3 py-2.5 text-sm text-foreground outline-offset-2 focus:outline-2 focus:outline-accent disabled:opacity-60';
export const buttonClass = 'rounded-lg border border-line px-3 py-2 text-xs text-muted hover:bg-foreground/5 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40';
export const saveButtonClass = 'rounded-lg bg-accent px-3 py-2 text-xs font-semibold text-accent-contrast disabled:cursor-not-allowed disabled:opacity-40';

export function Field({ id, label, children, hint }: { id: string; label: string; children: ReactNode; hint?: string }) {
  return <div><label htmlFor={id} className="block font-mono text-[11px] font-medium text-secondary">{label}</label>{children}{hint && <p id={`${id}-hint`} className="mt-2 text-[11px] leading-5 text-muted">{hint}</p>}</div>;
}
