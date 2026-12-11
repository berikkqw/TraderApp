import { Button, Checkbox, Input, Select, Textarea } from '../../components/ui';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { strategyRuleText, strategyText, type StrategySummary } from '../../../shared/strategies';
import type { MistakeOption, ScreenshotAttachment, TradeRecord, TradeReviewInput } from '../../../shared/tradePlans';
import { formatMoneyInput, parseMoneyInput } from '../../domain/accounts';
import { estimateManualClosePnl } from '../../domain/manualClose';
import { Modal } from '../accounts/Modal';
import { ErrorNotice, Field, decimal, inputClass, primaryClass, secondaryClass, usePlanningAction, useStrategy } from './common';

export function TradeReview({ trade, strategies, mistakes, closing, onClose, onSaved }: { trade: TradeRecord; strategies: StrategySummary[]; mistakes: MistakeOption[]; closing: boolean; onClose(): void; onSaved(): Promise<void> }) {
  const { t, i18n } = useTranslation(); const language = i18n.language === 'en' ? 'en' : i18n.language === 'kk' ? 'kk' : 'ru';
  const [strategyId, setStrategyId] = useState(trade.strategyId ?? ''); const { strategy, failed } = useStrategy(strategyId);
  const [checked, setChecked] = useState(trade.rules.filter(rule => rule.checked && rule.ruleId && (!trade.isPlanned || !rule.postHoc)).map(rule => rule.ruleId!));
  const [setup, setSetup] = useState(trade.setup); const [screenshotId, setScreenshotId] = useState(trade.screenshotId);
  const [screenshot, setScreenshot] = useState<ScreenshotAttachment | null>(null);
  const [mistakeIds, setMistakeIds] = useState(trade.mistakeIds);
  const [rating, setRating] = useState(trade.emotionRating === null ? '' : String(trade.emotionRating));
  const [emotion, setEmotion] = useState(trade.emotionText); const [notes, setNotes] = useState(trade.notes);
  const [exit, setExit] = useState(trade.exitPrice === null ? '' : String(trade.exitPrice));
  const [pnl, setPnl] = useState(formatMoneyInput(trade.pnlMinor)); const [confirm, setConfirm] = useState(false);
  const [manualPnl, setManualPnl] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const action = usePlanningAction();
  const estimate = useMemo(() => {
    if (!closing || trade.pipSize === null || trade.pipValue === null || !exit.trim()) return null;
    try { return estimateManualClosePnl({ entry: trade.entry, exitPrice: decimal(exit), lots: trade.lots, side: trade.side, pipSize: trade.pipSize, pipValue: trade.pipValue }); }
    catch { return null; }
  }, [closing, exit, trade.entry, trade.lots, trade.side, trade.pipSize, trade.pipValue]);
  useEffect(() => { if (closing && !manualPnl) setPnl(estimate === null ? '' : formatMoneyInput(estimate)); }, [closing, manualPnl, estimate]);
  const suggestedCodes = new Set([
    ...(trade.complianceFlags.some(flag => flag === 'SL_MOVED' || flag === 'SL_REMOVED') ? ['moved_sl'] : []),
    ...(trade.complianceFlags.includes('OVERSIZED_LOT') ? ['oversized_lot'] : []),
    ...(trade.complianceFlags.some(flag => ['UNPLANNED_TRADE', 'DAILY_TRADE_LIMIT', 'DAILY_LOSS_LIMIT'].includes(flag)) ? ['ignored_plan'] : []),
  ]);
  useEffect(() => { let current = true; setPreviewFailed(false); if (screenshotId) void window.desktop.invoke('planning:screenshot', { id: screenshotId }).then(result => { if (!current) return; if (result.ok) setScreenshot(result.value); else setPreviewFailed(true); }).catch(() => { if (current) setPreviewFailed(true); }); return () => { current = false; }; }, [screenshotId]);
  async function upload() { const result = await action.run('planning:upload-screenshot', undefined); if (result?.ok && result.value) { setScreenshot(result.value); setScreenshotId(result.value.id); } }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!trade.isPlanned && strategyId && !strategy) { action.setFailure({ error: 'STRATEGY_NOT_FOUND' }); return; }
    let pnlMinor = 0;
    if (closing) {
      try { pnlMinor = parseMoneyInput(pnl.replace(',', '.')); if (!(decimal(exit) > 0)) throw new Error(); } catch { action.setFailure({ error: 'VALIDATION_ERROR' }); return; }
      if (!confirm) { setConfirm(true); return; }
    }
    const input: TradeReviewInput = { id: trade.id, expectedUpdatedAt: trade.updatedAt, strategyId: strategyId || null, checkedRuleIds: checked, setup, screenshotId, mistakeIds, emotionRating: rating === '' ? null : Number(rating), emotionText: emotion, notes };
    const result = closing ? await action.run('planning:close-manual', { ...input, exitPrice: decimal(exit), pnlMinor }) : await action.run('planning:review', input);
    if (result?.ok) { onClose(); await onSaved(); }
  }
  return <Modal title={t(closing ? 'dailyPlan.closeTrade' : 'dailyPlan.reviewTrade')} onClose={onClose} busy={action.busy} testId="trade-review-dialog">
    <p className="mb-4 text-sm text-muted">{trade.symbol} · {t(`dailyPlan.${trade.side}`)} · {trade.lots} {t('dailyPlan.lots')}</p>
    <form onSubmit={event => void submit(event)} className="space-y-4">
      {confirm ? <div data-testid="trade-close-confirm"><p className="text-sm leading-6">{t('dailyPlan.closeConfirm', { price: exit, pnl, currency: trade.currency })}</p><p className="mt-3 text-xs text-muted">{t('dailyPlan.closeConfirmHint')}</p></div> : <fieldset disabled={action.busy} className="space-y-4">
        {closing && <><div className="grid grid-cols-2 gap-4"><Field id="review-exit" label={t('dailyPlan.exitPrice')}><Input id="review-exit" required inputMode="decimal" value={exit} onChange={event => setExit(event.target.value)} className={inputClass} /></Field><Field id="review-pnl" label={`${t('dailyPlan.netPnl')} (${trade.currency})`} hint={t('dailyPlan.netPnlHint')}><Input id="review-pnl" required inputMode="decimal" value={pnl} onChange={event => { setManualPnl(true); setPnl(event.target.value); }} className={inputClass} /></Field></div><p className="text-xs leading-5 text-muted">{t(trade.pipSize === null || trade.pipValue === null ? 'dailyPlan.estimateUnavailable' : manualPnl ? 'dailyPlan.manualPnlOverride' : 'dailyPlan.manualEstimate')}</p>{manualPnl && estimate !== null && <Button type="button" onClick={() => setManualPnl(false)} className={secondaryClass}>{t('dailyPlan.useEstimate')}</Button>}</>}
        <p className="rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning">{t('dailyPlan.postHocHint')}</p>
        {!!trade.rules.filter(rule => !rule.postHoc).length && <details className="rounded-lg border border-line p-3"><summary className="cursor-pointer text-sm">{t('dailyPlan.savedPreTrade')}</summary><ul className="mt-3 space-y-2 text-xs text-muted">{trade.rules.filter(rule => !rule.postHoc).map((rule, index) => <li key={`${rule.ruleId}-${index}`}>{rule.checked ? '✓' : '○'} {rule.text}</li>)}</ul></details>}
        <Field id="review-strategy" label={t('dailyPlan.strategy')}><Select id="review-strategy" disabled={trade.isPlanned} value={strategyId} onChange={event => { setStrategyId(event.target.value); setChecked([]); }} className={inputClass}><option value="">{t('dailyPlan.noStrategy')}</option>{strategies.map(item => <option value={item.id} key={item.id}>{strategyText(item, language).name}</option>)}</Select></Field>
        {failed && <p role="alert" className="text-sm text-loss">{t('dailyPlan.errors.STRATEGY_NOT_FOUND')}</p>}
        {!trade.isPlanned && strategy && <fieldset className="space-y-3"><legend className="mb-2 text-sm text-muted">{t('dailyPlan.postHocChecks')}</legend>{strategy.rules.map(rule => <label key={rule.id} className="flex gap-3 text-sm"><Checkbox type="checkbox" checked={checked.includes(rule.id)} onChange={event => setChecked(event.target.checked ? [...checked, rule.id] : checked.filter(id => id !== rule.id))} className="mt-1 accent-accent" /><span>{strategyRuleText(rule, language)}</span></label>)}</fieldset>}
        <Field id="review-setup" label={t('dailyPlan.setup')}><Textarea id="review-setup" value={setup} rows={3} maxLength={10000} onChange={event => setSetup(event.target.value)} className={inputClass} /></Field>
        <Button type="button" disabled={action.busy} onClick={() => void upload()} className={secondaryClass}>{t(screenshotId ? 'dailyPlan.replaceScreenshot' : 'dailyPlan.uploadScreenshot')}</Button>
        {screenshot && <img alt={t('dailyPlan.screenshot')} src={screenshot.preview} className="max-h-48 w-full rounded-lg border border-line object-contain" />}
        {previewFailed && <p role="alert" className="text-xs text-loss">{t('dailyPlan.errors.SCREENSHOT_INVALID')}</p>}
        <fieldset><legend className="mb-3 text-sm text-muted">{t('dailyPlan.mistakes')}</legend>{suggestedCodes.size > 0 && <p className="mb-3 text-xs leading-5 text-warning">{t('dailyPlan.mistakeSuggestionsHint')}</p>}<div className="space-y-2">{mistakes.map(mistake => <label key={mistake.id} className="flex gap-3 text-sm"><Checkbox type="checkbox" disabled={Boolean(mistake.retiredAt) && !trade.mistakeIds.includes(mistake.id)} checked={mistakeIds.includes(mistake.id)} onChange={event => setMistakeIds(event.target.checked ? [...mistakeIds, mistake.id] : mistakeIds.filter(id => id !== mistake.id))} className="accent-accent" /><span>{language === 'kk' ? mistake.nameKk : mistake.nameRu}{mistake.retiredAt && <span className="ml-2 text-xs text-muted">({t('archive.retired')})</span>}{suggestedCodes.has(mistake.code) && <span className="ml-2 rounded bg-warning/10 px-1.5 py-0.5 text-[10px] text-warning">{t('dailyPlan.suggestedMistake')}</span>}</span></label>)}</div></fieldset>
        <Field id="review-emotion-rating" label={t('dailyPlan.emotionRating')}><Select id="review-emotion-rating" value={rating} onChange={event => setRating(event.target.value)} className={inputClass}><option value="">—</option>{[1, 2, 3, 4, 5].map(value => <option key={value} value={value}>{value}</option>)}</Select></Field>
        <Field id="review-emotion" label={t('dailyPlan.emotion')}><Input id="review-emotion" value={emotion} maxLength={2000} onChange={event => setEmotion(event.target.value)} className={inputClass} /></Field>
        <Field id="review-notes" label={t('dailyPlan.notes')}><Textarea id="review-notes" rows={3} value={notes} maxLength={10000} onChange={event => setNotes(event.target.value)} className={inputClass} /></Field>
      </fieldset>}
      <ErrorNotice failure={action.failure} /><div className="flex justify-between gap-3"><Button type="button" disabled={action.busy} onClick={() => confirm ? setConfirm(false) : onClose()} className={secondaryClass}>{t(confirm ? 'dailyPlan.back' : 'dailyPlan.cancel')}</Button><Button variant="primary" type="submit" data-testid="trade-review-save" disabled={action.busy || Boolean(!trade.isPlanned && strategyId && !strategy)} className={primaryClass}>{t(action.busy ? 'dailyPlan.saving' : closing ? confirm ? 'dailyPlan.confirmClose' : 'dailyPlan.reviewClose' : 'dailyPlan.saveReview')}</Button></div>
    </form>
  </Modal>;
}
