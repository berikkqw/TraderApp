import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { DRAWING_SYMBOL, MAX_DRAWINGS_BYTES, parseSavedDrawings, type SavedDrawing } from '../shared/mt5Drawings.js';

/** userData/chart-drawings/<SYMBOL>.json; writes are queued and atomic, so a crash never leaves half a file. */
export class DrawingFiles {
  private readonly dir: string;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(userData: string) { this.dir = path.join(userData, 'chart-drawings'); }
  private file(symbol: unknown) {
    if (typeof symbol !== 'string' || !DRAWING_SYMBOL.test(symbol)) throw new Error('VALIDATION_ERROR');
    // A prefix keeps Windows device names (CON, NUL…) from being used as file names.
    return path.join(this.dir, `s_${symbol.replace(/#/g, '~')}.json`);
  }
  /** null: nothing was ever saved for this symbol. */
  async load(symbol: unknown): Promise<SavedDrawing[] | null> {
    const file = this.file(symbol);
    await this.queue.catch(() => {});
    let text: string;
    try { text = await readFile(file, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null; throw e; }
    return parseSavedDrawings(JSON.parse(text));
  }
  save(symbol: unknown, drawings: unknown): Promise<true> {
    const file = this.file(symbol), text = JSON.stringify(parseSavedDrawings(drawings));
    if (Buffer.byteLength(text) > MAX_DRAWINGS_BYTES) throw new Error('VALIDATION_ERROR');
    const run = this.queue.catch(() => {}).then(async () => {
      await mkdir(this.dir, { recursive: true });
      const temp = `${file}.tmp`; await writeFile(temp, text, 'utf8'); await rename(temp, file);
      return true as const;
    });
    this.queue = run; return run;
  }
}
