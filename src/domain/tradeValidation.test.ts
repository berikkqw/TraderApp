import { describe, expect, it } from 'vitest';
import type { LotCalculation } from '../../shared/lotCalculator.js';
import { defaultDisciplineSettings, type TradeValidationInput } from '../../shared/tradePlans.js';
import { validateTradePlan } from './tradeValidation.js';

const calculation: LotCalculation = {
  direction: 'buy', balance: 10000, riskBudget: 100, riskPercent: 1,
  slDistance: 10, tpDistance: 20, pipValueInAccountCurrency: 10, conversionRate: 1,
  riskPerLot: 100, rawLots: 1, lotSize: 1, units: 100000, moneyAtRisk: 100,
  potentialProfit: 200, riskRewardRatio: 2, unusedRisk: 0, minimumLotRisk: 1,
  canTrade: true, warnings: [],
};
const input: TradeValidationInput = {
  requiredRuleIds: ['risk', 'entry'], checkedRuleIds: ['entry', 'risk'],
  setup: 'Breakout and retest', hasScreenshot: true, calculation,
  riskPercent: 1, settings: defaultDisciplineSettings,
  dailyPlan: { maxTrades: 3, maxLossMinor: 20000 }, tradesToday: 1, realizedPnlMinor: -5000,
};

