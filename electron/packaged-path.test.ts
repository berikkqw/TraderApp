import { describe, expect, it } from 'vitest';
import { unpackedResourcePath } from './packaged-path.js';

describe('external resource paths', () => {
  it('maps the packaged Python bridge to its physical unpacked file', () => {
    expect(unpackedResourcePath('C:\\Program Files\\TraderApp\\resources\\app.asar\\dist-electron\\electron\\mt5-bridge\\bridge.py'))
      .toBe('C:\\Program Files\\TraderApp\\resources\\app.asar.unpacked\\dist-electron\\electron\\mt5-bridge\\bridge.py');
  });
  it('supports slash-separated paths', () => {
    expect(unpackedResourcePath('/opt/resources/app.asar/dist-electron/electron/mt5-bridge/bridge.py'))
      .toBe('/opt/resources/app.asar.unpacked/dist-electron/electron/mt5-bridge/bridge.py');
  });
  it('leaves development and already-unpacked paths unchanged', () => {
    for (const path of ['C:\\TraderApp\\dist-electron\\electron\\mt5-bridge\\bridge.py', '/app.asar.unpacked/bridge.py', '/my-app.asar/bridge.py']) {
      expect(unpackedResourcePath(path)).toBe(path);
    }
  });
});
