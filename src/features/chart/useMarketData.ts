import { useEffect, useState } from 'react';
import { timeframeSeconds, type Candle, type ChartError, type MarketConnectionStatus, type MarketSelection } from '../../../shared/charts';
import { completedHistory, mergeClosedCandles } from '../../domain/closedCandles';
import { nextForexPoll } from '../../domain/forexPolling';

interface MarketState {
  selection: string;
  candles: Candle[];
  closedCandles: Candle[];
  loading: boolean;
  status: MarketConnectionStatus;
  error: ChartError | null;
}

/** The listener is installed before subscribing. A REST response never overwrites newer stream candles. */
export function useMarketData(selection: MarketSelection, retry: number, enabled = true) {
  const { provider, symbol, timeframe } = selection;
  const [settingsRevision, setSettingsRevision] = useState(0);
  useEffect(() => {
    if (provider !== 'forex') return;
    const changed = () => setSettingsRevision(value => value + 1);
    window.addEventListener('chart-settings-changed', changed);
    return () => window.removeEventListener('chart-settings-changed', changed);
  }, [provider]);
  const key = `${provider}:${symbol}:${timeframe}:${retry}:${enabled}:${settingsRevision}`;
  const [state, setState] = useState<MarketState>({ selection: key, candles: [], closedCandles: [], loading: true, status: 'connecting', error: null });
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let request = 0;
    let historyPending = false;
    let connectedOnce = false;
    let nextHistory = Infinity;
    let historyError: ChartError | null = null;
    let streamStatus: MarketConnectionStatus = 'connecting';
    let streamError: ChartError | null = null;
    const streamed = new Map<number, Candle>();
    const closedDuringRequest = new Map<number, Candle>();
    const subscriptionId = crypto.randomUUID();
    setState({ selection: key, candles: [], closedCandles: [], loading: true, status: 'connecting', error: null });

    async function history() {
      if (disposed || historyPending) return;
      const current = ++request;
      historyPending = true;
      streamed.clear();
      closedDuringRequest.clear();
      const to = Math.floor(Date.now() / 1000);
      const from = to - timeframeSeconds[timeframe] * 500;
      try {
        const result = await window.desktop.invoke('chart:history', { provider, symbol, timeframe, from, to });
        if (disposed || request !== current) return;
        historyError = result.ok ? null : result.error;
        nextHistory = provider === 'binance' && result.ok ? Infinity : nextForexPoll(Date.now(), timeframeSeconds[timeframe], historyError);
        if (!result.ok) { setState(previous => ({ ...previous, loading: false, status: 'error', error: result.error })); return; }
        const combined = new Map(result.value.map(candle => [candle.time, candle]));
        streamed.forEach((candle, time) => combined.set(time, candle));
        const completed = new Map(completedHistory(result.value, timeframeSeconds[timeframe], to).map(candle => [candle.time, candle]));
        closedDuringRequest.forEach((candle, time) => completed.set(time, candle));
        setState(previous => ({ ...previous, candles: [...combined.values()].sort((a, b) => a.time - b.time).slice(-1500),
          closedCandles: mergeClosedCandles(previous.closedCandles, [...completed.values()]),
          loading: false, status: provider === 'forex' ? 'live' : streamStatus, error: provider === 'forex' ? null : streamError }));
      } catch {
        historyError = 'CHART_FAILED';
        nextHistory = nextForexPoll(Date.now(), timeframeSeconds[timeframe], historyError);
        if (!disposed && current === request) setState(previous => ({ ...previous, loading: false, error: 'CHART_FAILED' }));
      } finally { if (current === request) historyPending = false; }
    }
    const stopListening = window.desktop.onChartEvent(message => {
      if (disposed || message.subscriptionId !== subscriptionId) return;
      const event = message.event;
      if (event.type === 'status') {
        streamStatus = event.status; streamError = event.error ?? null;
        setState(previous => ({ ...previous, status: historyError ? 'error' : event.status, error: historyError ?? streamError }));
        // Reconnect may have missed candles. Refresh and merge all subsequent stream updates.
        if (event.status === 'live') {
          if (connectedOnce && !historyError) void history();
          connectedOnce = true;
        }
      } else {
        streamed.set(event.candle.time, event.candle);
        if (streamed.size > 1500) streamed.delete(streamed.keys().next().value!);
        if (event.closed && historyPending) closedDuringRequest.set(event.candle.time, event.candle);
        setState(previous => {
          const next = new Map(previous.candles.map(candle => [candle.time, candle]));
          next.set(event.candle.time, event.candle);
          return { ...previous, candles: [...next.values()].sort((a, b) => a.time - b.time).slice(-1500),
            closedCandles: event.closed ? mergeClosedCandles(previous.closedCandles, [event.candle]) : previous.closedCandles };
        });
      }
    });
    void history();
    const poll = window.setInterval(() => { if (!historyPending && Date.now() >= nextHistory) void history(); }, 1000);
    if (provider !== 'forex') void window.desktop.invoke('chart:subscribe', { provider, symbol, timeframe, subscriptionId }).then(result => {
      if (disposed) { void window.desktop.invoke('chart:unsubscribe', { subscriptionId }).catch(() => undefined); return; }
      if (!result.ok) setState(previous => ({ ...previous, status: 'error', error: result.error }));
    }).catch(() => { if (!disposed) setState(previous => ({ ...previous, status: 'error', error: 'CHART_FAILED' })); });
    return () => {
      disposed = true;
      window.clearInterval(poll);
      request++;
      stopListening();
      void window.desktop.invoke('chart:unsubscribe', { subscriptionId }).catch(() => undefined);
    };
  }, [provider, symbol, timeframe, retry, key, enabled]);
  return state.selection === key ? state : { selection: key, candles: [], closedCandles: [], loading: true, status: 'connecting' as const, error: null };
}
