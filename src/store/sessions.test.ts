import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultSessionSettings } from '../../shared/archive';
import { useSessionStore } from './sessions';

const invoke = vi.fn();
beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useSessionStore.setState({ settings: null });
});
afterEach(() => vi.unstubAllGlobals());

it('publishes saved hours immediately and ignores an older read finishing afterwards', async () => {
  let resolve!: (result: unknown) => void;
  invoke.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const pending = useSessionStore.getState().load();
  const saved = { ...defaultSessionSettings, utcOffsetMinutes: 345 };
  useSessionStore.getState().apply(saved);
  expect(useSessionStore.getState().settings).toEqual(saved);
  resolve({ ok: true, value: defaultSessionSettings });
  await pending;
  expect(useSessionStore.getState().settings).toEqual(saved);
});

it('clears a failed schedule read rather than pretending old hours are current', async () => {
  useSessionStore.getState().apply(defaultSessionSettings);
  invoke.mockRejectedValueOnce(new Error('offline'));
  await useSessionStore.getState().load();
  expect(useSessionStore.getState().settings).toBeNull();
});

it('accepts only the newest concurrent refresh', async () => {
  let resolve!: (result: unknown) => void;
  invoke.mockReturnValueOnce(new Promise(r => { resolve = r; }));
  const pending = useSessionStore.getState().load();
  const newer = { ...defaultSessionSettings, utcOffsetMinutes: 0 };
  invoke.mockResolvedValueOnce({ ok: true, value: newer });
  await useSessionStore.getState().load();
  resolve({ ok: true, value: defaultSessionSettings });
  await pending;
  expect(useSessionStore.getState().settings).toEqual(newer);
});
