#!/usr/bin/env node
/**
 * CI와 같은 검사를 로컬에서 한 번에 돌립니다. CI(.github/workflows/ci.yml)도 단계마다 이 스크립트를 부릅니다.
 *
 *   pnpm check                      # 모든 단계를 차례로(static → storybook → build → e2e → perf)
 *   pnpm check static --affected    # 단계 하나만. --affected면 main과 비교해 바뀐 패키지만(Turborepo affected)
 *   pnpm check e2e --shard=1/4      # E2E 샤드 하나(CI는 4개로 나눠 동시에 돌림)
 *
 * - static: lint(ESLint·Steiger) · lint:css(Stylelint) · format:check · typecheck · test(Vitest + 커버리지 하한)
 * - storybook: 모든 스토리를 Chromium에서 렌더링 + axe(a11y.test: 'error')
 * - build: 두 앱 프로덕션 빌드 + Storybook 빌드(E2E·시각 회귀·Lighthouse가 이 결과를 다시 씀)
 * - e2e: 배포 구조로 합쳐 업무 흐름·접근성·오프라인·시각 회귀(시각 회귀는 Linux에서만)
 * - perf: 번들 예산(size-limit)과 Lighthouse. Lighthouse 결과는 밖에 올리지 않고 .lighthouseci/에 둡니다.
 *
 * 브라우저가 없으면 먼저: pnpm --filter @sog/e2e exec playwright install chromium
 */
import { spawnSync } from 'node:child_process';

const STAGES = ['static', 'storybook', 'build', 'e2e', 'perf'];
const args = process.argv.slice(2);
const affected = args.includes('--affected');
const shard = args.find((arg) => arg.startsWith('--shard='));
const named = args.filter((arg) => !arg.startsWith('--'));
const unknown = named.filter((name) => !STAGES.includes(name));
if (unknown.length) {
  console.error(`모르는 단계: ${unknown.join(', ')} (가능: ${STAGES.join(', ')})`);
  process.exit(2);
}
const stages = named.length ? named : STAGES;

/** 명령 하나를 돌리고, 실패하면 그 종료 코드로 끝냅니다. */
function run(command, commandArgs) {
  const line = [command, ...commandArgs].join(' ');
  console.log(`\n▶ ${line}`);
  const started = Date.now();
  const result = spawnSync(command, commandArgs, { stdio: 'inherit', shell: false });
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  if (result.status !== 0) {
    console.error(`✖ ${line} 실패(${seconds}초)`);
    process.exit(result.status ?? 1);
  }
  console.log(`✔ ${line} (${seconds}초)`);
}

const turbo = (...tasks) =>
  run('pnpm', ['turbo', 'run', ...tasks, ...(affected ? ['--affected'] : [])]);

const steps = {
  static: () => {
    turbo('lint');
    run('pnpm', ['lint:css']);
    run('pnpm', ['format:check']);
    turbo('typecheck');
    turbo('test');
  },
  storybook: () => turbo('test:storybook', '--concurrency=1'),
  build: () =>
    run('pnpm', [
      'turbo',
      'run',
      'build',
      'build-storybook',
      '--filter=@sog/backoffice',
      '--filter=@sog/count',
    ]),
  // turbo e2e는 빌드부터 다시 하므로(dependsOn ^build), 빌드 결과를 그대로 쓰도록 E2E 패키지를 바로 부릅니다.
  e2e: () => run('pnpm', ['--filter', '@sog/e2e', 'run', 'e2e', ...(shard ? [shard] : [])]),
  perf: () => {
    run('pnpm', ['site']);
    run('pnpm', ['size']);
    run('pnpm', ['lhci', '--upload.target=filesystem', '--upload.outputDir=.lighthouseci/reports']);
  },
};

for (const stage of stages) {
  console.log(`\n=== ${stage} ===`);
  steps[stage]();
}
