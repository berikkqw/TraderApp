import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
  { ignores: ['node_modules/**', 'dist/**', 'dist-mobile/**', 'dist-electron/**', 'release/**', 'coverage/**', '.artifacts/**'] },
  {
    files: ['**/*.{ts,tsx,cts}'],
    extends: [js.configs.recommended, tseslint.configs.recommended],
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }],
    },
  },
  {
    // IPC fixture dispatchers intentionally erase heterogeneous response types.
    files: ['electron/charts-ipc.test.ts', 'electron/journal-calendar-ipc.test.ts', 'electron/journal-calendar-integration.test.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
  {
    files: ['**/*.{mjs,cjs}'],
    extends: [js.configs.recommended],
    // Smoke scripts run in Node and contain Playwright browser-evaluation callbacks.
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_' }] },
  },
);
