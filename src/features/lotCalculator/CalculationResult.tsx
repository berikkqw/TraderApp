import { Card, EmptyState, StatusPill } from '../../components/ui';
import { useTranslation } from 'react-i18next';
import type { LotCalculatorInput, LotCalculatorResult } from '../../../shared/lotCalculator';
import { formatAmount, formatDecimal } from './format';

export function CalculationResult({ input, result }: { input: LotCalculatorInput | null; result: LotCalculatorResult | null }) {
  const { t, i18n } = useTranslation();
  const number = (value: number, max?: number) => formatDecimal(value, i18n.language, max);
  const money = (value: number) => formatAmount(value, input?.accountCurrency ?? '', i18n.language);
  const value = result?.ok ? result.value : null;
  const calculations: [string, string][] = input && value ? [
    ['stepRisk', input.risk.mode === 'percent' ? `${number(value.balance)} × ${number(Number(input.risk.value))} ÷ 100 = ${money(value.riskBudget)}` : `${money(value.riskBudget)}`],
    ['stepSl', `|${number(Number(input.entry))} − ${number(Number(input.stopLoss))}| ÷ ${number(input.instrument.pipSize!)} = ${number(value.slDistance)}`],
    ['stepTp', `|${number(Number(input.takeProfit))} − ${number(Number(input.entry))}| ÷ ${number(input.instrument.pipSize!)} = ${number(value.tpDistance)}`],
    ['stepPip', `${number(input.instrument.pipValue!)} ${input.instrument.pipValueCurrency} × ${number(value.conversionRate)} = ${number(value.pipValueInAccountCurrency)} ${input.accountCurrency}`],
    ['stepRawLot', `${number(value.riskBudget)} ÷ (${number(value.slDistance)} × ${number(value.pipValueInAccountCurrency)}) = ${number(value.rawLots)}`],
    ['stepLot', `floor(${number(value.rawLots)} ÷ ${number(input.instrument.lotStep!)}) × ${number(input.instrument.lotStep!)} ${value.canTrade ? `= ${number(value.lotSize)}` : `< ${number(input.instrument.minLot!)} ⇒ 0`} · ${t('lotCalculator.minLot')}: ${number(input.instrument.minLot!)}`],
    ['stepActualRisk', `${number(value.lotSize)} × ${number(value.slDistance)} × ${number(value.pipValueInAccountCurrency)} = ${money(value.moneyAtRisk)}`],
    ['stepProfit', `${number(value.lotSize)} × ${number(value.tpDistance)} × ${number(value.pipValueInAccountCurrency)} = ${money(value.potentialProfit)}`],
    ['stepRr', `1 : (${number(value.tpDistance)} ÷ ${number(value.slDistance)}) = 1 : ${number(value.riskRewardRatio)}`],
  ] : [];
  return <Card variant="hud" className="overflow-hidden rounded-2xl border border-line bg-panel" aria-labelledby="lot-result-title" data-testid="lot-result">
    <div className="border-b border-line px-5 py-5"><h2 id="lot-result-title" className="text-sm font-semibold">{t('lotCalculator.resultTitle')}</h2></div>
    <div className="p-5">
      {!value && <EmptyState title={t('lotCalculator.resultEmpty')} />}
      {value && input && <>
        <div className="flex items-start justify-between gap-4"><div><p className="text-xs text-muted">{t('lotCalculator.lotSize')}</p><p data-testid="lot-size" className="mt-1 break-all text-[42px] font-semibold leading-tight tracking-tight text-accent tabular-nums">{number(value.lotSize)} <span className="text-sm font-normal text-muted">{t('lotCalculator.lots')}</span></p></div><StatusPill data-testid="lot-direction" tone={value.direction === 'buy' ? 'profit' : 'loss'}>{t(`lotCalculator.${value.direction}`)}</StatusPill></div>
        {!value.canTrade && <p role="alert" data-testid="lot-below-minimum" className="mt-4 rounded-lg border border-warning/20 bg-warning/5 p-3 text-xs leading-5 text-warning">{t('lotCalculator.belowMinimum', { minimumRisk: money(value.minimumLotRisk), budget: money(value.riskBudget) })}</p>}
        <dl className="mt-6 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-line pt-5">
          {([
            ['slDistance', `${number(value.slDistance)} ${t('lotCalculator.pips')}`, 'lot-sl-distance'],
            ['tpDistance', `${number(value.tpDistance)} ${t('lotCalculator.pips')}`, 'lot-tp-distance'],
            ['pipValueAccount', `${number(value.pipValueInAccountCurrency)} ${input.accountCurrency}`, 'lot-pip-value'],
            ['riskBudget', money(value.riskBudget), 'lot-risk-budget'],
            ['actualRisk', money(value.moneyAtRisk), 'lot-actual-risk'],
            ['potentialProfit', money(value.potentialProfit), 'lot-profit'],
            ['riskReward', `1 : ${number(value.riskRewardRatio, 4)}`, 'lot-rr'],
            ['units', number(value.units), 'lot-units'],
          ] as const).map(([label, text, testId]) => <div key={label}><dt className="text-[11px] leading-5 text-muted">{t(`lotCalculator.${label}`)}</dt><dd data-testid={testId} className="mt-1 break-words text-sm font-medium tabular-nums">{text}</dd></div>)}
        </dl>
        <p className="mt-5 text-[11px] leading-5 text-muted">{t('lotCalculator.roundingNote')}</p>
        <div className="mt-6 border-t border-line pt-5"><h3 className="text-xs font-semibold">{t('lotCalculator.breakdownTitle')}</h3><ol className="mt-4 space-y-4 rounded-xl border border-line bg-canvas/65 p-4 font-mono" data-testid="lot-breakdown">{calculations.map(([label, formula], index) => <li key={label} className="flex gap-3"><span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-foreground/5 text-[10px] text-muted">{index + 1}</span><div className="min-w-0"><p className="text-[11px] text-muted">{t(`lotCalculator.${label}`)}</p><p className="mt-1 break-words text-xs leading-5 tabular-nums">{formula}</p></div></li>)}</ol></div>
      </>}
      <p className="mt-5 border-t border-line pt-4 text-[11px] leading-5 text-muted">{t('lotCalculator.costsNote')}</p>
    </div>
  </Card>;
}
