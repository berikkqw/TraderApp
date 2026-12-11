import { Button, Checkbox, Input, Select, Textarea } from '../../components/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ruleGroups, strategyLimits, type RuleGroup, type Strategy, type StrategyRuleInput } from '../../../shared/strategies';
import { useStrategiesStore } from '../../store/strategies';
import { Field, StrategyError, inputClass, primaryButton, secondaryButton } from './Controls';

interface DraftRule extends StrategyRuleInput { localId: string }

function tagsWithPending(tags: string[], pending: string) {
  const result: string[] = [];
  for (const item of [...tags, ...pending.split(',')]) {
    const tag = item.trim();
    if (tag && !result.some(existing => existing.toLocaleLowerCase() === tag.toLocaleLowerCase())) result.push(tag);
  }
  if (result.length > strategyLimits.tags || result.some(tag => tag.length > strategyLimits.tagLength)) throw new Error('Invalid tags');
  return result;
}

function TagInput({ id, label, tags, pending, disabled, onPending, onTags, onInvalid }: {
  id: string; label: string; tags: string[]; pending: string; disabled: boolean;
  onPending(value: string): void; onTags(value: string[]): void; onInvalid(): void;
}) {
  const { t } = useTranslation();
  function commit() {
    try { onTags(tagsWithPending(tags, pending)); onPending(''); }
    catch { onInvalid(); }
  }
  return <Field id={id} label={label}>
    <div className="flex gap-2"><Input id={id} value={pending} disabled={disabled} maxLength={strategyLimits.tags * (strategyLimits.tagLength + 1)} onChange={event => onPending(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); commit(); } }} aria-describedby={`${id}-hint`} className={inputClass} /><Button type="button" disabled={disabled || !pending.trim()} onClick={commit} aria-label={`${t('strategies.addTag')} · ${label}`} className={`${secondaryButton} mt-2 shrink-0`}>+</Button></div>
    <p id={`${id}-hint`} className="mt-1.5 text-[10px] leading-4 text-muted">{t('strategies.tagHint')}</p>
    {tags.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{tags.map(tag => <span key={tag} className="flex max-w-full items-center gap-2 rounded-full border border-line bg-canvas/40 px-2.5 py-1 text-[11px]"><span className="break-all">{tag}</span><Button variant="ghost" type="button" disabled={disabled} onClick={() => onTags(tags.filter(item => item !== tag))} aria-label={t('strategies.removeTag', { tag })} className="text-muted hover:text-foreground">×</Button></span>)}</div>}
  </Field>;
}

