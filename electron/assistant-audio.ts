import { MAX_RECORDING_BYTES, type TranscriptionRequest } from '../shared/assistantPersonalization.js';

export function parseRecording(raw: unknown): TranscriptionRequest {
  const v = raw as Partial<TranscriptionRequest> | null;
  if (!v || v.mimeType !== 'audio/webm' || !(v.audio instanceof Uint8Array)
    || v.audio.byteLength < 16 || v.audio.byteLength > MAX_RECORDING_BYTES
    || v.audio[0] !== 0x1a || v.audio[1] !== 0x45 || v.audio[2] !== 0xdf || v.audio[3] !== 0xa3) throw new Error('INVALID_REQUEST');
  return { audio: v.audio, mimeType: 'audio/webm' };
}
export async function boundedJson(response: Response, maxBytes = 512000): Promise<unknown> {
  if (!response.ok) { await response.body?.cancel(); throw new Error(response.status === 401 || response.status === 403 ? 'AUTH' : response.status === 429 ? 'RATE_LIMIT' : [400,404].includes(response.status) ? 'MODEL' : 'NETWORK'); }
  const reader = response.body?.getReader(); if (!reader) throw new Error('INVALID_RESPONSE');
  let size = 0; const chunks: Uint8Array[] = [];
  try { for (;;) { const c = await reader.read(); if (c.done) break; size += c.value.length; if (size > maxBytes) { await reader.cancel(); throw new Error('INVALID_RESPONSE'); } chunks.push(c.value); } }
  finally { reader.releaseLock(); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; } catch { throw new Error('INVALID_RESPONSE'); }
}
/** Both Electron permission hooks must agree; never grant camera/subframe access. */
export function allowAssistantMicrophone(enabled: boolean, sameContents: boolean, expectedUrl: string, request: { isMainFrame: boolean; requestingUrl?: string; mediaTypes?: string[]; mediaType?: string }): boolean {
  if (!enabled || !sameContents || !request.isMainFrame || !request.requestingUrl) return false;
  try {
    const actual = new URL(request.requestingUrl), expected = new URL(expectedUrl);
    if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) return false;
    return request.mediaType === 'audio' || (request.mediaTypes?.length === 1 && request.mediaTypes[0] === 'audio');
  } catch { return false; }
}
