import { StrategyBadge, shortStrategyName } from './StrategyBadge';
import { Button, Card, Checkbox, EmptyState, StatusPill, Skeleton } from '../../components/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ruleGroups, strategyRuleText, strategyText, type Strategy } from '../../../shared/strategies';
import { useStrategiesStore } from '../../store/strategies';
import { StrategyError, primaryButton, secondaryButton } from './Controls';
import { StrategyCloneDialog, StrategyDeleteDialog } from './StrategyDialogs';
import { StrategyEditor } from './StrategyEditor';
import { StrategyStats } from './StrategyStats';
import { StrategyCourse } from './StrategyCourse';

type Editor = { kind: 'new' } | { kind: 'edit' | 'clone' | 'delete'; strategy: Strategy };

export function StrategiesPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'en' ? 'en' : i18n.resolvedLanguage === 'kk' ? 'kk' : 'ru';
  const store = useStrategiesStore();
  const [editor, setEditor] = useState<Editor | null>(null);
  useEffect(() => { void useStrategiesStore.getState().load(); }, []);
  const busy = store.saving || store.status === 'loading';
  const editing = editor?.kind === 'new' || editor?.kind === 'edit';
  const strategy = store.details?.strategy;
  const text = strategy ? strategyText(strategy, language) : null;
  function open(value: Editor) { store.clearError(); setEditor(value); }
  function close() {
    setEditor(null); store.clearError();
    // Refresh a cancelled draft too, so a conflict can be resolved by reopening the latest revision.
    const selectedId = useStrategiesStore.getState().selectedId;
    if (selectedId) void useStrategiesStore.getState().select(selectedId);
  }
  return <section className="mt-7 space-y-6" data-testid="strategies-page" aria-label={t('navigation.strategies')}>
    <div className="flex items-center justify-between gap-4"><p className="text-xs text-muted">{t('strategies.myStrategies')}</p><Button variant="primary" type="button" disabled={busy || editing} onClick={() => open({ kind: 'new' })} className={primaryButton}>+ {t('strategies.create')}</Button></div>
    {store.status === 'loading' && <div role="status" className="space-y-3"><span className="sr-only">{t('strategies.loading')}</span><Skeleton className="!h-5 !w-44" /><Skeleton className="!h-24" /></div>}
    {store.status === 'error' && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-loss/20 bg-loss/5 p-4 text-sm text-loss"><span>{t('strategies.loadError')}</span><Button type="button" disabled={store.saving || editing} className={secondaryButton} onClick={() => void store.load()}>{t('strategies.retry')}</Button></div>}
    <div className="grid items-start gap-5 lg:grid-cols-[210px_minmax(0,1fr)]">
      <nav aria-label={t('navigation.strategies')} className="space-y-5" data-testid="strategies-list">
        {[false, true].map(isTemplate => <div key={String(isTemplate)}><h2 className="mb-3 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted">{t(isTemplate ? 'strategies.templates' : 'strategies.myStrategies')}</h2><div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">{store.strategies.filter(item => item.isTemplate === isTemplate).map(item => <Button variant="ghost" type="button" key={item.id} disabled={busy || editing} aria-pressed={item.id === store.selectedId} data-testid="strategy-list-item" data-strategy-id={item.id} data-template-key={item.templateKey ?? undefined} onClick={() => { store.clearError(); void store.select(item.id); }} title={strategyText(item, language).name} aria-label={strategyText(item, language).name} className={`min-w-0 !flex !rounded-2xl items-center gap-3 border p-3 text-left transition disabled:opacity-50 ${item.id === store.selectedId ? 'border-accent/40 bg-accent/5' : 'border-line bg-panel hover:bg-foreground/5'}`}><StrategyBadge strategy={item}/><span className="truncate text-sm font-medium">{shortStrategyName(item, language)}</span></Button>)}</div>{!isTemplate && !store.strategies.some(item => !item.isTemplate) && <p className="px-1 text-xs leading-5 text-muted">{t('strategies.noCustom')}</p>}</div>)}
      </nav>
      <div className="min-w-0 space-y-5">
        {editing ? <StrategyEditor key={editor.kind === 'edit' ? editor.strategy.id : 'new'} strategy={editor.kind === 'edit' ? editor.strategy : undefined} onClose={close} /> : <>
          {store.detailStatus === 'loading' && <p role="status" className="p-5 text-sm text-muted">{t('strategies.loading')}</p>}
          {store.detailStatus === 'error' && <div className="space-y-3 rounded-xl border border-line p-5"><StrategyError error={store.detailError} /><Button type="button" disabled={busy} onClick={() => { if (store.selectedId) void store.select(store.selectedId); }} className={secondaryButton}>{t('strategies.retry')}</Button></div>}
          {store.detailStatus === 'idle' && <div className="flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-line p-8 text-center"><EmptyState title={t('strategies.emptyTitle')} description={t('strategies.emptyDescription')} /></div>}
          {strategy && text && store.details && <>
            <Card variant="hud" className="rounded-2xl border border-line bg-panel p-5" data-testid="strategy-detail">
              <div className="flex flex-wrap items-start justify-between gap-4"><div className="min-w-0"><StatusPill tone={strategy.isTemplate ? 'purple' : 'accent'}>{t(strategy.isTemplate ? 'strategies.template' : 'strategies.custom')}</StatusPill><h2 className="mt-3 break-words text-xl font-semibold">{text.name}</h2></div><div className="flex flex-wrap gap-2"><Button type="button" disabled={busy} onClick={() => open({ kind: 'clone', strategy })} className={secondaryButton}>{t('strategies.clone')}</Button>{!strategy.isTemplate && <><Button type="button" disabled={busy} onClick={() => open({ kind: 'edit', strategy })} className={secondaryButton}>{t('strategies.edit')}</Button><Button type="button" disabled={busy} onClick={() => open({ kind: 'delete', strategy })} className={`${secondaryButton} hover:text-loss`}>{t('strategies.delete')}</Button></>}</div></div>
              {text.description && <details className="strategy-description mt-4"><summary>{t('monitor.help')}</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-muted">{text.description}</p></details>}
              {strategy.isTemplate && <p className="mt-4 rounded-lg border border-purple/15 bg-purple/5 p-3 text-xs leading-5 text-purple">{t('strategies.templateNote')}</p>}
              <dl className="mt-5 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">{(['markets', 'timeframes'] as const).map(key => <div key={key}><dt className="text-[10px] text-muted">{t(`strategies.${key}`)}</dt><dd className="mt-2 flex flex-wrap gap-1.5">{strategy[key].length ? strategy[key].map(tag => <span key={tag} className="max-w-full break-all rounded-full border border-line px-2 py-1 text-[10px]">{tag}</span>) : <span className="text-xs text-muted">{t('strategies.noTags')}</span>}</dd></div>)}</dl>
            </Card>
            <StrategyCourse key={strategy.id} strategy={strategy}/>
            <Card variant="hud" className="rounded-2xl border border-line bg-panel p-5" aria-labelledby="strategy-checklist-title" data-testid="strategy-checklist">
              <div className="flex items-center justify-between gap-3"><h3 id="strategy-checklist-title" className="text-sm font-semibold">{t('strategies.checklist')}</h3><span className="text-[10px] text-muted">{t('strategies.rules', { count: strategy.ruleCount })}</span></div>
              <div className="mt-5 space-y-5">{ruleGroups.map(group => <section key={group} data-testid={`strategy-checklist-group-${group}`}><h4 className="text-xs font-semibold text-accent">{t(`strategies.groups.${group}`)}</h4><ol className="mt-3 space-y-2">{strategy.rules.filter(rule => rule.group === group).map((rule, index) => <li key={rule.id} data-testid="strategy-checklist-rule" data-rule-id={rule.id} className="flex items-start gap-3 rounded-lg border border-line bg-canvas/20 p-3"><span className="flex size-5 shrink-0 items-center justify-center text-[10px] text-muted">{index + 1}</span><Checkbox type="checkbox" checked={false} readOnly disabled aria-label={strategyRuleText(rule, language)} className="mt-0.5 size-4 shrink-0 accent-accent" /><p className="min-w-0 flex-1 whitespace-pre-wrap break-words text-xs leading-5">{strategyRuleText(rule, language)}</p><span className={`shrink-0 rounded px-2 py-1 text-[9px] ${rule.required ? 'bg-accent/10 text-accent' : 'text-muted'}`}>{t(rule.required ? 'strategies.required' : 'strategies.optional')}</span></li>)}</ol>{!strategy.rules.some(rule => rule.group === group) && <p className="mt-2 text-[11px] leading-5 text-muted">{t('strategies.emptyGroup')}</p>}</section>)}</div>
            </Card>
            <StrategyStats stats={store.details.stats} />
          </>}
        </>}
      </div>
    </div>
    {editor?.kind === 'clone' && <StrategyCloneDialog strategy={editor.strategy} onClose={close} />}
    {editor?.kind === 'delete' && <StrategyDeleteDialog strategy={editor.strategy} onClose={close} />}
  </section>;
}
