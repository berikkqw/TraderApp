import { existsSync, readFileSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface Vault { available(): boolean; encrypt(text: string): Buffer; decrypt(data: Buffer): string }
/** The user's own Google key for Gemini video watching, encrypted by Windows; it never leaves the main process. */
export class CloudVoice {
  private key: string | null | undefined;
  constructor(private readonly file: string, private readonly vault: Vault) {}
  private read(): string | null {
    if (this.key !== undefined) return this.key;
    try { this.key = existsSync(this.file) && this.vault.available() ? this.vault.decrypt(readFileSync(this.file)) : null; } catch { this.key = null; }
    return this.key;
  }
  /** For other main-process features on the same Google key; never sent to the window. */
  apiKey() { return this.read(); }
  configured() { return !!this.read(); }
  /** An empty key removes the saved one. */
  async setKey(raw: unknown): Promise<{ configured: boolean }> {
    if (typeof raw !== 'string') throw new Error('VALIDATION_ERROR');
    const key = raw.trim();
    if (!key) { await rm(this.file, { force: true }); this.key = null; return { configured: false }; }
    if (!/^[A-Za-z0-9._-]{20,200}$/.test(key) || !this.vault.available()) throw new Error('VALIDATION_ERROR');
    await mkdir(path.dirname(this.file), { recursive: true });
    await writeFile(this.file, this.vault.encrypt(key)); this.key = key;
    return { configured: true };
  }
}
