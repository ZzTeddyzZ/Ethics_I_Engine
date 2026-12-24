import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts so tests skip the application's build plugins.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