export function StrategyEditor({ strategy, onClose }: { strategy?: Strategy; onClose(): void }) {
  const { t } = useTranslation();
  const saving = useStrategiesStore(state => state.saving);
  const save = useStrategiesStore(state => state.save);
  const writeError = useStrategiesStore(state => state.writeError);
  const [name, setName] = useState(strategy?.name ?? '');
  const [description, setDescription] = useState(strategy?.description ?? '');
  const [markets, setMarkets] = useState(strategy?.markets ?? []);
  const [timeframes, setTimeframes] = useState(strategy?.timeframes ?? []);
  const [marketInput, setMarketInput] = useState('');
  const [timeframeInput, setTimeframeInput] = useState('');
  const [rules, setRules] = useState<DraftRule[]>(strategy?.rules.map(rule => ({ localId: rule.id, id: rule.id, group: rule.group, text: rule.text, required: rule.required })) ?? []);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');

  function addRule(group: RuleGroup) {
    if (rules.length >= strategyLimits.rules) return;
    const localId = `draft-${crypto.randomUUID()}`;
    setRules(previous => [...previous, { localId, text: '', group, required: true }]);
    setLocalError(null);
    requestAnimationFrame(() => document.getElementById(`strategy-rule-text-${localId}`)?.focus());
  }
  function updateRule(localId: string, change: Partial<StrategyRuleInput>) {
    setRules(previous => previous.map(rule => rule.localId === localId ? { ...rule, ...change } : rule)); setLocalError(null);
  }
  function move(localId: string, offset: -1 | 1) {
    const rule = rules.find(item => item.localId === localId);
    if (!rule) return;
    const siblings = rules.filter(item => item.group === rule.group);
    const neighbor = siblings[siblings.findIndex(item => item.localId === localId) + offset];
    if (!neighbor) return;
    const next = [...rules];
    const from = next.findIndex(item => item.localId === localId);
    const to = next.findIndex(item => item.localId === neighbor.localId);
    [next[from], next[to]] = [next[to], next[from]];
    setRules(next); setAnnouncement(t('strategies.ruleMoved'));
  }
  function drop(sourceId: string, group: RuleGroup, targetId?: string) {
    const source = rules.find(rule => rule.localId === sourceId);
    if (!source || source.group !== group || sourceId === targetId || saving) return;
    const targetIndex = targetId ? rules.findIndex(rule => rule.localId === targetId) : -1;
    const next = rules.filter(rule => rule.localId !== sourceId);
    if (targetIndex >= 0) next.splice(targetIndex, 0, source); else next.push(source);
    setRules(next); setDraggingId(null); setAnnouncement(t('strategies.ruleMoved'));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    try {
      if (!name.trim() || rules.some(rule => !rule.text.trim())) throw new Error('Incomplete strategy');
      const input = {
        name: name.trim(), description: description.trim(), markets: tagsWithPending(markets, marketInput), timeframes: tagsWithPending(timeframes, timeframeInput),
        rules: ruleGroups.flatMap(group => rules.filter(rule => rule.group === group).map(({ localId: _localId, ...rule }) => ({ ...rule, text: rule.text.trim() }))),
      };
      setLocalError(null);
      const success = await save(input, strategy ? { id: strategy.id, expectedUpdatedAt: strategy.updatedAt } : undefined);
      if (success) onClose();
    } catch { setLocalError('VALIDATION_ERROR'); }
  }

  return <form onSubmit={event => void submit(event)} className="rounded-2xl border border-line bg-panel" data-testid="strategy-editor" aria-label={t(strategy ? 'strategies.edit' : 'strategies.create')}>
    <div className="border-b border-line px-5 py-5"><h2 className="text-lg font-semibold">{t(strategy ? 'strategies.edit' : 'strategies.create')}</h2></div>
    <fieldset disabled={saving} className="space-y-5 p-5">
      <Field id="strategy-name" label={t('strategies.name')}><Input id="strategy-name" autoFocus required maxLength={strategyLimits.name} value={name} onChange={event => { setName(event.target.value); setLocalError(null); }} className={inputClass} /></Field>
      <Field id="strategy-description" label={t('strategies.description')}><Textarea id="strategy-description" rows={3} maxLength={strategyLimits.description} value={description} onChange={event => setDescription(event.target.value)} className={inputClass} /></Field>
      <div className="grid gap-4 sm:grid-cols-2"><TagInput id="strategy-markets" label={t('strategies.markets')} tags={markets} pending={marketInput} disabled={saving} onPending={setMarketInput} onTags={setMarkets} onInvalid={() => setLocalError('VALIDATION_ERROR')} /><TagInput id="strategy-timeframes" label={t('strategies.timeframes')} tags={timeframes} pending={timeframeInput} disabled={saving} onPending={setTimeframeInput} onTags={setTimeframes} onInvalid={() => setLocalError('VALIDATION_ERROR')} /></div>
      <div className="border-t border-line pt-5"><h3 className="text-sm font-semibold">{t('strategies.checklist')}</h3><p className="mt-2 text-[11px] leading-5 text-muted">{t('strategies.orderHint')}</p></div>
      <span role="status" aria-live="polite" className="sr-only">{announcement}</span>
      {ruleGroups.map(group => {
        const groupRules = rules.filter(rule => rule.group === group);
        return <section key={group} data-testid={`strategy-rule-group-${group}`} onDragOver={event => { if (draggingId) event.preventDefault(); }} onDrop={event => { event.preventDefault(); drop(event.dataTransfer.getData('text/plain'), group); }} className="rounded-xl border border-line bg-canvas/25 p-4" aria-label={t(`strategies.groups.${group}`)}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h4 className="text-xs font-semibold">{t(`strategies.groups.${group}`)} <span className="ml-1 text-muted">{groupRules.length}</span></h4><Button type="button" disabled={saving || rules.length >= strategyLimits.rules} onClick={() => addRule(group)} className={secondaryButton}>+ {t('strategies.addRule')}</Button></div>
          {groupRules.length === 0 && <p className="text-[11px] leading-5 text-muted">{t('strategies.emptyGroup')}</p>}
          <div className="space-y-3">{groupRules.map((rule, index) => <div key={rule.localId} data-testid="strategy-rule-editor" data-rule-id={rule.localId} onDragOver={event => { if (draggingId) event.preventDefault(); }} onDrop={event => { event.preventDefault(); event.stopPropagation(); drop(event.dataTransfer.getData('text/plain'), group, rule.localId); }} className={`rounded-lg border bg-panel p-3 ${draggingId === rule.localId ? 'border-accent/50 opacity-60' : 'border-line'}`}>
            <div className="mb-3 flex items-center justify-between gap-3"><div className="flex items-center gap-2"><Button variant="ghost" type="button" draggable={!saving} disabled={saving} data-testid="strategy-rule-drag" onDragStart={event => { event.dataTransfer.setData('text/plain', rule.localId); event.dataTransfer.effectAllowed = 'move'; setDraggingId(rule.localId); }} onDragEnd={() => setDraggingId(null)} aria-label={t('strategies.dragRule')} className="cursor-grab rounded px-2 py-1 text-base text-muted hover:bg-foreground/5">⠿</Button><span className="text-[10px] text-muted">{index + 1}</span></div><div className="flex gap-1"><Button type="button" disabled={saving || index === 0} onClick={() => move(rule.localId, -1)} aria-label={t('strategies.moveUp')} className={secondaryButton}>↑</Button><Button type="button" disabled={saving || index === groupRules.length - 1} onClick={() => move(rule.localId, 1)} aria-label={t('strategies.moveDown')} className={secondaryButton}>↓</Button><Button type="button" disabled={saving} onClick={() => setRules(previous => previous.filter(item => item.localId !== rule.localId))} aria-label={t('strategies.removeRule')} className={`${secondaryButton} hover:text-loss`}>×</Button></div></div>
            <Field id={`strategy-rule-text-${rule.localId}`} label={t('strategies.ruleText')}><Textarea id={`strategy-rule-text-${rule.localId}`} required rows={2} maxLength={strategyLimits.ruleText} value={rule.text} onChange={event => updateRule(rule.localId, { text: event.target.value })} className={inputClass} /></Field>
            <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"><Field id={`strategy-rule-group-${rule.localId}`} label={t('strategies.ruleGroup')}><Select id={`strategy-rule-group-${rule.localId}`} value={rule.group} onChange={event => { const next = event.target.value as RuleGroup; setRules(previous => [...previous.filter(item => item.localId !== rule.localId), { ...rule, group: next }]); requestAnimationFrame(() => document.getElementById(`strategy-rule-group-${rule.localId}`)?.focus()); }} className={inputClass}>{ruleGroups.map(item => <option key={item} value={item}>{t(`strategies.groups.${item}`)}</option>)}</Select></Field><label className="flex items-center gap-2 self-end py-3 text-xs text-muted"><Checkbox type="checkbox" checked={rule.required} onChange={event => updateRule(rule.localId, { required: event.target.checked })} className="accent-accent" />{t('strategies.required')}</label></div>
          </div>)}</div>
        </section>;
      })}
      <StrategyError error={localError ?? writeError} />
      <div className="flex justify-end gap-3 border-t border-line pt-5"><Button type="button" disabled={saving} onClick={onClose} className={secondaryButton}>{t('strategies.cancel')}</Button><Button variant="primary" type="submit" disabled={saving} className={primaryButton}>{t(saving ? 'strategies.saving' : 'strategies.save')}</Button></div>
    </fieldset>
  </form>;
}
