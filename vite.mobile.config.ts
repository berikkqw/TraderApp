import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
export default defineConfig(({mode}) => ({
  root: 'mobile', base: './', publicDir: 'public',
  define: { 'import.meta.env.VITE_APP_VERSION': JSON.stringify(JSON.parse(readFileSync('package.json', 'utf8')).version) },
  plugins: [react(), {
    name: 'mobile-offline-shell',
    generateBundle(_options, bundle) {
      if (mode === 'native') return;
      const assets = ['index.html', 'manifest.webmanifest', 'icon.png', ...Object.keys(bundle).filter(name => name !== 'index.html')];
      const version = 'traderapp-mobile-' + Date.now();
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
const CACHE=${JSON.stringify(version)},FILES=${JSON.stringify(assets)};
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES))));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith('traderapp-mobile-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{const url=new URL(event.request.url);if(event.request.method!=='GET'||url.origin!==self.location.origin)return;if(event.request.mode==='navigate'){event.respondWith(fetch(event.request).catch(()=>caches.match(new URL('index.html',self.registration.scope)).then(r=>r||Response.error())));return;}event.respondWith(caches.match(event.request,{ignoreVary:true}).then(cached=>cached||fetch(event.request)));});
` });
    },
  }],
  resolve: { alias: { '/src': resolve(process.cwd(), 'src') } },
  build: { outDir: mode === 'native' ? '../dist-native' : '../dist-mobile', emptyOutDir: true, assetsInlineLimit: 0 },
  server: { host: '127.0.0.1', port: 5174, strictPort: true },
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
}));


