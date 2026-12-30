import { useCallback, useEffect, useState } from 'react';
import type { StrategySkill } from '../../../shared/skills';

const KEY = 'claude.strategy', EVENT = 'claude:strategies-changed';
const saved = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };
export const strategiesChanged = () => window.dispatchEvent(new Event(EVENT));
export function chooseStrategy(id: string) { try { localStorage.setItem(KEY, id); } catch { /* Keeps the default choice. */ } strategiesChanged(); }
/** The chosen taught strategy, or the newest enabled one. */
export const pickStrategy = (list: StrategySkill[]) => { const on = list.filter(s => s.enabled); return on.find(s => s.id === saved()) ?? on[on.length - 1] ?? null; };
export async function currentStrategy(): Promise<StrategySkill | null> { const r = await window.desktop.invoke('skills:list', undefined); return r.ok ? pickStrategy(r.value) : null; }

/** Taught strategies that Claude can analyse with, and which one is chosen. */
export function useStrategies() {
  const [list, setList] = useState<StrategySkill[]>([]), [chosen, setChosen] = useState<StrategySkill | null>(null);
  const load = useCallback(() => { void window.desktop.invoke('skills:list', undefined).then(r => { if (r.ok) { setList(r.value.filter(s => s.enabled)); setChosen(pickStrategy(r.value)); } }).catch(() => {}); }, []);
  useEffect(() => { load(); window.addEventListener(EVENT, load); return () => window.removeEventListener(EVENT, load); }, [load]);
  return { strategies: list, chosen };
}
