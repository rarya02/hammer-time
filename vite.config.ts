import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// A relative base keeps the build working from any subpath,
// including GitHub Pages project sites.
export default defineConfig({
  base: './',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    environment: 'node',
  },
});
