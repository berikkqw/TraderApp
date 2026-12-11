import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChartDrawing, ChartDrawingInput, ChartDrawingKey, ChartError, DrawingPoint } from '../../../shared/charts';

const changeEvent = 'traderapp:drawings-changed';
export function useDrawings(key: ChartDrawingKey) {
  const { provider, symbol } = key;
  const [drawings, setDrawings] = useState<ChartDrawing[]>([]);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState<ChartError | null>(null);
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const mounted = useRef(true);
  const keyString = `${provider}:${symbol}`;
  const activeKey = useRef(keyString);
  const generation = useRef(0);
  if (activeKey.current !== keyString) { activeKey.current = keyString; generation.current++; }
  const activeGeneration = generation.current;
  const mutation = useRef(false);
  const refresh = useCallback(async (keepError: ChartError | null = null) => {
    const current = ++version.current;
    try {
      const result = await window.desktop.invoke('chart:drawings-list', { provider, symbol });
      if (!mounted.current || current !== version.current || activeKey.current !== `${provider}:${symbol}` || generation.current !== activeGeneration) return;
      if (result.ok) { setDrawings(result.value); setLoadedKey(`${provider}:${symbol}`); setError(keepError); } else setError(result.error);
    } catch { if (mounted.current && current === version.current && generation.current === activeGeneration) setError('CHART_FAILED'); }
  }, [provider, symbol, activeGeneration]);
  useEffect(() => {
    mounted.current = true; setDrawings([]); setBusy(false); mutation.current = false; void refresh();
    const changed = (event: Event) => {
      const detail = (event as CustomEvent<ChartDrawingKey>).detail;
      if (detail.provider === provider && detail.symbol === symbol) void refresh();
    };
    window.addEventListener(changeEvent, changed);
    return () => { mounted.current = false; version.current++; window.removeEventListener(changeEvent, changed); };
  }, [provider, symbol, refresh]);
  async function mutate(operation: () => Promise<{ ok: true; value: unknown } | { ok: false; error: ChartError }>) {
    if (mutation.current) return false;
    mutation.current = true;
    const operationKey = keyString;
    const operationGeneration = generation.current;
    setBusy(true); setError(null);
    try {
      const result = await operation();
      if (!result.ok) {
        if (mounted.current && activeKey.current === operationKey && generation.current === operationGeneration) {
          setError(result.error);
          if (result.error === 'DRAWING_CONFLICT' || result.error === 'DRAWING_NOT_FOUND') await refresh(result.error);
        }
        return false;
      }
      if (mounted.current && activeKey.current === operationKey && generation.current === operationGeneration) await refresh();
      window.dispatchEvent(new CustomEvent(changeEvent, { detail: { provider, symbol } }));
      return true;
    } catch { if (mounted.current && activeKey.current ===operationKey && generation.current === operationGeneration) setError('CHART_FAILED'); return false; }
    finally { if (mounted.current && activeKey.current === operationKey && generation.current === operationGeneration) { mutation.current = false; setBusy(false); } }
  }
  return {
    drawings: loadedKey === keyString ? drawings : [], error, busy, refresh,
    create: (input: ChartDrawingInput) => mutate(() => window.desktop.invoke('chart:drawings-create', input)),
    move: (drawing: ChartDrawing, points: DrawingPoint[]) => mutate(() => window.desktop.invoke('chart:drawings-update', {
      id: drawing.id, updatedAt: drawing.updatedAt, provider: drawing.provider, symbol: drawing.symbol,
      kind: drawing.kind, text: drawing.text, color: drawing.color, points,
    })),
    remove: (drawing: ChartDrawing) => mutate(() => window.desktop.invoke('chart:drawings-delete', { id: drawing.id, updatedAt: drawing.updatedAt })),
  };
}
