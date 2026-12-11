import { verify } from 'node:crypto';
import { updateRepository, type UpdateManifest } from '../shared/appUpdates.js';
const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
export function newerVersion(next: string, current: string): boolean {
  if (!versionPattern.test(next) || !versionPattern.test(current)) return false;
  const a = next.split('.').map(Number), b = current.split('.').map(Number);
  for (let i=0;i<3;i++) { if (a[i]!==b[i]) return a[i]>b[i]; }
  return false;
}
/** TU1 domain separates update signatures from TA1 device licenses. */
export function verifyUpdateManifest(raw: string, publicKey: string): UpdateManifest {
  try {
    if (raw.length > 16384) throw new Error();
    const envelope = JSON.parse(raw) as { payload: string; signature: string };
    if (typeof envelope.payload !== 'string' || !/^[\w-]+$/.test(envelope.payload) || typeof envelope.signature !== 'string' || !/^[\w-]{86}$/.test(envelope.signature)) throw new Error();
    if (!verify(null, Buffer.from(`TU1.${envelope.payload}`), publicKey, Buffer.from(envelope.signature,'base64url'))) throw new Error();
    const m = JSON.parse(Buffer.from(envelope.payload,'base64url').toString('utf8')) as UpdateManifest;
    if (m.product !== 'com.traderapp.desktop' || m.platform !== 'win32-x64' || !versionPattern.test(m.version)
      || !Number.isSafeInteger(m.bytes) || m.bytes <= 0 || m.bytes > 512*1024*1024 || !/^[a-f0-9]{64}$/.test(m.sha256)
      || typeof m.publishedAt !== 'string' || !Number.isFinite(Date.parse(m.publishedAt))) throw new Error();
    const expected = `https://github.com/${updateRepository}/releases/download/v${m.version}/TraderApp-${m.version}-Windows-x64.zip`;
    if (m.url !== expected) throw new Error();
    return m;
  } catch { throw new Error('invalid'); }
}
