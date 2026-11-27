import { AsyncLocalStorage } from 'node:async_hooks';
import pg from 'pg';
import { type ApiHandler, createApiHandler, isRpcPath } from './api';
import SECURITY_HEADERS from './security-headers.json';
import { fromPgPool, type SqlDatabase, type SqlExecutor } from './sql';
import { handleRpc, unavailable } from './trpc';

/**
 * Cloudflare Worker 진입점. 화면 파일(site/)은 Cloudflare가 바로 내보내고, `/api/*`만 이 Worker가 받습니다
 * (wrangler.jsonc의 `assets.run_worker_first`).
 *
 * Workers에서는 한 요청에서 연 DB 연결을 다른 요청에서 쓸 수 없습니다. 그래서 API 처리기와 업무 서버는
 * 실행 환경(isolate)마다 한 번만 만들고, DB 연결만 요청마다 새로 엽니다. 처리기는 AsyncLocalStorage로
 * 지금 요청의 연결을 찾아 씁니다. 연결은 Hyperdrive가 Neon 가까이에 모아 두므로 새로 열어도 빠르고,
 * 마이그레이션·시드 확인이 요청마다 돌지 않아 쿼리 수(Hyperdrive 무료 한도)도 아낍니다.
 */
export interface Env {
  /** Hyperdrive(Neon 연결 풀). 없으면 /api가 503을 돌려주고 앱은 브라우저 안 데모 서버를 씁니다. */
  HYPERDRIVE?: { connectionString: string };
  /** 로그인 토큰 서명 키(Worker 비밀 값) */
  AUTH_SECRET?: string;
  /** 매일 예약 작업을 부를 때 쓰는 키(Worker 비밀 값). 예약 작업(scheduled)이 붙여 부릅니다. */
  CRON_SECRET?: string;
  /**
   * `off`면 매일 예약 작업이 데모 데이터를 되돌리지 않고 보관 기간이 지난 기록만 지웁니다(실제 운영).
   * 없거나 다른 값이면 지금처럼 매일 처음 상태로 되돌립니다(wrangler.jsonc의 vars).
   */
  DEMO_RESET?: string;
  /** 정적 자산(site/) */
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export interface WorkerContext {
  waitUntil(promise: Promise<unknown>): void;
}

/** 요청마다 DB를 엽니다. 운영은 Hyperdrive, 테스트는 PGlite입니다. */
export type OpenDatabase = (env: Env & { HYPERDRIVE: { connectionString: string } }) => SqlDatabase;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * 보안 헤더(클릭재킹·MIME 추측 방지 등)를 붙입니다. Cloudflare가 바로 내보내는 정적 파일은 `_headers`가,
 * Worker가 만드는 응답(API, 현장 앱 깊은 주소의 첫 화면)은 여기서 같은 값을 붙입니다.
 */
function secure(response: Response): Response {
  const result = new Response(response.body, response);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) result.headers.set(name, value);
  return result;
}

/** 지금 요청의 DB로 이어 주는 DB. 처리기·업무 서버가 붙들고 있어도 실제 연결은 요청마다 바뀝니다. */
function requestScoped(current: AsyncLocalStorage<SqlDatabase>): SqlDatabase {
  const get = (): SqlDatabase => {
    const db = current.getStore();
    if (!db) throw new Error('요청 밖에서 DB를 쓰려고 했습니다.');
    return db;
  };
  return {
    query: <R = Record<string, unknown>>(text: string, params?: unknown[]) =>
      get().query<R>(text, params),
    transaction: <T>(work: (tx: SqlExecutor) => Promise<T>) => get().transaction(work),
    // 요청마다 연 연결은 진입점이 닫습니다.
    close: async () => undefined,
  };
}

/** 요청 하나의 DB 사용량. 응답의 Server-Timing에 실어 운영에서 서버·DB 시간을 네트워크와 나눠 봅니다. */
interface DbStats {
  queries: number;
  ms: number;
}

/**
 * 응답을 보낸 뒤에도 끝나지 않은 쿼리(가끔 지우는 오래된 변경 기록 등)를 기다렸다가 닫습니다.
 * 그냥 닫으면 아직 줄 서 있던 쿼리가 "끝난 풀" 오류로 버려집니다. 트랜잭션 안의 쿼리까지 수와 시간을 셉니다.
 */
function closeAfterPending(db: SqlDatabase): SqlDatabase & { stats: DbStats } {
  const stats: DbStats = { queries: 0, ms: 0 };
  const pending = new Set<Promise<unknown>>();
  const track = <T>(promise: Promise<T>): Promise<T> => {
    pending.add(promise);
    void promise.then(
      () => pending.delete(promise),
      () => pending.delete(promise),
    );
    return promise;
  };
  const timed = <T>(run: () => Promise<T>): Promise<T> => {
    stats.queries++;
    const started = performance.now();
    return run().finally(() => {
      stats.ms += performance.now() - started;
    });
  };
  return {
    stats,
    query: <R = Record<string, unknown>>(text: string, params?: unknown[]) =>
      track(timed(() => db.query<R>(text, params))),
    transaction: <T>(work: (tx: SqlExecutor) => Promise<T>) =>
      track(
        db.transaction((tx) =>
          work({
            query: <R = Record<string, unknown>>(text: string, params?: unknown[]) =>
              timed(() => tx.query<R>(text, params)),
          }),
        ),
      ),
    async close() {
      while (pending.size) await Promise.allSettled([...pending]);
      await db.close();
    },
  };
}

