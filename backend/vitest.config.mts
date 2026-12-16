import { defineConfig } from 'vitest/config';

// Varsayılan: SQLite. PostgreSQL üzerinde çalıştırmak için: npm run test:pg
const databaseUrl = process.env.TEST_DATABASE_URL ?? 'file:./test.db?connection_limit=1';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['tests/global-setup.ts'],
    fileParallelism: false,
    testTimeout: 15_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      JWT_SECRET: 'test-secret-test-secret-test-secret',
    },
  },
});
