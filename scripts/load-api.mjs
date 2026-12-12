#!/usr/bin/env node
/**
 * Worker API 부하 측정. **로컬 `wrangler dev`에만** 씁니다(운영 주소는 막음: 무료 한도·운영 DB 보호).
 * 준비와 실행은 docs/DEVELOPMENT.md의 "Worker API 부하(로컬)"에 있습니다.
 *
 *   node scripts/load-api.mjs [--url=http://localhost:8787] [--seconds=20] [--concurrency=8]
 *
 * 관리자로 로그인한 뒤 화면이 부르는 읽기 요청(운영 현황·재고 목록·창고 도면·기준 정보·상태 확인·실시간 반영)을
 * 동시에 보내고, 요청 종류마다 처리량과 지연(p50·p95·p99)·오류 수를 표로 씁니다. 데이터를 바꾸는 요청은 보내지 않습니다.
 */
import { performance } from 'node:perf_hooks';

const { fetch } = globalThis;
const options = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => {
      const [key, value = ''] = arg.slice(2).split('=');
      return [key, value];
    }),
);
const base = new URL(options.url || 'http://localhost:8787');
const seconds = Number(options.seconds || 20);
const concurrency = Number(options.concurrency || 8);

if (!['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)) {
  console.error(
    `로컬 주소만 잽니다(받은 주소: ${base.origin}). 운영 Worker에는 부하를 주지 않습니다.`,
  );
  process.exit(2);
}

async function login() {
  const response = await fetch(new URL('/api/auth/login', base), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ userId: 'u-kim', password: 'sog-demo' }),
  });
  if (!response.ok) throw new Error(`로그인 실패: ${response.status} ${await response.text()}`);
  const body = await response.json();
  if (typeof body?.token !== 'string') throw new Error('로그인 응답에 토큰이 없습니다.');
  return body.token;
}

const token = await login();
const auth = { Authorization: `Bearer ${token}` };
const requests = [
  ['GET /api/dashboard', () => fetch(new URL('/api/dashboard', base), { headers: auth })],
  ['GET /api/skus', () => fetch(new URL('/api/skus?size=50', base), { headers: auth })],
  [
    'GET /api/locations/overview',
    () => fetch(new URL('/api/locations/overview', base), { headers: auth }),
  ],
  ['GET /api/reference', () => fetch(new URL('/api/reference', base), { headers: auth })],
  ['tRPC health', () => fetch(new URL('/api/trpc/health', base))],
  [
    'tRPC live',
    () =>
      fetch(new URL('/api/trpc/live', base), {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ after: null, here: null }),
      }),
  ],
];

const results = new Map(requests.map(([name]) => [name, { times: [], errors: 0 }]));
const until = Date.now() + seconds * 1000;
let next = 0;

async function worker() {
  while (Date.now() < until) {
    const [name, send] = requests[next++ % requests.length];
    const result = results.get(name);
    const started = performance.now();
    try {
      const response = await send();
      await response.arrayBuffer();
      if (!response.ok) result.errors++;
    } catch {
      result.errors++;
    }
    result.times.push(performance.now() - started);
  }
}

console.log(`${base.origin}에 ${seconds}초 동안 동시 ${concurrency}개로 보냅니다…`);
await Promise.all(Array.from({ length: concurrency }, worker));

const percentile = (sorted, p) =>
  sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0;
console.log('\n| 요청 | 건수 | 초당 | p50(ms) | p95(ms) | p99(ms) | 오류 |');
console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
let total = 0;
for (const [name, { times, errors }] of results) {
  const sorted = [...times].sort((a, b) => a - b);
  total += times.length;
  console.log(
    `| ${name} | ${times.length} | ${(times.length / seconds).toFixed(1)} | ${percentile(sorted, 50).toFixed(0)} | ${percentile(sorted, 95).toFixed(0)} | ${percentile(sorted, 99).toFixed(0)} | ${errors} |`,
  );
}
console.log(`\n전체 ${total}건, 초당 ${(total / seconds).toFixed(1)}건`);