const MISSING_AUTH_SECRET =
  '[sog] AUTH_SECRET이 없습니다. wrangler secret put AUTH_SECRET으로 넣어 주세요.';

/** 상태 확인에서 DB가 이 시간 안에 답하지 않으면 끊긴 것으로 봅니다. */
const HEALTH_TIMEOUT_MS = 3000;

/** DB에 `select 1`을 보내 시간 안에 답하는지 봅니다. 연결은 부른 쪽이 응답 뒤에 닫습니다. */
async function reachable(database: SqlDatabase): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      database.query('select 1').then(() => true),
      new Promise<boolean>((resolve) => {
        timer = setTimeout(() => resolve(false), HEALTH_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    console.error(error);
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Server-Timing을 붙입니다(브라우저 개발자 도구의 네트워크 탭 Timing에 보임). */
function withTiming(response: Response, started: number, stats: DbStats): Response {
  const result = new Response(response.body, response);
  const app = (performance.now() - started).toFixed(1);
  result.headers.set(
    'Server-Timing',
    `app;dur=${app}, db;dur=${stats.ms.toFixed(1)};desc="${stats.queries} queries"`,
  );
  return result;
}

export function createWorker(openDatabase: OpenDatabase) {
  const current = new AsyncLocalStorage<SqlDatabase>();
  const db = requestScoped(current);
  let handler: Promise<ApiHandler> | null = null;

  function getHandler(env: Env & { AUTH_SECRET: string }): Promise<ApiHandler> {
    handler ??= createApiHandler(db, {
      authSecret: env.AUTH_SECRET,
      cronSecret: env.CRON_SECRET,
      demoReset: env.DEMO_RESET !== 'off',
    }).catch((error: unknown) => {
      handler = null;
      throw error;
    });
    return handler;
  }

  /**
   * tRPC(`/api/trpc/*`, `fetchRequestHandler`). 상태 확인은 업무 서버를 열지 않고 DB에만 묻고, 실시간 반영·접속 표시는
   * 업무 서버와 같은 처리기를 씁니다. 요청마다 연 DB는 응답 뒤에 닫고, Server-Timing을 붙입니다.
   */
  async function handleTrpc(
    request: Request,
    env: Env & { HYPERDRIVE: { connectionString: string } },
    ctx: WorkerContext,
  ): Promise<Response> {
    const started = performance.now();
    // DB는 처음 쓸 때 엽니다(실제 운영의 상태 확인은 DB를 열지 않음).
    const opened: { db: (SqlDatabase & { stats: DbStats }) | null } = { db: null };
    const open = () => (opened.db ??= closeAfterPending(openDatabase(env)));
    const lazy: SqlDatabase = {
      query: <R = Record<string, unknown>>(text: string, params?: unknown[]) =>
        open().query<R>(text, params),
      transaction: <T>(work: (tx: SqlExecutor) => Promise<T>) => open().transaction(work),
      close: async () => undefined,
    };
    try {
      const response = await current.run(lazy, () =>
        handleRpc(request, {
          // 실제 운영(DEMO_RESET=off)은 DB에 묻지 않고 답합니다(아래 /api/health와 같은 이유).
          health: async () =>
            env.DEMO_RESET === 'off' || (await reachable(open())) ? null : 'DB_UNAVAILABLE',
          service: async () => {
            const authSecret = env.AUTH_SECRET;
            if (!authSecret) throw new Error(MISSING_AUTH_SECRET);
            return (await getHandler({ ...env, AUTH_SECRET: authSecret })).rpc;
          },
        }),
      );
      return withTiming(response, started, opened.db?.stats ?? { queries: 0, ms: 0 });
    } catch (error) {
      console.error(error);
      return json(500, { code: 'INTERNAL', message: '서버에서 문제가 생겼습니다.' });
    } finally {
      if (opened.db)
        ctx.waitUntil(opened.db.close().catch((error: unknown) => console.error(error)));
    }
  }

  async function handleApi(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
    const { HYPERDRIVE: hyperdrive, AUTH_SECRET: authSecret } = env;
    const rpc = isRpcPath(new URL(request.url).pathname);
    if (!hyperdrive) {
      // DB를 붙이지 않은 배포는 503입니다. 앱은 브라우저 안 데모 서버를 씁니다.
      if (rpc)
        return handleRpc(request, {
          health: async () => 'NETWORK',
          service: async () => {
            throw unavailable('NETWORK');
          },
        });
      return json(503, {
        mode: 'local',
        code: 'NETWORK',
        message: '이 배포에는 DB가 연결되어 있지 않습니다.',
      });
    }
    if (rpc) return handleTrpc(request, { ...env, HYPERDRIVE: hyperdrive }, ctx);
    // 1.5.0까지의 화면(배포 전에 열어 둔 탭·설치된 현장 앱)과 E2E가 부르는 상태 확인. 새 화면은 tRPC health.
    if (new URL(request.url).pathname === '/api/health') {
      // 실제 운영(DEMO_RESET=off)은 DB에 묻지 않고 답합니다. DB가 잠시 응답하지 않아도 앱이 데모 모드로
      // 바뀌어 가짜 데이터를 실제처럼 보여 주는 일이 없게 하고, 장애는 각 요청의 오류로 드러나게 합니다.
      if (env.DEMO_RESET === 'off') return json(200, { mode: 'remote' });
      // 공개 데모는 포트폴리오라 DB(Neon)가 끊겨도 화면이 보여야 합니다. DB에 닿지 않으면 503으로 답해
      // 앱이 브라우저 안 데모 서버로 바꾸고 "DB에 연결할 수 없어 데모 데이터로 보여 준다"고 알리게 합니다.
      const database = openDatabase({ ...env, HYPERDRIVE: hyperdrive });
      const ok = await reachable(database);
      ctx.waitUntil(database.close().catch((error: unknown) => console.error(error)));
      return ok
        ? json(200, { mode: 'remote' })
        : json(503, {
            mode: 'local',
            code: 'DB_UNAVAILABLE',
            message: 'DB에 연결할 수 없어 브라우저 안 데모 서버로 보여 줍니다.',
          });
    }
    if (!authSecret) {
      console.error(MISSING_AUTH_SECRET);
      return json(500, { code: 'INTERNAL', message: '서버 설정(AUTH_SECRET)이 없습니다.' });
    }
    const started = performance.now();
    const database = closeAfterPending(openDatabase({ ...env, HYPERDRIVE: hyperdrive }));
    try {
      const response = await current.run(database, async () =>
        (await getHandler({ ...env, AUTH_SECRET: authSecret })).handle(request),
      );
      return withTiming(response, started, database.stats);
    } catch (error) {
      console.error(error);
      return json(500, { code: 'INTERNAL', message: '서버에서 문제가 생겼습니다.' });
    } finally {
      ctx.waitUntil(database.close().catch((error: unknown) => console.error(error)));
    }
  }

  return {
    async fetch(request: Request, env: Env, ctx: WorkerContext): Promise<Response> {
      const url = new URL(request.url);
      if (url.pathname.startsWith('/api/')) return secure(await handleApi(request, env, ctx));
      // 여기까지 온 나머지는 정적 파일이 없는 주소입니다(wrangler.jsonc의 not_found_handling: none).
      // 파일처럼 생긴 주소(배포로 사라진 JS 조각 등)는 404로 답해, 앱이 화면 조각을 못 받은 것을 알게 합니다.
      if (/\.[a-z0-9]+$/i.test(url.pathname)) {
        return secure(
          new Response('Not Found', {
            status: 404,
            headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
          }),
        );
      }
      // 화면 주소는 각 앱의 첫 화면으로 답합니다(현장 실사 앱 /count/tasks/…, 백오피스 /inventory/… 등).
      // 새로 고치거나 링크로 바로 들어와도 열립니다.
      const app = url.pathname.startsWith('/count/') ? '/count/' : '/';
      return secure(await env.ASSETS.fetch(new Request(new URL(app, url), request)));
    },

    /**
     * 매일 03:00(KST) 예약 작업(wrangler.jsonc의 triggers.crons). 데모는 처음 상태로 되돌리고,
     * DEMO_RESET=off인 운영은 보관 기간이 지난 기록만 지웁니다.
     */
    async scheduled(_controller: unknown, env: Env, ctx: WorkerContext): Promise<void> {
      const response = await handleApi(
        new Request('https://sog.internal/api/cron/daily', {
          method: 'POST',
          headers: { authorization: `Bearer ${env.CRON_SECRET ?? ''}` },
        }),
        env,
        ctx,
      );
      if (!response.ok) {
        throw new Error(`매일 예약 작업 실패: ${response.status} ${await response.text()}`);
      }
    },
  };
}

/** Hyperdrive 주소로 요청마다 작은 풀을 엽니다(트랜잭션 하나와 다른 쿼리가 함께 돌 수 있게 3개). */
function openHyperdrive(env: { HYPERDRIVE: { connectionString: string } }): SqlDatabase {
  const pool = new pg.Pool({ connectionString: env.HYPERDRIVE.connectionString, max: 3 });
  pool.on('error', (error) => console.error('[sog] DB 연결이 끊겼습니다.', error.message));
  return fromPgPool(pool);
}

export default createWorker(openHyperdrive);
