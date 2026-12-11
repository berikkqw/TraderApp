import { useCallback, useEffect, useRef, useState } from 'react';
import { canonicalAnalysisValue, type AnalysisRunInput } from '../../../shared/analysisEngine.js';
import { AnalysisClient, emptyAnalysisClientState } from './analysisClient.js';

/** Equivalent content does not restart a replay on incidental renderer updates. */
export function useAnalysis(input: AnalysisRunInput | null) {
  const client = useRef<AnalysisClient | null>(null);
  if (!client.current) client.current = new AnalysisClient();
  const latestInput = useRef(input);
  latestInput.current = input;
  const key = input ? canonicalAnalysisValue(input) : null;
  const [snapshot, setSnapshot] = useState(() => ({ key: null as string | null, state: emptyAnalysisClientState() }));
  const [retryCount, setRetryCount] = useState(0);
  useEffect(() => {
    const current = client.current!;
    if (latestInput.current) current.run(latestInput.current, state => setSnapshot({ key, state }));
    else { current.dispose(); setSnapshot({ key: null, state: emptyAnalysisClientState() }); }
    return () => current.dispose();
  }, [key, retryCount]);
  const retry = useCallback(() => setRetryCount(count => count + 1), []);
  const cancel = useCallback(() => client.current?.cancel(), []);
  // Effects run after render: never expose the preceding instrument/options for
  // that intermediate frame, including its overlays and percentages.
  const state = snapshot.key === key ? snapshot.state : { ...emptyAnalysisClientState(),
    running: Boolean(input), progress: { completed: 0, total: input?.strategies.length ?? 0 } };
  return { ...state, retry, cancel };
}
