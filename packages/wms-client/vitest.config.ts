import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    setupFiles: ['./src/test-setup.ts'],
    // 커버리지(v8, `pnpm test`가 --coverage로 켬). 전체 하한은 1.6.2에 잰 값(소수점 버림)이라 내려가면 실패합니다.
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      thresholds: {
        statements: 78,
        branches: 69,
        functions: 74,
        lines: 81,
      },
    },
  },
});
