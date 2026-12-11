import { Button, Select } from '../../components/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TradeRecord } from '../../../shared/tradePlans';
import { normalizeTradeSymbol } from '../../domain/tradeMatcher';
import { Modal } from '../accounts/Modal';
import { ErrorNotice, Field, inputClass, primaryClass, secondaryClass, usePlanningAction } from './common';
export type TradeAction = 'start' | 'cancel' | 'link' | 'unlink';
export function TradeActionDialog({ trade, kind, plans, onClose, onSaved }: { trade: TradeRecord; kind: TradeAction; plans: TradeRecord[]; onClose(): void; onSaved(): Promise<void> }) {
  const { t } = useTranslation(); const [planId, setPlanId] = useState(''); const action = usePlanningAction();
  const candidates = plans.filter(plan => plan.id !== trade.id && plan.accountId === trade.accountId && (normalizeTradeSymbol(plan.symbol) === normalizeTradeSymbol(trade.symbol) || (plan.instrumentId !== null && plan.instrumentId === trade.instrumentId)) && plan.side === trade.side && ['planned', 'expired'].includes(plan.status) && Date.parse(trade.openedAt) >= Date.parse(plan.createdAt) && plan.validUntil !== null && Date.parse(trade.openedAt) <= Date.parse(plan.validUntil));
  async function submit() {
    const revision = { id: trade.id, expectedUpdatedAt: trade.updatedAt };
    const plan = candidates.find(item => item.id === planId);
    const result = kind === 'link' ? plan ? await action.run('planning:link', { ...revision, planId: plan.id, expectedPlanUpdatedAt: plan.updatedAt }) : null : kind === 'start' ? await action.run('planning:start-manual', revision) : kind === 'unlink' ? await action.run('planning:unlink', revision) : await action.run('planning:cancel', revision);
    if (result?.ok) { onClose(); await onSaved(); }
  }
  return <Modal title={t(`dailyPlan.actions.${kind}`)} busy={action.busy} onClose={onClose} testId="trade-action-dialog">
    <p className="mb-4 text-sm leading-6">{t(`dailyPlan.confirmations.${kind}`)}</p><p className="mb-4 text-xs text-muted">{trade.symbol} · {t(`dailyPlan.${trade.side}`)} · {trade.lots} {t('dailyPlan.lots')}</p>
    {kind === 'link' && <Field id="trade-link-plan" label={t('dailyPlan.linkPlan')}><Select id="trade-link-plan" disabled={action.busy} value={planId} onChange={event => setPlanId(event.target.value)} className={inputClass}><option value="">{t('dailyPlan.choosePlan')}</option>{candidates.map(plan => <option key={plan.id} value={plan.id}>{new Date(plan.createdAt).toLocaleString()} · {plan.lots} · {plan.entry}{trade.candidatePlanIds.includes(plan.id) ? ` · ${t('dailyPlan.matchCandidate')}` : ''}</option>)}</Select>{!candidates.length && <p className="mt-2 text-sm text-muted">{t('dailyPlan.noCandidates')}</p>}</Field>}
    <ErrorNotice failure={action.failure} /><div className="mt-6 flex justify-between gap-3"><Button type="button" disabled={action.busy} onClick={onClose} className={secondaryClass}>{t('dailyPlan.cancel')}</Button><Button variant="primary" type="button" data-testid="trade-action-confirm" disabled={action.busy || (kind === 'link' && !planId)} onClick={() => void submit()} className={primaryClass}>{t(action.busy ? 'dailyPlan.saving' : 'dailyPlan.confirm')}</Button></div>
  </Modal>;
}
