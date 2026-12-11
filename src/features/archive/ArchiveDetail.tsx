import { Button, Checkbox, DataTable } from '../../components/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ArchiveError, ArchiveTrade, MistakeDefinition } from '../../../shared/archive';
import type { ScreenshotAttachment } from '../../../shared/tradePlans';
import { useStrategiesStore } from '../../store/strategies';
import { useAccountsStore } from '../../store/accounts';
import { formatAmount, formatDecimal } from '../lotCalculator/format';
import { TradeReview } from '../dailyPlan/TradeReview';
import { ArchiveDrawer } from './ArchiveDrawer';
import { ArchiveDeleteDialog, ArchiveExecutionEditor } from './ArchiveDialogs';
import { ArchiveErrorNotice, formatZoned, primaryClass, secondaryClass, useArchiveAction, utcLabel } from './common';

export function ArchiveDetail({ id, initialReview=false, mistakes, offset, onClose, onChanged }: { id: string; initialReview?:boolean; mistakes: MistakeDefinition[]; offset: number; onClose(): void; onChanged(): Promise<void> }) {
  const { t, i18n } = useTranslation(); const language = i18n.language === 'en' ? 'en' : i18n.language === 'kk' ? 'kk' : 'ru';
  const [trade, setTrade] = useState<ArchiveTrade | null>(null); const [loading, setLoading] = useState(true); const [error, setError] = useState<ArchiveError | null>(null);
  const [selectedMistakes, setSelectedMistakes] = useState<string[]>([]); const [tagsSaved, setTagsSaved] = useState(false);
  const [image, setImage] = useState<ScreenshotAttachment | null>(null); const [imageError, setImageError] = useState(false);
  useEffect(()=>{if(initialReview)setDialog('review');},[initialReview]);
  const [dialog, setDialog] = useState<'review' | 'edit' | 'delete' | null>(null); const sequence = useRef(0);
  const action = useArchiveAction();
  const strategies = useStrategiesStore(state => state.strategies); const strategiesStatus = useStrategiesStore(state => state.status); const loadStrategies = useStrategiesStore(state => state.load);
  const load = useCallback(async () => {
    const current = ++sequence.current; setLoading(true); setError(null);
    try { const result = await window.desktop.invoke('archive:get', { id }); if (current !== sequence.current) return; if (result.ok) { setTrade(result.value); setSelectedMistakes(result.value.mistakeIds); } else { setError(result.error); setTrade(null); } }
    catch { if (current === sequence.current) { setError('ARCHIVE_FAILED'); setTrade(null); } }
    finally { if (current === sequence.current) setLoading(false); }
  }, [id]);
  useEffect(() => { void load(); void loadStrategies(); return () => { sequence.current++; }; }, [load, loadStrategies]);
  useEffect(() => {
    let current = true; setImage(null); setImageError(false);
    if (trade?.screenshotId) void window.desktop.invoke('planning:screenshot', { id: trade.screenshotId }).then(result => { if (!current) return; if (result.ok) setImage(result.value); else setImageError(true); }).catch(() => { if (current) setImageError(true); });
    return () => { current = false; };
  }, [trade?.screenshotId]);
  async function changed() { await load(); await onChanged(); await useAccountsStore.getState().refresh(); }
  async function saveTags() {
    if (!trade) return;
    const result = await action.run('archive:tag', { id: trade.id, expectedUpdatedAt: trade.updatedAt, mistakeIds: selectedMistakes });
    if (result?.ok) { setTagsSaved(true); await changed(); }
  }
  const money = (minor: number) => formatAmount(minor / 100, trade?.currency ?? '', language);
  return <ArchiveDrawer title={trade ? t('archive.detailTitle', { symbol: trade.symbol }) : t('archive.closedTrade')} onClose={onClose} busy={action.busy}>
    <ArchiveErrorNotice error={error} />{loading && !trade && <p role="status" className="text-sm text-muted">{t('archive.loading')}</p>}{error && <Button type="button" onClick={() => void load()} className={secondaryClass}>{t('archive.retry')}</Button>}
    {trade && <div className="space-y-6">
      {trade.signal&&<p className="text-sm">{t('prop.signalLinked')}: 3/3 · {trade.signal.symbol} · {trade.signal.event.analyzerId.toUpperCase()} · {trade.signal.timeframe} → {trade.signal.confirmation} · {new Date(trade.signal.event.time*1000).toLocaleString()}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex flex-wrap gap-2 text-xs"><span className="rounded border border-line px-2 py-1">{trade.accountName}</span><span className="rounded border border-line px-2 py-1">{t(`archive.${trade.source}`)}</span><span className="rounded border border-line px-2 py-1">{t(trade.isPlanned ? 'archive.planned' : 'archive.unplanned')}</span><span className="rounded border border-line px-2 py-1">{t(`dailyPlan.${trade.side}`)}</span></div><Button type="button" disabled={loading || action.busy} onClick={() => void load()} className={secondaryClass}>{t('archive.refresh')}</Button></div>
      {!trade.executionEditable && <p className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning">{t('archive.brokerReadOnly')}</p>}
      <dl className="grid gap-4 rounded-xl border border-line bg-canvas/40 p-4 text-sm sm:grid-cols-3">{[
        ['openedAt', `${formatZoned(trade.openedAt, offset, language)} ${utcLabel(offset)}`], ['closedAt', `${formatZoned(trade.closedAt, offset, language)} ${utcLabel(offset)}`], ['session', `${t(`archive.sessionValues.${trade.session}`)} · ${t(`archive.sessionSource.${trade.sessionSource}`)}`], ['entry', formatDecimal(trade.entry, language)], ['sl', trade.stopLoss === null ? '—' : formatDecimal(trade.stopLoss, language)], ['tp', trade.takeProfit === null ? '—' : formatDecimal(trade.takeProfit, language)], ['exit', trade.exitPrice === null ? '—' : formatDecimal(trade.exitPrice, language)], ['lots', String(trade.lots)], ['pnl', money(trade.pnlMinor)], ['risk', trade.initialRiskMinor === null ? '—' : money(trade.initialRiskMinor)], ['rMultiple', trade.rMultiple === null ? '—' : formatDecimal(trade.rMultiple, language, 2)], ['strategy', trade.strategyName ?? t('archive.noStrategy')], ['ticket', trade.externalTicket ?? trade.externalPositionId ?? '—'],
      ].map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{t(`archive.${key}`)}</dt><dd className="mt-1 break-words" data-testid={`archive-detail-${key}`}>{value}</dd></div>)}</dl>
      {trade.isPlanned && <div className="overflow-x-auto"><DataTable compact className="w-full text-left text-sm" data-testid="archive-plan-comparison"><caption className="mb-3 text-left text-sm font-semibold">{t('archive.planVsActual')}</caption><thead className="text-xs text-muted"><tr><th scope="col" className="p-2">{t('archive.parameter')}</th><th scope="col" className="p-2">{t('archive.plan')}</th><th scope="col" className="p-2">{t('archive.actual')}</th></tr></thead><tbody>{([['entry', trade.planEntry, trade.entry], ['sl', trade.planSl, trade.stopLoss], ['tp', trade.planTp, trade.takeProfit], ['lots', trade.planLots, trade.lots]] as const).map(([key, planned, actual]) => <tr key={key} className="border-t border-line"><th scope="row" className="p-2 font-normal text-muted">{t(`dailyPlan.${key}`)}</th><td className="p-2">{planned === null ? '—' : String(planned)}</td><td className="p-2">{actual === null ? '—' : String(actual)}</td></tr>)}</tbody></DataTable></div>}
      {!!trade.complianceFlags.length && <ul className="flex flex-wrap gap-2">{trade.complianceFlags.map(flag => <li key={flag} className="rounded bg-warning/10 px-2 py-1 text-xs text-warning">{t(`dailyPlan.flags.${flag}`)}</li>)}</ul>}
      <div className="flex flex-wrap gap-2"><Button variant="primary" type="button" data-testid="archive-review" disabled={loading || action.busy || strategiesStatus !== 'ready'} onClick={() => setDialog('review')} className={primaryClass}>{t('archive.review')}</Button>{trade.executionEditable && <Button type="button" data-testid="archive-edit-financials" disabled={loading || action.busy} onClick={() => setDialog('edit')} className={secondaryClass}>{t('archive.editFinancials')}</Button>}<Button type="button" data-testid="archive-remove" disabled={loading || action.busy} onClick={() => setDialog('delete')} className={`${secondaryClass} text-loss`}>{t('archive.remove')}</Button></div>
      {strategiesStatus === 'error' && <p role="alert" className="text-sm text-loss">{t('strategies.loadError')} <Button type="button" className={secondaryClass} onClick={() => void loadStrategies()}>{t('archive.retry')}</Button></p>}
      <section className="rounded-xl border border-line p-4"><h3 className="text-sm font-semibold">{t('archive.tags')}</h3><p className="mt-2 text-xs text-muted">{t('archive.tagsHint')}</p><fieldset disabled={loading || action.busy} className="mt-4 flex flex-wrap gap-3">{mistakes.filter(item => !item.retiredAt || trade.mistakeIds.includes(item.id)).map(item => <label key={item.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><Checkbox type="checkbox" data-testid={`archive-tag-${item.id}`} checked={selectedMistakes.includes(item.id)} onChange={event => { setTagsSaved(false); setSelectedMistakes(event.target.checked ? [...selectedMistakes, item.id] : selectedMistakes.filter(value => value !== item.id)); }} className="accent-accent" />{language === 'kk' ? item.nameKk : item.nameRu}{item.retiredAt && <span className="text-[10px] text-muted">{t('archive.retired')}</span>}</label>)}</fieldset><ArchiveErrorNotice error={action.error} /><div className="mt-4 flex items-center gap-4"><Button type="button" disabled={loading || action.busy} data-testid="archive-save-tags" onClick={() => void saveTags()} className={secondaryClass}>{t(action.busy ? 'archive.saving' : 'archive.saveTags')}</Button>{tagsSaved && <span role="status" className="text-sm text-accent">{t('archive.saved')}</span>}</div></section>
      {(['originalChecks', 'postHocChecks'] as const).map(key => { const rules = trade.rules.filter(rule => rule.postHoc === (key === 'postHocChecks')); return <section key={key}><h3 className="text-sm font-semibold">{t(`archive.${key}`)}</h3>{rules.length ? <ul className="mt-3 space-y-2">{rules.map((rule, index) => <li key={`${rule.ruleId}-${index}`}><label className="flex items-start gap-3 text-sm text-muted"><Checkbox type="checkbox" checked={rule.checked} disabled className="mt-1 accent-accent" /><span>{rule.text}{rule.required && <span className="ml-2 text-xs text-accent">{t('dailyPlan.required')}</span>}</span></label></li>)}</ul> : <p className="mt-2 text-sm text-muted">{t('archive.noChecks')}</p>}</section>; })}
      {([['setup', trade.setup], ['notes', trade.notes], ['emotion', trade.emotionText]] as const).map(([key, value]) => <section key={key}><h3 className="text-sm font-semibold">{t(`archive.${key}`)}</h3><p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-muted">{value || '—'}</p></section>)}<p className="text-sm text-muted">{t('archive.emotionRating')}: {trade.emotionRating ?? '—'}</p>
      <section><div className="mb-3 flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">{t('archive.screenshot')}</h3><Button data-testid="archive-add-photo" disabled={loading||action.busy||strategiesStatus!=='ready'} onClick={()=>setDialog('review')}>{t(trade.screenshotId?'dailyPlan.replaceScreenshot':'dailyPlan.uploadScreenshot')}</Button></div>{image ? <img src={image.preview} alt={t('archive.screenshot')} className="max-h-[500px] w-full rounded-xl border border-line object-contain" /> : <p className="text-sm text-muted">{t(imageError ? 'archive.screenshotError' : trade.screenshotId ? 'archive.loading' : 'archive.noScreenshot')}</p>}</section>
      {dialog === 'review' && strategiesStatus==='ready' && <TradeReview trade={trade} strategies={strategies} mistakes={mistakes.filter(item => !item.retiredAt || trade.mistakeIds.includes(item.id))} closing={false} onClose={() => setDialog(null)} onSaved={changed} />}
      {dialog === 'edit' && <ArchiveExecutionEditor trade={trade} offset={offset} onClose={() => setDialog(null)} onSaved={changed} />}
      {dialog === 'delete' && <ArchiveDeleteDialog trade={trade} onClose={() => setDialog(null)} onSaved={async () => { onClose(); await onChanged(); }} />}
    </div>}
  </ArchiveDrawer>;
}
