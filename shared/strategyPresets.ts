export const H1_M5_STRATEGY_ID = 'strategy:template:ict-smc-h1';
export const H1_M5_PROFILE = 'ict-smc-h1' as const;
export const H1_M5_NAME = 'ICT + SMC · H1 → M5';
export function signalModelLabel(strategyId: string, analyzerId: string): string {
  return strategyId === H1_M5_STRATEGY_ID ? 'ICT + SMC' : analyzerId === 'trend' ? 'TREND PULLBACK' : analyzerId.toUpperCase();
}
