import { AnalysisModelCache, analysisModelKey, type AnalysisProgress, type AnalysisRunInput,
  type AnalysisRunResult, type AnalysisWorkerRequest, type AnalysisWorkerResponse, type CachedAnalysisModel } from '../../../shared/analysisEngine.js';

export interface AnalysisClientState {
  result: AnalysisRunResult | null; running: boolean; progress: AnalysisProgress; error: string | null;
}
export interface AnalysisWorkerLike {
  onmessage: ((event: MessageEvent<AnalysisWorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
  onmessageerror: ((event: MessageEvent) => void) | null;
  postMessage(message: AnalysisWorkerRequest): void;
  terminate(): void;
}
export type AnalysisWorkerFactory = () => AnalysisWorkerLike;
export const emptyAnalysisClientState = (): AnalysisClientState => ({ result: null, running: false,
  progress: { completed: 0, total: 0 }, error: null });

/** Renderer-lifetime LRU survives worker cancellation and page navigation. */
const sharedCache = new AnalysisModelCache();
const defaultFactory: AnalysisWorkerFactory = () => new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' });

export class AnalysisClient {
  private sequence = 0;
  private worker: AnalysisWorkerLike | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private notify: ((state: AnalysisClientState) => void) | null = null;
  private state = emptyAnalysisClientState();
  constructor(private readonly factory = defaultFactory, private readonly cache = sharedCache, private readonly timeoutMs = 60_000) {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('VALIDATION_ERROR');
  }
  private stop(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    if (this.worker) {
      this.worker.onmessage = null; this.worker.onerror = null; this.worker.onmessageerror = null;
      this.worker.terminate(); this.worker = null;
    }
  }
  private update(state: AnalysisClientState): void { this.state = state; this.notify?.(state); }
  run(input: AnalysisRunInput, notify: (state: AnalysisClientState) => void): void {
    this.stop();
    const jobId = ++this.sequence;
    this.notify = notify;
    this.update({ result: null, running: true, progress: { completed: 0, total: input.strategies.length }, error: null });
    const fail = (error: string) => {
      if (jobId !== this.sequence || !this.state.running) return;
      this.stop(); this.update({ ...this.state, running: false, error });
    };
    try {
      const cached: CachedAnalysisModel[] = [];
      const keys = new Set<string>();
      for (const strategy of input.strategies) {
        const key = analysisModelKey(input, strategy);
        if (keys.has(key)) continue;
        keys.add(key);
        const model = this.cache.get(key);
        if (model) cached.push({ key, model });
      }
      const worker = this.factory();
      this.worker = worker;
      worker.onmessage = ({ data }) => {
        if (jobId !== this.sequence || this.worker !== worker || data.jobId !== jobId) return;
        if (data.type === 'progress') {
          // Only cache models requested by this job; a stale job never writes here.
          if (data.cached && keys.has(data.cached.key)) this.cache.set(data.cached.key, data.cached.model);
          this.update({ ...this.state, progress: data.progress });
        } else if (data.type === 'result') {
          this.stop();
          this.update({ result: data.result, running: false, progress: { completed: input.strategies.length,
            total: input.strategies.length }, error: null });
        } else if (data.type === 'error') fail(data.error);
      };
      worker.onerror = event => { event.preventDefault?.(); fail('WORKER_FAILED'); };
      worker.onmessageerror = () => fail('WORKER_FAILED');
      this.timer = setTimeout(() => fail('ANALYSIS_TIMEOUT'), this.timeoutMs);
      worker.postMessage({ jobId, input, cached });
    } catch { fail('WORKER_FAILED'); }
  }
  cancel(): void {
    ++this.sequence; this.stop();
    this.update({ ...emptyAnalysisClientState(), progress: { completed: 0, total: this.state.progress.total } });
  }
  /** Teardown never calls a React state setter after unmount. */
  dispose(): void { this.notify = null; ++this.sequence; this.stop(); }
}
