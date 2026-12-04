import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    globalSetup: ['tests/globalSetup.ts'],
    fileParallelism: false, // os arquivos compartilham o mesmo banco de teste
    testTimeout: 20000,
    hookTimeout: 30000,
  },
});
