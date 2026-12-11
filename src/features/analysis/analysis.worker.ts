import { AnalysisModelCache, type AnalysisWorkerRequest, type AnalysisWorkerResponse } from '../../../shared/analysisEngine.js';
import { runMarketAnalysis } from '../../domain/marketAnalysis.js';

// A dedicated module worker has no database, broker bridge, or network access.
// The renderer terminates the worker to interrupt CPU-bound stale jobs.
const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<AnalysisWorkerRequest>) => void) | null;
  postMessage(message: AnalysisWorkerResponse): void;
};
scope.onmessage = ({ data }) => {
  const { jobId, input, cached } = data;
  try {
    const cache = new AnalysisModelCache();
    cache.seed(cached);
    const result = runMarketAnalysis(input, { cache, onProgress(completed, total, model) {
      scope.postMessage({ jobId, type: 'progress', progress: { completed, total }, cached: model });
    } });
    scope.postMessage({ jobId, type: 'result', result });
  } catch (error) {
    scope.postMessage({ jobId, type: 'error', error: error instanceof Error && error.message === 'VALIDATION_ERROR'
      ? 'VALIDATION_ERROR' : 'ANALYSIS_FAILED' });
  }
};
