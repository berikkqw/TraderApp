import { create } from 'zustand';
import { drawingId, sanitizeDrawings, sanitizeStyle, defaultStyle, toolDefs, type Drawing, type Style, type ToolId } from './model';

const local = {
  get<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) as T; } catch { return fallback; } },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Preferences only. */ } },
};
interface Book { list: Drawing[]; past: Drawing[][]; future: Drawing[][]; loaded: boolean }
const empty: Book = { list: [], past: [], future: [], loaded: false };
interface State {
  books: Record<string, Book>; error: boolean;
  favourites: ToolId[]; barPos: { x: number; y: number } | null;
  magnet: boolean; keep: boolean; hidden: boolean; locked: boolean;
  open(symbol: string): Promise<void>;
  /** Replaces a symbol's drawings and remembers the previous state for undo. */
  change(symbol: string, next: (list: Drawing[]) => Drawing[], remember?: boolean): void;
  undo(symbol: string): void; redo(symbol: string): void;
  star(tool: ToolId): void; moveBar(pos: { x: number; y: number } | null): void;
  toggle(key: 'magnet' | 'keep' | 'hidden' | 'locked'): void;
}
const loading = new Map<string, Promise<void>>();
const timers = new Map<string, number>();

export const useDrawingStore = create<State>((set, get) => {
  function save(symbol: string) {
    window.clearTimeout(timers.get(symbol));
    timers.set(symbol, window.setTimeout(() => {
      const list = get().books[symbol]?.list; if (!list) return;
      void window.desktop.invoke('mt5:drawings-save', { symbol, drawings: list as never }).then(r => set({ error: !r.ok })).catch(() => set({ error: true }));
    }, 250));
  }
  const put = (symbol: string, book: Book) => { set(s => ({ books: { ...s.books, [symbol]: book } })); save(symbol); };
  return {
    books: {}, error: false,
    favourites: local.get<ToolId[]>('charts.favourites', ['trend', 'hray', 'rect', 'fib', 'long', 'short', 'brush', 'path', 'text']).filter(id => toolDefs.has(id)),
    barPos: local.get<{ x: number; y: number } | null>('charts.favBar', null),
    magnet: local.get('charts.magnet', false), keep: local.get('charts.keep', false), hidden: false, locked: local.get('charts.locked', false),
    open(symbol) {
      if (get().books[symbol]?.loaded) return Promise.resolve();
      const running = loading.get(symbol); if (running) return running;
      const job = (async () => {
        let list: Drawing[] = [];
        try {
          const r = await window.desktop.invoke('mt5:drawings-load', { symbol });
          if (!r.ok) { set({ error: true }); return; }
          list = r.value === null ? await importOld(symbol) : sanitizeDrawings(r.value);
        } catch { set({ error: true }); return; }
        set(s => ({ books: { ...s.books, [symbol]: { ...empty, list, loaded: true } } }));
      })().finally(() => loading.delete(symbol));
      loading.set(symbol, job); return job;
    },
    change(symbol, next, remember = true) {
      const book = get().books[symbol]; if (!book?.loaded) return;
      const list = next(book.list); if (list === book.list) return;
      put(symbol, { ...book, list, past: remember ? [...book.past.slice(-59), book.list] : book.past, future: remember ? [] : book.future });
    },
    undo(symbol) { const b = get().books[symbol]; const last = b?.past[b.past.length - 1]; if (b && last) put(symbol, { ...b, list: last, past: b.past.slice(0, -1), future: [b.list, ...b.future] }); },
    redo(symbol) { const b = get().books[symbol]; const next = b?.future[0]; if (b && next) put(symbol, { ...b, list: next, past: [...b.past, b.list], future: b.future.slice(1) }); },
    star(tool) { const list = get().favourites, favourites = list.includes(tool) ? list.filter(t => t !== tool) : [...list, tool].slice(0, 24); local.set('charts.favourites', favourites); set({ favourites }); },
    moveBar(barPos) { local.set('charts.favBar', barPos); set({ barPos }); },
    toggle(key) { const value = !get()[key]; if (key !== 'hidden') local.set(`charts.${key}`, value); set({ [key]: value } as Pick<State, typeof key>); },
  };
});

/** Drawings made before 3.0 lived in the database: copy them once. */
async function importOld(symbol: string): Promise<Drawing[]> {
  const r = await window.desktop.invoke('chart:drawings-list', { provider: 'forex', symbol }).catch(() => null);
  if (!r?.ok) return [];
  const names = { horizontal: 'horizontal', trend: 'trend', rectangle: 'rect', text: 'text', fib: 'fib' } as const;
  return sanitizeDrawings(r.value.map(d => ({ id: drawingId(), tool: names[d.kind], points: d.points, style: { ...defaultStyle(names[d.kind]), color: d.color, fillColor: d.color, text: d.text, reverse: d.kind === 'fib' } })));
}

/** The user's own default look of a tool. */
export function toolStyle(tool: ToolId): Style { const saved = local.get<unknown>(`charts.style.${tool}`, null); return saved ? sanitizeStyle(tool, saved) : defaultStyle(tool); }
export function saveToolStyle(tool: ToolId, style: Style | null) {
  if (!style) { try { localStorage.removeItem(`charts.style.${tool}`); } catch { /* nothing stored */ } return; }
  local.set(`charts.style.${tool}`, { ...style, image: '', text: tool === 'emoji' ? style.text : '' });
}
export async function replaceClaudeDrawings(symbol: string, drawings: Drawing[]) {
  const store = useDrawingStore.getState(); await store.open(symbol);
  store.change(symbol, list => [...list.filter(d => d.by !== 'claude'), ...drawings]);
}
