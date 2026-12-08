import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@radhix/shared-types': path.resolve(__dirname, '../../packages/shared-types/src/index.ts'),
      '@radhix/validation': path.resolve(__dirname, '../../packages/validation/src/index.ts'),
    },
  },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./test/setup.ts'],
    include: ['test/**/*.spec.tsx'],
  },
});
