const API = 'https://generativelanguage.googleapis.com/v1beta/interactions', MODEL = 'gemini-3.7-flash';
const QUESTION = `Watch this trading video from start to end and write complete notes so that another trader who never saw it could trade the strategy exactly.
Cover, in this order: the name and idea; markets, timeframes and sessions; every indicator or drawing with its settings; precise definitions (what counts as a swing, a zone, a break, a sweep and so on, in candles and prices); the step-by-step search on the chart; entry trigger; stop loss; take profit and management; risk rules; when not to trade; every chart example shown, with what is drawn on it and how it ended; claims about results exactly as stated.
Include on-screen text and numbers. Cite an MM:SS timestamp for each point. Say what is seen and what is only heard. If something needed is not shown or said, write that plainly instead of guessing. If this is not about trading, write only: NOT A TRADING VIDEO.`;

/** Google's video model watches a public YouTube video, as the /watch skill does. Only the link and the question are sent. */
export class VideoWatcher {
  constructor(private readonly key: () => string | null, private readonly request: typeof fetch = fetch) {}
  ready() { return !!this.key(); }
  async watch(url: string, signal: AbortSignal): Promise<{ title: string; notes: string }> {
    const key = this.key(); if (!key) throw new Error('GEMINI_FAILED');
    const [title, response] = await Promise.all([this.title(url, signal), this.request(API, {
      method: 'POST', redirect: 'error', headers: { 'content-type': 'application/json', 'x-goog-api-key': key }, signal: AbortSignal.any([signal, AbortSignal.timeout(10 * 60_000)]),
      body: JSON.stringify({ model: MODEL, input: [{ type: 'video', uri: url, processing: 'agentic' }, { type: 'text', text: QUESTION }] }),
    })]);
    if (!response.ok) throw new Error('GEMINI_FAILED');
    const data = await response.json() as { steps?: { type?: string; content?: { type?: string; text?: unknown }[] }[] };
    const notes = (data.steps ?? []).filter(s => s.type === 'model_output').flatMap(s => s.content ?? []).filter(c => c.type === 'text' && typeof c.text === 'string').map(c => c.text as string).join('\n').trim();
    if (notes.length < 20) throw new Error('GEMINI_FAILED');
    return { title, notes: notes.slice(0, 120_000) };
  }
  private async title(url: string, signal: AbortSignal): Promise<string> {
    try {
      const r = await this.request(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]) });
      const v = r.ok ? await r.json() as { title?: unknown } : null; return typeof v?.title === 'string' ? v.title.slice(0, 200) : '';
    } catch { return ''; }
  }
}
