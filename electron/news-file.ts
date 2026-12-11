import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import path from 'node:path';

/** Called only with a path selected in main's native dialog. */
export function readNewsCsvFile(filePath: string): string {
  if (path.extname(filePath).toLowerCase() !== '.csv') throw new Error('CSV_INVALID');
  let fd: number | undefined;
  try {
    fd = openSync(filePath, 'r');
    const stat = fstatSync(fd), maximum = 1024 * 1024;
    if (!stat.isFile()) throw new Error('CSV_INVALID');
    if (stat.size > maximum) throw new Error('CSV_TOO_LARGE');
    const data = Buffer.alloc(maximum + 1); let length = 0;
    while (length < data.length) { const count = readSync(fd, data, length, data.length - length, null); if (!count) break; length += count; }
    if (length > maximum) throw new Error('CSV_TOO_LARGE');
    return new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, length));
  } catch (error) {
    if (error instanceof Error && error.message === 'CSV_TOO_LARGE') throw error;
    // eslint-disable-next-line preserve-caught-error -- Do not expose local file paths or decoder diagnostics to IPC clients.
    throw new Error('CSV_INVALID');
  } finally { if (fd !== undefined) closeSync(fd); }
}
