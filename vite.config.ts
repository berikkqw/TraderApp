import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss(), {
    name: 'development-csp',
    transformIndexHtml(html) {
      // React Fast Refresh injects an inline preamble in development only.
      return command === 'serve' ? html.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") : html;
    },
  }],
  base: './',
  // Local font subsets must stay files: production CSP intentionally disallows data: fonts.
  build: {
    assetsInlineLimit: 0,
    rolldownOptions: { output: { codeSplitting: { groups: [
      { name: 'locales', test: /[\\/]src[\\/]i18n[\\/].*\.json$/ },
    ] } } },
  },
  server: {
    port: 5173,
    strictPort: true,
    watch: { ignored: ['**/.artifacts/**', '**/dist-electron/**'] },
  },
  test: { maxWorkers: 2, environment: 'node', include: ['src/**/*.test.ts', 'electron/**/*.test.ts', 'shared/**/*.test.ts'] },
}));
