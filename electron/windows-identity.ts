/** Separate shell identities prevent development/smoke runs replacing installed toast activation. */
export function windowsIdentity(packaged: boolean, isolated: boolean) {
  if (isolated) return { name: 'TraderApp Test', id: 'com.traderapp.desktop.test', clsid: '1ED303F4-67E3-4EBA-B5C3-C47E35113987' };
  if (!packaged) return { name: 'TraderApp Development', id: 'com.traderapp.desktop.dev', clsid: 'DBA9D655-C534-49B4-9247-E5C63B6F63A1' };
  return { name: 'TraderApp', id: 'com.traderapp.desktop', clsid: 'C2094F20-14B9-41DC-BD48-7BB9AD8C96F1' };
}
