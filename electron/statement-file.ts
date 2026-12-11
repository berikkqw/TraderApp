import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import type { StatementFile } from './broker-service.js';

export async function readStatementFile(filePath: string): Promise<StatementFile> {
  const extension = path.extname(filePath).toLowerCase();
  if (!['.csv','.html','.htm'].includes(extension)) throw new Error('IMPORT_INVALID');
  const info = await stat(filePath);
  if (!info.isFile() || info.size > 10 * 1024 * 1024) throw new Error('IMPORT_TOO_LARGE');
  const buffer = await readFile(filePath);
  if (buffer.length > 10 * 1024 * 1024) throw new Error('IMPORT_TOO_LARGE');
  let content: string;
  if ((buffer[0] === 0xff && buffer[1] === 0xfe) || (buffer[1] === 0 && buffer[3] === 0)) content = new TextDecoder('utf-16le').decode(buffer);
  else if (buffer[0] === 0xfe && buffer[1] === 0xff) content = new TextDecoder('utf-16be').decode(buffer);
  else {
    try { content = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
    catch {
      if (/charset\s*=\s*["']?windows-1251/i.test(buffer.toString('latin1'))) content = new TextDecoder('windows-1251').decode(buffer);
      else throw new Error('IMPORT_INVALID');
    }
  }
  return { fileName: path.basename(filePath), content, format: extension === '.csv' ? 'csv' : 'html' };
}
