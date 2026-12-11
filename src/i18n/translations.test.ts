import { exchangeErrorCodes } from '../../shared/exchanges.js';
import { brokerErrorCodes } from '../../shared/mt5.js';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { createInstance } from 'i18next';
import { tradeSessions } from '../../shared/strategies.js';
import { ru, kk, en } from './resources';

function leaves(value: unknown, prefix = ''): Record<string, string> {
  if (typeof value === 'string') return { [prefix]: value };
  if (!value || typeof value !== 'object') throw new Error(`Invalid translation node: ${prefix}`);
  return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => Object.entries(leaves(item, prefix ? `${prefix}.${key}` : key))));
}
const dictionaries = { ru: leaves(ru), kk: leaves(kk), en: leaves(en) };
const root = new URL('../../', import.meta.url);
function source(path: string): ts.SourceFile {
  return ts.createSourceFile(path, readFileSync(new URL(path, root), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}
function stringUnion(path: string, name: string): string[] {
  const declaration = source(path).statements.find(node => ts.isTypeAliasDeclaration(node) && node.name.text === name);
  if (!declaration || !ts.isTypeAliasDeclaration(declaration) || !ts.isUnionTypeNode(declaration.type)) throw new Error(`Missing string union ${name}`);
  return declaration.type.types.map(node => {
    if (!ts.isLiteralTypeNode(node) || !ts.isStringLiteral(node.literal)) throw new Error(`Non-string member of ${name}`);
    return node.literal.text;
  });
}
function literalArguments(node: ts.Expression): string[] {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
  if (ts.isConditionalExpression(node)) return [...literalArguments(node.whenTrue), ...literalArguments(node.whenFalse)];
  return [];
}
function referencedLiteralKeys(): string[] {
  const files = ['src/features/SettingsPage.tsx', ...['accounts', 'archive', 'dailyPlan', 'journal', 'calendar', 'chart', 'analysis', 'dashboard', 'design'].flatMap(feature =>
    readdirSync(new URL(`src/features/${feature}/`, root)).filter(name => name.endsWith('.tsx')).map(name => `src/features/${feature}/${name}`))];
  const keys = new Set<string>();
  for (const file of files) {
    function visit(node: ts.Node): void {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't' && node.arguments[0]) {
        for (const key of literalArguments(node.arguments[0])) keys.add(key);
      }
      ts.forEachChild(node, visit);
    }
    visit(source(file));
  }
  return [...keys].sort();
}
function expectTranslated(keys: readonly string[]): void {
  for (const [language, dictionary] of Object.entries(dictionaries)) {
    const missing = keys.filter(key => !Object.hasOwn(dictionary, key) ? !Object.keys(dictionary).some(leaf => leaf.startsWith(`${key}.`) || leaf === `${key}_other`) : !dictionary[key]!.trim());
    expect(missing, `${language}: missing translation keys`).toEqual([]);
  }
}

describe('Russian and Kazakh translation coverage', () => {
  it('provides seven localized weekday labels in Monday-first order', async () => {
    for (const [language, catalog] of Object.entries({ ru, kk, en })) {
      expect(catalog.calendar.weekdays).toHaveLength(7);
      const instance = createInstance();
      await instance.init({ lng: language, fallbackLng: false, resources: { [language]: { translation: catalog } } });
      expect(instance.t('calendar.weekdays', { returnObjects: true })).toEqual(catalog.calendar.weekdays);
      expect(new Set(catalog.calendar.weekdays).size).toBe(7);
    }
  });
  it('has matching nonempty keys, locale-specific plural forms and interpolation variables', () => {
    const canonical = (key: string, dictionary: Record<string, string>) => {
      const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
      return Object.hasOwn(dictionary, `${base}_other`) ? base : key;
    };
    const canonicalKeys = (dictionary: Record<string, string>) => [...new Set(Object.keys(dictionary).map(key => canonical(key, dictionary)))].sort();
    expect(canonicalKeys(dictionaries.kk)).toEqual(canonicalKeys(dictionaries.ru));
    const variables = (text: string) => [...new Set([...text.matchAll(/{{\s*-?\s*([^},\s]+)[^}]*}}/g)].map(match => match[1]))].sort();
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      for (const [key, value] of Object.entries(dictionary)) {
        expect(value.trim(), `${language}: ${key}`).not.toBe('');
        const base = canonical(key, dictionary);
        const reference = dictionaries.ru[base] ?? dictionaries.ru[`${base}_other`];
        expect(variables(value), `${language} interpolation: ${key}`).toEqual(variables(reference!));
        if (base !== key) for (const category of new Intl.PluralRules(language).resolvedOptions().pluralCategories) {
          expect(dictionary[`${base}_${category}`], `${language} plural: ${base}_${category}`).toBeTypeOf('string');
        }
      }
    }
  });

  it('resolves literal UI keys, including conditional archive and daily-plan labels', () => {
    const keys = referencedLiteralKeys();
    expect(keys.length).toBeGreaterThan(150);
    expect(keys).toContain('archive.retired');
    expectTranslated(keys);
  });

  it('covers every shared error, validation, compliance, status and session variant', () => {
    for (const [language, dictionary] of Object.entries(dictionaries)) {
      const missing = brokerErrorCodes.filter(code => !dictionary[`broker.errors.${code}`]?.trim() && !dictionary[`brokerLogin.errors.${code}`]?.trim());
      expect(missing, `${language}: missing broker errors`).toEqual([]);
    }
    expectTranslated([
      ...exchangeErrorCodes.map(code => `accountHub.errors.${code}`),
      ...stringUnion('shared/archive.ts', 'ArchiveError').map(code => `archive.errors.${code}`),
      ...stringUnion('shared/charts.ts', 'ChartError').map(code => `chart.errors.${code}`),
      ...stringUnion('shared/charts.ts', 'MarketConnectionStatus').map(code => `chart.status.${code}`),
      ...stringUnion('shared/charts.ts', 'DrawingKind').map(code => `chart.tools.${code}`),
      ...stringUnion('shared/analysis.ts', 'AnalysisConfigError').map(code => `analysis.errors.${code}`),
      ...['low', 'medium', 'high'].map(value => `analysis.confidence.${value}`),
      ...['bullish', 'bearish', 'neutral'].map(value => `analysis.direction.${value}`),
      ...['strategy', 'signal', 'directionLabel', 'up', 'down', 'winRate', 'avgR'].map(value => `analysis.${value}`),
      ...['support', 'resistance', 'breakout', 'retest', 'bos', 'choch', 'structure_hh', 'structure_hl', 'structure_lh', 'structure_ll', 'equal_highs', 'equal_lows', 'liquidity_sweep_high', 'liquidity_sweep_low', 'fvg_bullish', 'fvg_bearish', 'order_block_bullish', 'order_block_bearish', 'premium', 'discount', 'equilibrium', 'killzone_asia', 'killzone_london', 'killzone_newYork'].map(value => `analysis.patterns.${value}`),
      ...stringUnion('shared/journalCalendar.ts', 'JournalCalendarError').map(code => `journalCalendarErrors.${code}`),
      ...stringUnion('shared/journalCalendar.ts', 'NewsImpact').map(impact => `calendar.impacts.${impact}`),
      ...stringUnion('shared/tradePlans.ts', 'PlanningError').map(code => `dailyPlan.errors.${code}`),
      ...stringUnion('shared/tradePlans.ts', 'ValidationCode').map(code => `dailyPlan.validation.${code}`),
      ...stringUnion('shared/tradePlans.ts', 'ComplianceFlag').map(code => `dailyPlan.flags.${code}`),
      ...stringUnion('shared/tradePlans.ts', 'TradeStatus').map(status => `dailyPlan.status.${status}`),
      ...tradeSessions.flatMap(session => [`archive.sessionValues.${session}`, `strategies.sessionNames.${session}`]),
      ...['auto', 'recorded'].map(value => `archive.sessionSource.${value}`),
      ...['manual', 'mt5', 'import', 'tradesTab', 'analyticsTab', 'win', 'loss', 'breakeven', 'noLosses', 'noMovement',
        'withMistakes', 'withoutMistakes', 'tradeCount', 'winRate', 'avgR', 'openedAt', 'closedAt', 'account', 'symbol',
        'direction', 'strategy', 'entry', 'sl', 'tp', 'exit', 'lots', 'pnl', 'rMultiple', 'session', 'mistakes',
        'actions', 'risk', 'ticket', 'originalChecks', 'postHocChecks', 'setup', 'notes', 'emotion'].map(key => `archive.${key}`),
    ]);
  });

  it.each(['ru', 'kk'] as const)('renders retired-tag messages and archive interpolation without a fallback in %s', async language => {
    const i18n = createInstance();
    await i18n.init({ lng: language, fallbackLng: false, resources: { ru: { translation: ru }, kk: { translation: kk } }, interpolation: { escapeValue: false } });
    for (const key of ['archive.retired', 'archive.errors.MISTAKE_RETIRED', 'archive.errors.STATS_OVERFLOW']) {
      expect(i18n.exists(key)).toBe(true);
      expect(i18n.t(key)).toBe(dictionaries[language][key]);
    }
    expect(i18n.t('archive.page', { page: 2, pages: 7 })).toContain('2');
    expect(i18n.t('archive.page', { page: 2, pages: 7 })).toContain('7');
    expect(i18n.t('archive.detailTitle', { symbol: 'EURUSD' })).toContain('EURUSD');
  });
});
