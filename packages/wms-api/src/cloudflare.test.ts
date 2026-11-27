import { PGlite } from '@electric-sql/pglite';
import { issueToken } from '@sog/wms-server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createWorker, type Env, type WorkerContext } from './cloudflare';
import { fromPglite, type SqlDatabase, type SqlExecutor } from './sql';

const SECRET = 'test-secret-test-secret-test-secret';

let pglite: PGlite;
/** 요청마다 연 DB에서 일어난 일: `<요청 번호>:<쿼리 앞부분>` 또는 `<요청 번호>:close` */
let log: string[];
let opened: number;
let worker: ReturnType<typeof createWorker>;
let waits: Promise<unknown>[];
const ctx: WorkerContext = { waitUntil: (promise) => void waits.push(promise) };

/** 같은 PGlite를 요청마다 새 연결처럼 열어, 무슨 쿼리가 어느 요청에서 돌았는지 남깁니다. */
function openDatabase(): SqlDatabase {
  const id = ++opened;
  const db = fromPglite(pglite);
  const record = (text: string) => log.push(`${id}:${text.trim().toLowerCase().slice(0, 40)}`);
  return {
    query<R = Record<string, unknown>>(text: string, params?: unknown[]) {
      record(text);
      return db.query<R>(text, params);
    },
    transaction<T>(work: (tx: SqlExecutor) => Promise<T>) {
      return db.transaction(work);
    },
    async close() {
      log.push(`${id}:close`);
    },
  };
}

function env(overrides: Partial<Env> = {}): Env {
  return {
    HYPERDRIVE: { connectionString: 'postgres://hyperdrive.test/neondb' },
    AUTH_SECRET: SECRET,
    CRON_SECRET: 'cron-test',
    ASSETS: { fetch: vi.fn(async () => new Response('asset')) },
    ...overrides,
  };
}

async function get(path: string, environment = env()): Promise<Response> {
  const { token } = await issueToken(SECRET, 'u-kim', Math.floor(Date.now() / 1000));
  const response = await worker.fetch(
    new Request(`https://sog.test${path}`, { headers: { authorization: `Bearer ${token}` } }),
    environment,
    ctx,
  );
  await Promise.all(waits);
  return response;
}

beforeEach(async () => {
  pglite = await PGlite.create();
  log = [];
  opened = 0;
  waits = [];
  worker = createWorker(openDatabase);
});

afterEach(async () => {
  vi.restoreAllMocks();
  await pglite.close();
});