describe('validateTradePlan', () => {
  it('accepts complete evidence at the exact minimum RR and maximum risk', () => {
    expect(validateTradePlan(input)).toEqual([]);
  });

  it('requires a daily plan before trading', () => {
    expect(validateTradePlan({ ...input, dailyPlan: null })).toEqual(['DAILY_PLAN_REQUIRED']);
  });

  it('requires every mandatory rule and ignores the order of checked IDs', () => {
    expect(validateTradePlan({ ...input, checkedRuleIds: ['entry', 'unrelated'] })).toEqual(['REQUIRED_RULES']);
    expect(validateTradePlan({ ...input, checkedRuleIds: ['entry', 'risk', 'optional'] })).toEqual([]);
    expect(validateTradePlan({ ...input, requiredRuleIds: [], checkedRuleIds: [] })).toEqual([]);
  });

  it.each(['', ' \n\t '])('rejects empty setup text %j', (setup) => {
    expect(validateTradePlan({ ...input, setup })).toEqual(['SETUP_REQUIRED']);
  });

  it('requires a verified screenshot attachment', () => {
    expect(validateTradePlan({ ...input, hasScreenshot: false })).toEqual(['SCREENSHOT_REQUIRED']);
  });

  it('rejects missing calculator output', () => {
    expect(validateTradePlan({ ...input, calculation: null })).toEqual(['CALCULATION_INVALID']);
  });

  it('rejects an otherwise valid below-minimum-lot calculation', () => {
    expect(validateTradePlan({ ...input, calculation: {
      ...calculation, rawLots: 0.005, lotSize: 0, units: 0, moneyAtRisk: 0, potentialProfit: 0,
      unusedRisk: 100, minimumLotRisk: 200, canTrade: false, warnings: ['BELOW_MIN_LOT'],
    } })).toEqual(['BELOW_MIN_LOT']);
  });

  it('rejects RR below the threshold and requested risk above the cap', () => {
    expect(validateTradePlan({ ...input, calculation: { ...calculation, riskRewardRatio: 1.99 } })).toEqual(['MIN_RR']);
    expect(validateTradePlan({ ...input, riskPercent: 1.0001 })).toEqual(['MAX_RISK']);
    expect(validateTradePlan({ ...input, calculation: { ...calculation, riskPercent: 1.1 } })).toEqual(['MAX_RISK']);
  });

  it('does not allow lot rounding to disguise a requested risk above the maximum', () => {
    expect(validateTradePlan({ ...input, riskPercent: 1.5, calculation: { ...calculation, moneyAtRisk: 50 } })).toEqual(['MAX_RISK']);
  });

  it('blocks once the daily trade count reaches its maximum', () => {
    expect(validateTradePlan({ ...input, tradesToday: 2 })).toEqual([]);
    expect(validateTradePlan({ ...input, tradesToday: 3 })).toEqual(['DAILY_TRADE_LIMIT']);
    expect(validateTradePlan({ ...input, tradesToday: 4 })).toEqual(['DAILY_TRADE_LIMIT']);
    expect(validateTradePlan({ ...input, dailyPlan: { maxTrades: 0, maxLossMinor: 20000 }, tradesToday: 0 })).toEqual(['DAILY_TRADE_LIMIT']);
  });

  it('blocks at the realized net daily loss cap without counting projected risk', () => {
    expect(validateTradePlan({ ...input, realizedPnlMinor: -19999 })).toEqual([]);
    expect(validateTradePlan({ ...input, realizedPnlMinor: -20000 })).toEqual(['DAILY_LOSS_LIMIT']);
    expect(validateTradePlan({ ...input, realizedPnlMinor: -20001 })).toEqual(['DAILY_LOSS_LIMIT']);
    expect(validateTradePlan({ ...input, realizedPnlMinor: 50000 })).toEqual([]);
  });

  it('collects all independent blockers in deterministic order', () => {
    expect(validateTradePlan({
      ...input, checkedRuleIds: [], setup: '', hasScreenshot: false,
      calculation: { ...calculation, riskRewardRatio: 1 }, riskPercent: 2,
      tradesToday: 3, realizedPnlMinor: -20000,
    })).toEqual(['REQUIRED_RULES', 'SETUP_REQUIRED', 'SCREENSHOT_REQUIRED', 'MIN_RR', 'MAX_RISK', 'DAILY_LOSS_LIMIT', 'DAILY_TRADE_LIMIT']);
  });

  it.each([NaN, Infinity, -Infinity, 0, -1])('fails closed for invalid requested risk %s', (riskPercent) => {
    expect(validateTradePlan({ ...input, riskPercent })).toContain('MAX_RISK');
  });

  it.each([NaN, Infinity, -1, 0])('fails closed for invalid risk settings %s', (value) => {
    expect(validateTradePlan({ ...input, settings: { ...input.settings, maxRiskPercent: value } })).toContain('MAX_RISK');
    expect(validateTradePlan({ ...input, settings: { ...input.settings, minRiskReward: value } })).toContain('MIN_RR');
  });

  it.each(['moneyAtRisk', 'riskRewardRatio', 'riskPercent', 'lotSize', 'potentialProfit', 'riskPerLot', 'conversionRate', 'balance'] as const)(
    'rejects nonfinite calculator field %s', (field) => {
      expect(validateTradePlan({ ...input, calculation: { ...calculation, [field]: Infinity } })).toContain('CALCULATION_INVALID');
    },
  );

  it('rejects inconsistent calculator outputs that claim an affordable trade', () => {
    expect(validateTradePlan({ ...input, calculation: { ...calculation, moneyAtRisk: 101 } })).toContain('CALCULATION_INVALID');
    expect(validateTradePlan({ ...input, calculation: { ...calculation, canTrade: true, lotSize: 0 } })).toContain('CALCULATION_INVALID');
    expect(validateTradePlan({ ...input, calculation: { ...calculation, riskBudget: 10001 } })).toContain('CALCULATION_INVALID');
  });

  it.each([NaN, Infinity, -1, 1.5, Number.MAX_SAFE_INTEGER + 1])('rejects corrupt daily trade counts %s', (tradesToday) => {
    expect(validateTradePlan({ ...input, tradesToday })).toContain('DAILY_TRADE_LIMIT');
  });

  it.each([NaN, Infinity, 0.5, Number.MAX_SAFE_INTEGER + 1])('rejects corrupt realized money %s', (realizedPnlMinor) => {
    expect(validateTradePlan({ ...input, realizedPnlMinor })).toContain('DAILY_LOSS_LIMIT');
  });

  it.each([0, -1, NaN, Infinity, 0.5])('rejects invalid daily loss caps %s', (maxLossMinor) => {
    expect(validateTradePlan({ ...input, dailyPlan: { maxTrades: 3, maxLossMinor } })).toContain('DAILY_LOSS_LIMIT');
  });

  it('returns blockers instead of throwing on missing runtime input', () => {
    expect(validateTradePlan(undefined as unknown as TradeValidationInput)).toEqual([
      'DAILY_PLAN_REQUIRED', 'REQUIRED_RULES', 'SETUP_REQUIRED', 'SCREENSHOT_REQUIRED', 'CALCULATION_INVALID', 'MIN_RR', 'MAX_RISK',
    ]);
  });

  it('does not mutate frozen input', () => {
    expect(validateTradePlan(Object.freeze({ ...input, calculation: Object.freeze(calculation),
      requiredRuleIds: Object.freeze([...input.requiredRuleIds]), checkedRuleIds: Object.freeze([...input.checkedRuleIds]),
      settings: Object.freeze({ ...input.settings }), dailyPlan: Object.freeze({ ...input.dailyPlan! }),
    }))).toEqual([]);
  });
});
