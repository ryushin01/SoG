#!/usr/bin/env node
/**
 * 패키지·앱 테스트의 커버리지(json-summary)를 마크다운 표로 씁니다.
 * CI는 `node scripts/coverage-summary.mjs >> "$GITHUB_STEP_SUMMARY"`로 실행 요약에 붙입니다.
 * 하한(80%·지금 값)은 각 vitest.config.ts·angular.json이 검사하고, 이 표는 보기만 합니다.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const sources = [
  ['@sog/domain', 'packages/domain/coverage/coverage-summary.json'],
  ['@sog/wms-server', 'packages/wms-server/coverage/coverage-summary.json'],
  ['@sog/wms-api', 'packages/wms-api/coverage/coverage-summary.json'],
  ['@sog/wms-client', 'packages/wms-client/coverage/coverage-summary.json'],
  ['@sog/monitoring', 'packages/monitoring/coverage/coverage-summary.json'],
  ['@sog/backoffice', 'apps/backoffice/coverage/backoffice/coverage-summary.json'],
  ['@sog/count', 'apps/count/coverage/count/coverage-summary.json'],
];
const metrics = ['statements', 'branches', 'functions', 'lines'];
const pct = (value) => (typeof value?.pct === 'number' ? `${value.pct.toFixed(1)}%` : '-');

const rows = [];
for (const [name, file] of sources) {
  const path = join(root, file);
  if (!existsSync(path)) {
    rows.push(`| ${name} | ${metrics.map(() => '돌리지 않음').join(' | ')} |`);
    continue;
  }
  const { total } = JSON.parse(readFileSync(path, 'utf8'));
  rows.push(`| ${name} | ${metrics.map((key) => pct(total?.[key])).join(' | ')} |`);
}

console.log(
  [
    '### 커버리지',
    '',
    '| 패키지 | 문장 | 분기 | 함수 | 줄 |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows,
    '',
    '로직 계층(정산 규칙·재고 예약·낙관적 잠금·tRPC 라우터·시드 생성기)은 파일마다 80%, 전체는 1.6.2의 값을 하한으로 검사합니다. "돌리지 않음"은 이번 실행에서 바뀌지 않아 건너뛴(affected) 패키지입니다.',
  ].join('\n'),
);