describe('Cloudflare Worker 진입점', () => {
  it('실제 운영(DEMO_RESET=off)의 상태 확인은 DB를 열지 않고 실제 서버 모드라고 답한다', async () => {
    const response = await get('/api/health', env({ DEMO_RESET: 'off' }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mode: 'remote' });
    expect(opened).toBe(0);
  });

  it('공개 데모의 상태 확인은 DB에 닿으면 실제 서버 모드라고 답하고 연결을 닫는다', async () => {
    const response = await get('/api/health');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ mode: 'remote' });
    expect(log).toEqual(['1:select 1', '1:close']);
  });

  it('공개 데모의 상태 확인은 DB가 끊겼으면 503으로 앱이 브라우저 안 데모 서버를 쓰게 한다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    worker = createWorker(() => ({
      query: () => Promise.reject(new Error('connect ECONNREFUSED')),
      transaction: () => Promise.reject(new Error('connect ECONNREFUSED')),
      close: async () => undefined,
    }));
    const response = await get('/api/health');
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ mode: 'local', code: 'DB_UNAVAILABLE' });
  });

  it('Hyperdrive가 없으면 503으로 앱이 브라우저 안 데모 서버를 쓰게 한다', async () => {
    const response = await get('/api/skus', env({ HYPERDRIVE: undefined }));
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ mode: 'local' });
  });

  it('tRPC 상태 확인: 실제 운영은 DB를 열지 않고, 공개 데모는 DB에 물은 뒤 연결을 닫는다', async () => {
    const off = await get('/api/trpc/health', env({ DEMO_RESET: 'off' }));
    expect(off.status).toBe(200);
    expect(await off.json()).toEqual({ result: { data: { mode: 'remote' } } });
    expect(opened).toBe(0);

    const demo = await get('/api/trpc/health');
    expect(demo.status).toBe(200);
    expect(log).toEqual(['1:select 1', '1:close']);
    expect(demo.headers.get('cache-control')).toBe('no-store');
    expect(demo.headers.get('server-timing')).toContain('desc="1 queries"');
  });

  it('tRPC 상태 확인: 공개 데모에서 DB가 끊기면 503과 DB_UNAVAILABLE, DB가 없는 배포는 NETWORK', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    worker = createWorker(() => ({
      query: () => Promise.reject(new Error('connect ECONNREFUSED')),
      transaction: () => Promise.reject(new Error('connect ECONNREFUSED')),
      close: async () => undefined,
    }));
    const down = await get('/api/trpc/health');
    expect(down.status).toBe(503);
    expect(await down.json()).toMatchObject({
      error: { data: { httpStatus: 503, reason: 'DB_UNAVAILABLE' } },
    });

    const none = await get('/api/trpc/health', env({ HYPERDRIVE: undefined }));
    expect(none.status).toBe(503);
    expect(await none.json()).toMatchObject({ error: { data: { reason: 'NETWORK' } } });
    expect(none.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('tRPC 실시간 반영은 요청마다 연 DB에서 쿼리 하나로 돌고, 보안 헤더를 붙인다', async () => {
    const { token } = await issueToken(SECRET, 'u-kim', Math.floor(Date.now() / 1000));
    const send = async () => {
      const response = await worker.fetch(
        new Request('https://sog.test/api/trpc/live', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ after: '0', here: null }),
        }),
        env(),
        ctx,
      );
      await Promise.all(waits);
      return response;
    };
    expect((await send()).status).toBe(200);
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const second = await send();
    expect(await second.json()).toMatchObject({ result: { data: { cursor: '0', items: [] } } });
    expect(second.headers.get('server-timing')).toContain('desc="1 queries"');
    expect(second.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(log).toContain('2:close');
  });

  it('AUTH_SECRET이 없으면 500으로 설정이 빠졌음을 알린다', async () => {
    const response = await get('/api/skus', env({ AUTH_SECRET: undefined }));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ message: '서버 설정(AUTH_SECRET)이 없습니다.' });
  });

  it('마이그레이션은 한 번만 돌고, 연결은 요청마다 열고 닫는다', async () => {
    expect((await get('/api/skus?size=1')).status).toBe(200);
    expect((await get('/api/skus?size=1')).status).toBe(200);

    const migrations = (id: number) =>
      log.filter((entry) => entry.startsWith(`${id}:create table`)).length;
    expect(migrations(1)).toBeGreaterThan(0);
    expect(migrations(2)).toBe(0);
    expect(log).toContain('1:close');
    expect(log).toContain('2:close');
    // 두 번째 요청의 쿼리는 두 번째 연결에서 돕니다.
    expect(log.some((entry) => entry.startsWith('2:') && entry !== '2:close')).toBe(true);
  });

  it('응답 뒤에 남은 쿼리(오래된 변경 기록 지우기)가 끝난 다음에 연결을 닫는다', async () => {
    await get('/api/skus?size=1');
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect((await get('/api/changes?after=0')).status).toBe(200);

    const cleanup = log.findIndex((entry) => entry.startsWith('2:delete from events'));
    expect(cleanup).toBeGreaterThan(-1);
    expect(log.indexOf('2:close')).toBeGreaterThan(cleanup);
  });

  it('API가 아닌 주소는 정적 자산으로 넘긴다', async () => {
    const environment = env();
    const response = await worker.fetch(new Request('https://sog.test/count/'), environment, ctx);
    expect(await response.text()).toBe('asset');
    expect(environment.ASSETS.fetch).toHaveBeenCalledOnce();
    expect(opened).toBe(0);
  });

  it('API 응답에 서버 처리 시간과 DB 쿼리 수(Server-Timing)를 싣는다', async () => {
    await get('/api/skus?size=1');
    const timing = (await get('/api/skus?size=1')).headers.get('server-timing') ?? '';
    expect(timing).toMatch(/^app;dur=[\d.]+, db;dur=[\d.]+;desc="\d+ queries"$/);
    // 시드 확인·사용자 목록은 실행 환경마다 한 번이고, 품목·재고·로케이션은 함께 읽어 쿼리 하나로 묶습니다.
    expect(timing).toContain('desc="1 queries"');
  });

  it('정적 파일이 없는 주소: 파일처럼 생긴 주소는 404, 화면 주소는 각 앱의 첫 화면', async () => {
    const environment = env();
    const missing = await worker.fetch(
      new Request('https://sog.test/chunk-OLDBUILD.js'),
      environment,
      ctx,
    );
    expect(missing.status).toBe(404);
    expect(missing.headers.get('cache-control')).toBe('no-store');
    expect(
      (await worker.fetch(new Request('https://sog.test/count/chunk-OLD.js'), environment, ctx))
        .status,
    ).toBe(404);
    expect(environment.ASSETS.fetch).not.toHaveBeenCalled();

    await worker.fetch(new Request('https://sog.test/inventory/sku-10201'), environment, ctx);
    await worker.fetch(new Request('https://sog.test/count/tasks/ct-003'), environment, ctx);
    const served = vi
      .mocked(environment.ASSETS.fetch)
      .mock.calls.map(([request]) => new URL(request.url).pathname);
    expect(served).toEqual(['/', '/count/']);
  });

  it('Worker가 내보내는 응답(API, 현장 앱 화면 주소)에도 보안 헤더를 붙인다', async () => {
    for (const response of [
      await get('/api/health'),
      await get('/api/skus?size=1'),
      await worker.fetch(new Request('https://sog.test/count/tasks/ct-003'), env(), ctx),
      await worker.fetch(new Request('https://sog.test/'), env(), ctx),
    ]) {
      expect(response.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      expect(response.headers.get('x-content-type-options')).toBe('nosniff');
      expect(response.headers.get('content-security-policy')).toContain("frame-ancestors 'self'");
      expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
      expect(response.headers.get('permissions-policy')).toContain('camera=(self)');
    }
  });

  it('예약 작업은 CRON_SECRET으로 데모 데이터를 처음 상태로 되돌린다', async () => {
    await expect(worker.scheduled(undefined, env(), ctx)).resolves.toBeUndefined();
    await Promise.all(waits);
    expect(log.some((entry) => entry.startsWith('1:') && entry !== '1:close')).toBe(true);
  });

  it('CRON_SECRET이 없으면 예약 작업이 실패를 알린다', async () => {
    await expect(worker.scheduled(undefined, env({ CRON_SECRET: undefined }), ctx)).rejects.toThrow(
      '매일 예약 작업 실패: 401',
    );
    await Promise.all(waits);
  });

  it('DEMO_RESET=off면 예약 작업이 데이터를 되돌리지 않고 보관 기간이 지난 기록만 지운다', async () => {
    const info = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const off = env({ DEMO_RESET: 'off' });
    // 처음 요청에 스키마와 시드가 생깁니다. 그 위에 오래된·최근 기록과 오래된 업무 기록을 넣습니다.
    expect((await get('/api/skus?size=1', off)).status).toBe(200);
    const recent = new Date().toISOString();
    const rows: [store: string, id: string, at: string][] = [
      ['activity', 'ac-old', '2020-01-01T00:00:00.000Z'],
      ['activity', 'ac-new', recent],
      ['idempotency', 'idem-old', '2020-01-01T00:00:00.000Z'],
      ['idempotency', 'idem-new', recent],
      ['history', 'hi-old', '2020-01-01T00:00:00.000Z'],
      // 업무 기록(입출고)은 오래돼도 지우지 않습니다.
      ['movements', 'mv-old', '2020-01-01T00:00:00.000Z'],
    ];
    for (const [store, id, at] of rows) {
      await pglite.query('insert into docs (store, id, data) values ($1, $2, $3::jsonb)', [
        store,
        id,
        JSON.stringify({ id, at }),
      ]);
    }

    await expect(worker.scheduled(undefined, off, ctx)).resolves.toBeUndefined();
    await Promise.all(waits);
    const left = await pglite.query<{ id: string }>(
      "select id from docs where id in ('ac-old', 'ac-new', 'idem-old', 'idem-new', 'hi-old', 'mv-old') order by id",
    );
    expect(left.rows.map((row) => row.id)).toEqual(['ac-new', 'idem-new', 'mv-old']);
    // 시드(오늘 기준 60일 안의 기록)와 품목은 그대로이고, 데모 초기화는 하지 않습니다.
    const kept = await pglite.query<{ n: number }>(
      "select count(*)::int as n from docs where store = 'skus'",
    );
    expect(kept.rows[0]!.n).toBe(120);
    const resets = await pglite.query<{ n: number }>(
      "select count(*)::int as n from events where message = '데모 데이터를 초기화했습니다.'",
    );
    expect(resets.rows[0]!.n).toBe(0);
    expect(String(info.mock.calls.at(-1)?.[0])).toContain(
      '[sog] 보관 기간 정리: 멱등 기록 1건, 활동 기록 1건, 변경 이력 1건',
    );
    info.mockRestore();
  });
});
