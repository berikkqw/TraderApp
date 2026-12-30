import { copyFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
const assets = new URL('../dist-electron/electron/assets/', import.meta.url);
await mkdir(assets, { recursive: true });
await copyFile(new URL('../build-resources/icon.ico', import.meta.url), new URL('icon.ico', assets));
const publicKey = new URL('../build-resources/license-public.pem', import.meta.url);
if (existsSync(publicKey)) await copyFile(publicKey, new URL('license-public.pem', assets));
else await rm(new URL('license-public.pem', assets), { force: true });
const output = new URL('../dist-electron/electron/mt5-bridge/', import.meta.url);
await mkdir(output, { recursive: true });
for (const name of ['bridge.py', 'requirements.txt']) {
  await copyFile(new URL(`../electron/mt5-bridge/${name}`, import.meta.url), new URL(name, output));
}
const voiceOutput = new URL('../dist-electron/electron/voice-bridge/', import.meta.url);
await rm(voiceOutput, { recursive: true, force: true }); // No files of the removed spoken voice stay in the package.
await mkdir(voiceOutput, { recursive: true });
for (const name of ['bridge.py', 'learn.py', 'requirements.txt']) {
  await copyFile(new URL(`../electron/voice-bridge/${name}`, import.meta.url), new URL(name, voiceOutput));
}

await copyFile(new URL('../electron/update-helper.ps1', import.meta.url), new URL('update-helper.ps1', assets));
