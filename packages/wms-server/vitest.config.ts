import { defineConfig } from 'vitest/config';

/** 로직 계층(정산 규칙·재고 예약·낙관적 잠금·tRPC 라우터·시드 생성기)은 파일마다 80% */
const LOGIC = { statements: 80, branches: 80, functions: 80, lines: 80, perFile: true };

// 시드가 품목 120개라, 품목을 차례로 훑는 테스트는 다른 패키지 테스트와 함께 돌면 기본 5초를 넘길 수 있습니다.
export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // 커버리지(v8, `pnpm test`가 --coverage로 켬). 전체 하한은 1.6.2에 잰 값(소수점 버림)이라 내려가면 실패합니다.
    // 로직 계층 파일은 파일마다 80%입니다(glob에 든 파일은 전체 하한 계산에서 빠짐).
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      thresholds: {
        statements: 92,
        branches: 85,
        functions: 89,
        lines: 95,
        'src/routes/counts.ts': LOGIC,
        'src/routes/orders.ts': LOGIC,
        'src/core/mutate.ts': LOGIC,
        'src/lock.ts': LOGIC,
        'src/seed-generator.ts': LOGIC,
      },
    },
  },
});
