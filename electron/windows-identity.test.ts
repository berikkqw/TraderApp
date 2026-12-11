import { describe, expect, it } from 'vitest';
import { windowsIdentity } from './windows-identity.js';

describe('Windows notification identities', () => {
  it('keeps installed, development and isolated shell registrations distinct', () => {
    const identities = [windowsIdentity(true, false), windowsIdentity(false, false), windowsIdentity(true, true)];
    for (const field of ['name', 'id', 'clsid'] as const) {
      expect(new Set(identities.map(identity => identity[field])).size).toBe(3);
    }
    expect(identities[0].name).toBe('TraderApp');
    expect(identities[0].id).toBe('com.traderapp.desktop');
  });
  it('isolates both source and packaged smoke tests from the installed registration', () => {
    expect(windowsIdentity(false, true)).toEqual(windowsIdentity(true, true));
  });
});
