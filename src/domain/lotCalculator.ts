import { currencies } from '../../shared/accounts.js';
import type { LotCalculation, LotCalculatorError, LotCalculatorInput, LotCalculatorResult } from '../../shared/lotCalculator.js';

/** Exact decimal arithmetic for risk sizing. No price or lot arithmetic uses
 * floating point until the final values are prepared for display. */
import { fraction, decimal, subtract, multiply, divide, compare, absolute, positive, numeric } from './decimalFractions.js';

/** The conversion rate is account-currency units for ONE pip-value currency unit.
 * All rounding is downward to a whole number of lot steps. No lot is returned
 * when the minimum allowed volume would exceed the requested risk budget. */
export function calculateLotSize(input: LotCalculatorInput): LotCalculatorResult {
  const errors: LotCalculatorError[] = [];
  const error = (code: LotCalculatorError['code'], field: LotCalculatorError['field']) => errors.push({ code, field });
  const balance = decimal(input?.balance);
  const risk = decimal(input?.risk?.value);
  const entry = decimal(input?.entry);
  const stopLoss = decimal(input?.stopLoss);
  const takeProfit = decimal(input?.takeProfit);
  if (!positive(balance)) error('INVALID_BALANCE', 'balance');
  const mode = input?.risk?.mode;
  if (!positive(risk) || (mode !== 'percent' && mode !== 'amount') || (mode === 'percent' && positive(risk) && compare(risk, fraction(100n)) > 0)) error('INVALID_RISK', 'risk');
  if (!positive(entry)) error('INVALID_ENTRY', 'entry');
  if (!positive(stopLoss)) error('INVALID_STOP_LOSS', 'stopLoss');
  if (!positive(takeProfit)) error('INVALID_TAKE_PROFIT', 'takeProfit');

  const accountCurrency = input?.accountCurrency;
  const spec = input?.instrument;
  const validCurrency = (value: unknown) => typeof value === 'string' && (currencies as readonly string[]).includes(value);
  if (!validCurrency(accountCurrency)) error('INVALID_CURRENCY', 'currency');
  if (spec && (!validCurrency(spec.quoteCurrency) || !validCurrency(spec.pipValueCurrency))) error('INVALID_CURRENCY', 'instrument');
  const requiredSpecs = [spec?.contractSize, spec?.pipSize, spec?.pipValue, spec?.minLot, spec?.lotStep];
  const contractSize = decimal(spec?.contractSize), pipSize = decimal(spec?.pipSize), pipValue = decimal(spec?.pipValue);
  const minLot = decimal(spec?.minLot), lotStep = decimal(spec?.lotStep);
  if (!spec || requiredSpecs.some(value => value === null || value === undefined)) error('INCOMPLETE_SPECS', 'instrument');
  else if (![contractSize, pipSize, pipValue, minLot, lotStep].every(positive)
    || typeof spec.symbol !== 'string' || !spec.symbol.trim()
    || !['forex', 'metal', 'index', 'crypto'].includes(spec.assetClass)) error('INVALID_SPECS', 'instrument');

  const requestedDirection = input?.direction ?? 'auto';
  if (!['auto', 'buy', 'sell'].includes(requestedDirection)) error('INVALID_DIRECTION', 'direction');
  let direction: 'buy' | 'sell' = requestedDirection === 'sell' ? 'sell' : 'buy';
  if (positive(entry) && positive(stopLoss)) {
    const stopSide = compare(stopLoss, entry);
    if (stopSide === 0) error('ZERO_SL_DISTANCE', 'stopLoss');
    else {
      const inferred = stopSide < 0 ? 'buy' : 'sell';
      if (requestedDirection === 'auto') direction = inferred;
      else if (requestedDirection !== inferred) error('SL_WRONG_SIDE', 'stopLoss');
    }
  }
  if (positive(entry) && positive(takeProfit)) {
    const takeProfitSide = compare(takeProfit, entry);
    if ((direction === 'buy' && takeProfitSide <= 0) || (direction === 'sell' && takeProfitSide >= 0)) error('TP_WRONG_SIDE', 'takeProfit');
  }

  let conversion = fraction(1n);
  if (spec && validCurrency(accountCurrency) && validCurrency(spec.pipValueCurrency) && spec.pipValueCurrency !== accountCurrency) {
    if (input.conversionRate === undefined || input.conversionRate === null || input.conversionRate === '') error('CONVERSION_REQUIRED', 'conversionRate');
    else {
      const provided = decimal(input.conversionRate);
      if (!positive(provided)) error('INVALID_CONVERSION', 'conversionRate');
      else conversion = provided;
    }
  }
  if (positive(balance) && positive(risk) && mode === 'amount' && compare(risk, balance) > 0) error('RISK_EXCEEDS_BALANCE', 'risk');
  if (errors.length) return { ok: false, errors };

  // The validation above establishes every positive input before any division.
  if (!positive(balance) || !positive(risk) || !positive(entry) || !positive(stopLoss) || !positive(takeProfit)
    || !positive(contractSize) || !positive(pipSize) || !positive(pipValue) || !positive(minLot) || !positive(lotStep)) {
    return { ok: false, errors: [{ code: 'INVALID_SPECS', field: 'instrument' }] };
  }
  try {
    const riskBudget = mode === 'percent' ? divide(multiply(balance, risk), fraction(100n)) : risk;
    const slDistance = absolute(subtract(entry, stopLoss));
    const tpDistance = absolute(subtract(takeProfit, entry));
    const convertedPipValue = multiply(pipValue, conversion);
    const slPips = divide(slDistance, pipSize);
    const tpPips = divide(tpDistance, pipSize);
    const riskPerLot = multiply(slPips, convertedPipValue);
    const rawLots = divide(riskBudget, riskPerLot);
    const stepCount = divide(rawLots, lotStep);
    const roundedLots = multiply(fraction(stepCount.numerator / stepCount.denominator), lotStep);
    const canTrade = compare(roundedLots, minLot) >= 0;
    const minSteps = divide(minLot, lotStep);
    const minimumTradableLot = multiply(fraction((minSteps.numerator + minSteps.denominator - 1n) / minSteps.denominator), lotStep);
    const lotSize = canTrade ? roundedLots : fraction(0n);
    const numericLotSize = numeric(lotSize);
    const representedLotSize = decimal(numericLotSize);
    // Consumers submit a JS number. Its decimal representation must preserve
    // the exact rounded volume; otherwise conversion could move it off the
    // broker's step grid or even round it above the requested risk budget.
    if (!representedLotSize || compare(representedLotSize, lotSize) !== 0) throw new Error('Lot size cannot be represented safely');
    const moneyAtRisk = multiply(lotSize, riskPerLot);
    const potentialProfit = multiply(multiply(divide(tpDistance, pipSize), convertedPipValue), lotSize);
    const value: LotCalculation = {
      direction,
      balance: numeric(balance),
      riskBudget: numeric(riskBudget),
      riskPercent: numeric(divide(multiply(riskBudget, fraction(100n)), balance)),
      slDistance: numeric(slPips),
      tpDistance: numeric(tpPips),
      pipValueInAccountCurrency: numeric(convertedPipValue),
      conversionRate: numeric(conversion),
      riskPerLot: numeric(riskPerLot),
      rawLots: numeric(rawLots),
      lotSize: numericLotSize,
      units: numeric(multiply(lotSize, contractSize)),
      moneyAtRisk: numeric(moneyAtRisk),
      potentialProfit: numeric(potentialProfit),
      riskRewardRatio: numeric(divide(tpDistance, slDistance)),
      unusedRisk: numeric(subtract(riskBudget, moneyAtRisk)),
      minimumLotRisk: numeric(multiply(minimumTradableLot, riskPerLot)),
      canTrade,
      warnings: canTrade ? [] : ['BELOW_MIN_LOT'],
    };
    return { ok: true, value };
  } catch {
    return { ok: false, errors: [{ code: 'NUMERIC_RANGE', field: 'instrument' }] };
  }
}
