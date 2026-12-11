import { beforeEach, describe, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ native: vi.fn(), write: vi.fn(), file: vi.fn(), share: vi.fn() }));
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: mocks.native } }));
vi.mock('@capacitor/clipboard', () => ({ Clipboard: { write: mocks.write } }));
vi.mock('@capacitor/filesystem', () => ({ Filesystem: { writeFile: mocks.file }, Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' } }));
vi.mock('@capacitor/share', () => ({ Share: { share: mocks.share } }));
vi.mock('./connection',()=>({desktopRequest:vi.fn().mockRejectedValue(new Error('Алдымен Баптаулар → Компьютерге қосылу'))}));
import { copyText, exportJournal, signalRequest } from './native';

describe('native integrations', () => {
  beforeEach(() => { vi.clearAllMocks(); mocks.native.mockReturnValue(true); });
  it('copies through the native clipboard', async () => {
    await copyText('123.45'); expect(mocks.write).toHaveBeenCalledWith({ string: '123.45' });
  });
  it('exports a UTF8 file and shares its native URI', async () => {
    mocks.file.mockResolvedValue({ uri: 'file:///cache/journal.json' });
    await exportJournal('{"trades":[]}');
    expect(mocks.file).toHaveBeenCalledWith(expect.objectContaining({ data: '{"trades":[]}', directory: 'CACHE', encoding: 'utf8' }));
    expect(mocks.share).toHaveBeenCalledWith(expect.objectContaining({ url: 'file:///cache/journal.json' }));
  });
  it('does not share a failed write', async () => {
    mocks.file.mockRejectedValue(new Error('disk full'));
    await expect(exportJournal('{}')).rejects.toThrow('disk full'); expect(mocks.share).not.toHaveBeenCalled();
  });
  it('blocks native bot requests before any network operation', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch');
    await expect(signalRequest('./api/control', { method: 'POST',body:'{"enabled":true}' })).rejects.toThrow('Компьютерге қосылу');
    expect(fetchMock).not.toHaveBeenCalled(); fetchMock.mockRestore();
  });
  it('preserves same-origin web requests', async () => {
    mocks.native.mockReturnValue(false);
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'));
    await signalRequest('./api/status', { method: 'GET' });
    expect(fetchMock).toHaveBeenCalledWith('./api/status', { method: 'GET' }); fetchMock.mockRestore();
  });
});

