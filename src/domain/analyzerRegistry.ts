import { snapshotAnalyzerOptions, snapshotCandles, validateAnalysisResult } from './analysisPrimitives.js';
import type { AnalyzerOptions, Candle, StrategyAnalyzer } from './strategyAnalyzer.js';
import { ict2Analyzer } from './analyzers/ict2.js';
import { trendAnalyzer } from './analyzers/trend.js';
import { snrAnalyzer } from './analyzers/snr.js';
import { smcAnalyzer, ictAnalyzer } from './analyzers/smc.js';

/** Per-instance registration keeps tests and future workspaces independent. */
export class AnalyzerRegistry {
  private readonly analyzers = new Map<string, StrategyAnalyzer>();

  register(analyzer: StrategyAnalyzer): this {
    if (!analyzer || typeof analyzer !== 'object' || typeof analyzer.id !== 'string' || !/^[a-z][a-z0-9-]{0,79}$/.test(analyzer.id)
      || typeof analyzer.name !== 'string' || !analyzer.name.trim() || analyzer.name.length > 100
      || typeof analyzer.analyze !== 'function') throw new Error('VALIDATION_ERROR');
    if (this.analyzers.has(analyzer.id)) throw new Error('ANALYZER_ALREADY_REGISTERED');
    const id = analyzer.id, name = analyzer.name, analyze = analyzer.analyze.bind(analyzer);
    // Freeze the public registration and capture the function so later replacement
    // of a plugin's metadata/method cannot silently change the registry entry.
    const registration: StrategyAnalyzer = Object.freeze({
      id, name,
      analyze(candles: readonly Candle[], options?: AnalyzerOptions) {
        const snapshot = snapshotCandles(candles);
        return validateAnalysisResult(analyze(snapshot, snapshotAnalyzerOptions(options)), snapshot, id);
      },
    });
    this.analyzers.set(id, registration);
    return this;
  }

  get(id: string): StrategyAnalyzer {
    const analyzer = this.analyzers.get(id);
    if (!analyzer) throw new Error('ANALYZER_NOT_FOUND');
    return analyzer;
  }

  list(): { id: string; name: string }[] {
    return [...this.analyzers.values()].map(({ id, name }) => ({ id, name })).sort((a, b) => a.id.localeCompare(b.id));
  }

  analyze(id: string, candles: readonly Candle[], options?: AnalyzerOptions) {
    return this.get(id).analyze(candles, options);
  }
}

export function createAnalyzerRegistry(): AnalyzerRegistry {
  return new AnalyzerRegistry().register(snrAnalyzer).register(smcAnalyzer).register(ictAnalyzer).register(ict2Analyzer).register(trendAnalyzer);
}

export const analyzerRegistry = createAnalyzerRegistry();
