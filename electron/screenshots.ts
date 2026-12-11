import { randomUUID } from 'node:crypto';
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ScreenshotAttachment } from '../shared/tradePlans.js';

const maximumBytes = 10 * 1024 * 1024;
const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
/** Only opaque IDs cross IPC. The main process decodes and normalizes picked images. */
export class ScreenshotStore {
  private readonly directory: string;
  constructor(userData: string, folder: 'trade-screenshots' | 'journal-attachments' = 'trade-screenshots') {
    if (!['trade-screenshots', 'journal-attachments'].includes(folder)) throw new Error('SCREENSHOT_INVALID');
    this.directory = path.join(userData, folder);
    mkdirSync(this.directory, { recursive: true });
    if (lstatSync(this.directory).isSymbolicLink()) throw new Error('SCREENSHOT_INVALID');
  }
  private file(id: unknown): string {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}\.png$/.test(id)) throw new Error('SCREENSHOT_INVALID');
    const file = path.join(this.directory, id);
    const stat = lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size < 24 || stat.size > maximumBytes
      || path.dirname(realpathSync(file)) !== realpathSync(this.directory)) throw new Error('SCREENSHOT_INVALID');
    return file;
  }
  valid = (id: string): boolean => {
    try { return readFileSync(this.file(id)).subarray(0, 8).equals(signature); } catch { return false; }
  };
  save(png: Buffer): ScreenshotAttachment {
    if (png.length < 24 || png.length > maximumBytes || !png.subarray(0, 8).equals(signature)) throw new Error('SCREENSHOT_INVALID');
    const id = `${randomUUID()}.png`;
    writeFileSync(path.join(this.directory, id), png, { flag: 'wx', mode: 0o600 });
    return { id, preview: `data:image/png;base64,${png.toString('base64')}` };
  }
  read(request: unknown): ScreenshotAttachment {
    try {
      if (!request || typeof request !== 'object' || Array.isArray(request) || Object.keys(request).length !== 1) throw new Error();
      const id = (request as { id: unknown }).id;
      const bytes = readFileSync(this.file(id));
      if (!bytes.subarray(0, 8).equals(signature)) throw new Error();
      return { id: id as string, preview: `data:image/png;base64,${bytes.toString('base64')}` };
    } catch { throw new Error('SCREENSHOT_INVALID'); }
  }
}
