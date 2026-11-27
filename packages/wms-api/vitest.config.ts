import { defineConfig } from 'vitest/config';

/** 로직 계층(정산 규칙·재고 예약·낙관적 잠금·tRPC 라우터·시드 생성기)은 파일마다 80% */
const LOGIC = { statements: 80, branches: 80, functions: 80, lines: 80, perFile: true };

// PGlite(WASM Postgres)를 테스트마다 새로 띄웁니다. CI처럼 여러 패키지 테스트가 함께 돌면 준비(beforeEach)가
// 기본 10초를 넘길 수 있어, 준비 시간도 테스트 시간과 같게 둡니다.
export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 30_000,
    hookTimeout: 30_000,
    // 커버리지(v8, `pnpm test`가 --coverage로 켬). 전체 하한은 1.6.2에 잰 값(소수점 버림)이라 내려가면 실패합니다.
    // 로직 계층 파일은 파일마다 80%입니다(glob에 든 파일은 전체 하한 계산에서 빠짐).
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'json-summary'],
      thresholds: {
        // PGlite 테스트의 시간에 따라 두 가지 값이 나옵니다(문장 86.22·85.96%, 분기 87.3·86.8%, 줄 88.72·88.43%). 낮은 쪽이 하한입니다.
        statements: 85,
        branches: 86,
        functions: 80,
        lines: 88,
        'src/trpc.ts': LOGIC,
      },
    },
  },
});
