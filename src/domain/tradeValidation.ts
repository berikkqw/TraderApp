import type { LotCalculation } from '../../shared/lotCalculator.js';
import type { TradeValidationInput, ValidationCode } from '../../shared/tradePlans.js';

function positive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
function nonnegative(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
function validCalculation(value: LotCalculation): boolean {
  return !!value && typeof value === 'object'
    && (value.direction === 'buy' || value.direction === 'sell')
    && typeof value.canTrade === 'boolean'
    && [value.balance, value.riskBudget, value.riskPercent, value.slDistance, value.tpDistance,
      value.pipValueInAccountCurrency, value.conversionRate, value.riskPerLot, value.rawLots,
      value.riskRewardRatio, value.minimumLotRisk].every(positive)
    && [value.lotSize, value.units, value.moneyAtRisk, value.potentialProfit, value.unusedRisk].every(nonnegative)
    && value.riskPercent <= 100 && value.riskBudget <= value.balance && value.moneyAtRisk <= value.riskBudget
    && (!value.canTrade || (value.lotSize > 0 && value.moneyAtRisk > 0 && value.potentialProfit > 0));
}

/** Every returned issue blocks creating a planned trade; there is no override path. */
export function validateTradePlan(input: TradeValidationInput): ValidationCode[] {
  const issues: ValidationCode[] = [];
  const dailyPlan = input?.dailyPlan;
  if (!dailyPlan) issues.push('DAILY_PLAN_REQUIRED');

  const required = input?.requiredRuleIds, checked = input?.checkedRuleIds;
  if (!Array.isArray(required) || !Array.isArray(checked)
    || required.some(id => typeof id !== 'string' || !id.trim() || !checked.includes(id))
    || checked.some(id => typeof id !== 'string' || !id.trim())) issues.push('REQUIRED_RULES');
  if (typeof input?.setup !== 'string' || !input.setup.trim()) issues.push('SETUP_REQUIRED');
  if (input?.hasScreenshot !== true) issues.push('SCREENSHOT_REQUIRED');

  const calculation = input?.calculation;
  if (!calculation || !validCalculation(calculation)) issues.push('CALCULATION_INVALID');
  if (calculation && (calculation.canTrade === false || calculation.lotSize === 0)) issues.push('BELOW_MIN_LOT');
  const minimumRR = input?.settings?.minRiskReward;
  if (!positive(minimumRR) || (calculation && (!positive(calculation.riskRewardRatio) || calculation.riskRewardRatio < minimumRR))) issues.push('MIN_RR');
  const maximumRisk = input?.settings?.maxRiskPercent;
  if (!positive(maximumRisk) || maximumRisk > 100 || !positive(input?.riskPercent)
    || input.riskPercent > maximumRisk || input.riskPercent > 100
    || (calculation && (!positive(calculation.riskPercent) || calculation.riskPercent > maximumRisk))) issues.push('MAX_RISK');

  if (dailyPlan) {
    if (!Number.isSafeInteger(dailyPlan.maxLossMinor) || dailyPlan.maxLossMinor <= 0
      || !Number.isSafeInteger(input.realizedPnlMinor)
      || input.realizedPnlMinor <= -dailyPlan.maxLossMinor) issues.push('DAILY_LOSS_LIMIT');
    if (!Number.isSafeInteger(dailyPlan.maxTrades) || dailyPlan.maxTrades < 0
      || !Number.isSafeInteger(input.tradesToday) || input.tradesToday < 0
      || input.tradesToday >= dailyPlan.maxTrades) issues.push('DAILY_TRADE_LIMIT');
  }
  return issues;
}
