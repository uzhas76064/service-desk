import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    include: [
      'tools/**/*.test.mjs',
      'packages/*/src/**/*.test.ts',
      'apps/server/src/**/*.test.ts',
      'apps/web/src/**/*.test.{ts,tsx}',
    ],
    environmentMatchGlobs: [
      ['apps/web/src/**', 'jsdom'],
    ],
    setupFiles: ['apps/web/src/test-setup.ts'],
  },
});
