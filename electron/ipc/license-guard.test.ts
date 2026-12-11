import { afterEach, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({ handle: vi.fn() }));
vi.mock('electron', () => ({ ipcMain: { handle: mock.handle } }));
import { handleIpc, setLicenseGuard } from './handle.js';
afterEach(() => { setLicenseGuard(() => true); mock.handle.mockClear(); });
it('blocks feature IPC in main while allowing license renewal, and always checks sender first', () => {
  const operation = vi.fn(() => []);
  handleIpc('accounts:list', () => true, operation);
  const feature = mock.handle.mock.calls[0][1] as (event: object, request?: unknown) => unknown;
  setLicenseGuard(() => false);
  expect(() => feature({})).toThrow('LICENSE_REQUIRED'); expect(operation).not.toHaveBeenCalled();
  handleIpc('license:copy-device', () => true, () => true);
  expect(mock.handle.mock.calls[1][1]({})).toBe(true);
  handleIpc('license:copy-device', () => false, () => true);
  expect(() => mock.handle.mock.calls[2][1]({})).toThrow('Untrusted IPC sender');
  setLicenseGuard(() => true); expect(feature({})).toEqual([]); expect(operation).toHaveBeenCalledOnce();
});
