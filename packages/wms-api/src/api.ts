import { type ChangeEvent, check, type LiveRequest, type LiveResponse } from '@sog/domain';
import { liveHereSchema, liveRequestSchema } from '@sog/domain/requests';
import { createWmsServer, verifyToken, type WmsServer } from '@sog/wms-server';
import { loadDemoSeed } from '@sog/wms-server/demo-seed';
import { createPgBackend } from './pg-backend';
import type { SqlDatabase } from './sql';
import { handleRpc, RPC_ENDPOINT, type RpcService } from './trpc';

/**
 * 접속 표시의 유효 시간. 화면을 조작하지 않으면 실시간 반영이 10초 간격이라(숨기면 15초),
 * 응답이 늦어도 다른 사람의 목록에서 깜빡이지 않게 넉넉히 둡니다. 탭을 닫으면 바로 지웁니다.
 */
const PRESENCE_TTL_SECONDS = 30;
const MAX_BODY_BYTES = 64 * 1024;

export interface ApiHandler {
  handle(request: Request): Promise<Response>;
  /** tRPC 라우터(`/api/trpc/*`)가 쓰는 실시간 반영·접속 표시 처리 */
  rpc: RpcService;
  close(): Promise<void>;
}

/** tRPC 경로인지 */
export function isRpcPath(pathname: string): boolean {
  return pathname === RPC_ENDPOINT || pathname.startsWith(`${RPC_ENDPOINT}/`);
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });
}

/** 접속 신호 본문을 확인합니다(`@sog/domain`의 스키마). 사용자는 본문이 아니라 토큰으로 정합니다(다른 사람인 척 남기지 못하게). */
function parsePeer(value: unknown, userId: string) {
  const result = check(liveHereSchema(), value);
  return result.ok ? { ...result.value, userId } : null;
}

/**
 * 실시간 반영 한 번(`POST /api/live`)을 쿼리 하나로 처리합니다.
 * 내 접속 신호를 남기고($1 탭, $2 내용 — 없으면 건너뜀), 순번 $3 뒤의 변경 100건과 지금 접속자, 마지막 순번을 함께 읽습니다.
 * 같은 탭 ID라도 다른 사용자의 항목은 덮어쓰지 않습니다. 접속자 목록은 이 문장의 쓰기를 보지 못하지만(같은 스냅숏),
 * 내 탭은 화면이 어차피 빼고 봅니다.
 */
const LIVE_SQL = `
with here as (
  insert into presence (tab_id, data, seen_at)
  select $1::text, $2::jsonb, now() where $1::text is not null
  on conflict (tab_id) do update set data = excluded.data, seen_at = now()
  where presence.data->>'userId' = excluded.data->>'userId'
  returning 1
)
select
  (select coalesce(json_agg(json_build_object(
      'seq', e.seq::text, 'at', e.at, 'origin', e.origin, 'by', e.by_user,
      'topics', e.topics, 'message', e.message) order by e.seq), '[]'::json)
     from (select seq, at, origin, by_user, topics, message from events
           where $3::bigint is not null and seq > $3::bigint order by seq limit 100) e) as items,
  (select coalesce(json_agg(p.data), '[]'::json) from presence p
     where p.seen_at > now() - interval '${PRESENCE_TTL_SECONDS} seconds') as peers,
  (select max(seq)::text from events) as last
`;

const encoder = new TextEncoder();

/**
 * 비밀 값을 일정 시간에 비교합니다. 두 값을 같은 임시 키의 HMAC으로 고정 길이로 만든 뒤 바이트를 모두 비교해,
 * 맞는 앞부분의 길이가 응답 시간으로 드러나지 않게 합니다(Workers·Node 모두 Web Crypto).
 */
async function sameSecret(given: string, expected: string): Promise<boolean> {
  const key = await crypto.subtle.importKey(
    'raw',
    crypto.getRandomValues(new Uint8Array(32)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const [a, b] = await Promise.all(
    [given, expected].map(
      async (value) => new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(value))),
    ),
  );
  let diff = 0;
  for (let i = 0; i < a!.length; i++) diff |= a![i]! ^ b![i]!;
  return diff === 0;
}

/**
 * 실제 서버의 /api. 업무 API는 브라우저 데모 서버와 같은 코드(@sog/wms-server)를 Postgres 위에서 돌리고,
 * 기기 사이의 실시간 반영을 위해 변경 피드(/api/changes)와 접속 표시(/api/presence)를 더합니다.
 */
export interface ApiOptions {
  now?: () => Date;
  /** 로그인 토큰 서명 키(운영은 AUTH_SECRET) */
  authSecret: string;
  /** 매일 예약 작업(Cloudflare Cron Trigger)을 부를 때 쓰는 키(CRON_SECRET). 없으면 /api/cron/*을 막습니다. */
  cronSecret?: string;
  /**
   * 매일 예약 작업이 데모 데이터를 처음 상태로 되돌릴지(기본 켬, 운영은 DEMO_RESET=off로 끔).
   * 끄면 데이터는 그대로 두고 보관 기간이 지난 기록만 지웁니다(RETENTION_DAYS).
   */
  demoReset?: boolean;
}

export async function createApiHandler(db: SqlDatabase, options: ApiOptions): Promise<ApiHandler> {
  const backend = createPgBackend(db);
  await backend.migrate();
  let server: WmsServer | null = null;
  const getServer = async () =>
    (server ??= await createWmsServer({
      storage: backend.storage,
      lock: backend.lock,
      publisher: backend.publisher,
      now: options.now,
      authSecret: options.authSecret,
      seed: loadDemoSeed,
    }));

  /** 토큰의 사용자 ID. 맞지 않거나 만료됐으면 null */
  async function verify(token: string | null): Promise<string | null> {
    if (!token) return null;
    const now = Math.floor((options.now?.() ?? new Date()).getTime() / 1000);
    return verifyToken(options.authSecret, token, now);
  }

  /** 변경 피드·접속 표시도 로그인한 사용자만 씁니다. 토큰의 사용자 ID를 돌려줍니다. */
  async function authenticate(request: Request): Promise<string | null> {
    const raw = request.headers.get('authorization');
    return verify(raw?.startsWith('Bearer ') ? raw.slice(7).trim() : null);
  }

  /** 자기 탭의 접속 표시만 지웁니다. 목록 응답에 모든 탭 ID가 보이므로, 다른 사람의 표시를 지우지 못하게 합니다. */
  async function leave(userId: string, tabId: string): Promise<void> {
    await db.query("delete from presence where tab_id = $1 and data->>'userId' = $2", [
      tabId,
      userId,
    ]);
  }

  async function readBody(request: Request): Promise<unknown> {
    if (request.method === 'GET' || request.method === 'HEAD' || request.method === 'DELETE')
      return undefined;
    const raw = await request.text();
    if (raw.length > MAX_BODY_BYTES) throw new RangeError('요청 본문이 너무 큽니다.');
    if (!raw) return undefined;
    // JSON.parse는 any를 돌려주므로 unknown으로 받아 처리기가 zod로 확인하게 합니다.
    const body: unknown = JSON.parse(raw);
    return body;
  }

  async function changes(url: URL): Promise<Response> {
    const after = url.searchParams.get('after');
    if (after === null || !/^\d+$/.test(after)) {
      // 처음 연결: 지금까지의 마지막 순번만 알려 주고, 그 뒤부터 이어 받게 합니다.
      const { rows } = await db.query<{ seq: string | null }>(
        'select max(seq)::text as seq from events',
      );
      return json(200, { cursor: rows[0]?.seq ?? '0', items: [] });
    }
    const { rows } = await db.query<{
      seq: string;
      at: Date | string;
      origin: string;
      by_user: string;
      topics: string[];
      message: string;
    }>(
      // order by는 출력 별칭(seq, 문자열)을 먼저 따르므로 표의 숫자 열(events.seq)로 정렬합니다.
      // 문자열로 정렬하면 "10"이 "9"보다 앞서, 커서가 뒤로 가거나(같은 변경을 다시 받음) 변경을 건너뜁니다.
      'select seq::text as seq, at, origin, by_user, topics, message from events where seq > $1 order by events.seq limit 100',
      [after],
    );
    const items: (ChangeEvent & { seq: string })[] = rows.map((row) => ({
      seq: row.seq,
      at: new Date(row.at).toISOString(),
      origin: row.origin,
      by: row.by_user,
      topics: row.topics,
      message: row.message,
    }));
    // 가끔 하루 지난 변경 기록을 지웁니다.
    if (Math.random() < 0.02)
      void db
        .query("delete from events where at < now() - interval '1 day'")
        .catch(() => undefined);
    return json(200, { cursor: items.at(-1)?.seq ?? after, items });
  }

  async function presence(request: Request, url: URL, userId: string): Promise<Response> {
    const tabId = url.pathname.split('/')[3];
    if (request.method === 'GET') {
      const { rows } = await db.query<{ data: Record<string, unknown> }>(
        `select data from presence where seen_at > now() - interval '${PRESENCE_TTL_SECONDS} seconds'`,
      );
      if (Math.random() < 0.05)
        void db
          .query("delete from presence where seen_at < now() - interval '2 minutes'")
          .catch(() => undefined);
      return json(200, { items: rows.map((row) => row.data) });
    }
    if (request.method === 'DELETE' && tabId) {
      // 자기 탭만 지웁니다. 목록 응답에 모든 탭 ID가 보이므로, 다른 사람의 표시를 지우지 못하게 합니다.
      let id: string;
      try {
        id = decodeURIComponent(tabId);
      } catch {
        return json(404, { code: 'NOT_FOUND', message: '접속 정보를 찾을 수 없습니다.' });
      }
      await leave(userId, id);
      return json(204, null);
    }
    if (request.method === 'POST') {
      const peer = parsePeer(await readBody(request), userId);
      if (!peer) {
        return json(400, { code: 'VALIDATION', message: '접속 정보가 올바르지 않습니다.' });
      }
      // 같은 탭 ID라도 다른 사용자의 항목이면 덮어쓰지 않습니다(남의 표시를 자기 것으로 바꾸지 못하게).
      await db.query(
        `insert into presence (tab_id, data, seen_at) values ($1, $2::jsonb, now())
         on conflict (tab_id) do update set data = excluded.data, seen_at = now()
         where presence.data->>'userId' = excluded.data->>'userId'`,
        [peer.tabId, JSON.stringify(peer)],
      );
      return json(204, null);
    }
    return json(405, { code: 'VALIDATION', message: '지원하지 않는 요청입니다.' });
  }

  /**
   * 실시간 반영 한 번(tRPC `live`, 옛 탭의 `POST /api/live`): `{ after, here }`로 내 접속 신호를 남기고, 놓친 변경·
   * 지금 접속자·새 순번을 쿼리 하나로 돌려줍니다. 탭마다 변경 피드와 접속 표시를 따로 부르면 띄워 두기만 해도
   * 하루 8만 건이라 합쳤습니다. `after`가 null이면(처음 연결) 마지막 순번만 알려 주고 그 뒤부터 이어 받게 합니다.
   */
  async function liveOnce(userId: string, input: LiveRequest): Promise<LiveResponse> {
    const { after } = input;
    const here = input.here ? { ...input.here, userId } : null;
    const { rows } = await db.query<{
      items: (Omit<ChangeEvent, 'at'> & { seq: string; at: string })[];
      peers: unknown[];
      last: string | null;
    }>(LIVE_SQL, [here?.tabId ?? null, here ? JSON.stringify(here) : null, after]);
    const row = rows[0];
    const items = (row?.items ?? []).map((item) => ({
      ...item,
      at: new Date(item.at).toISOString(),
    }));
    // 가끔 하루 지난 변경 기록과 끊긴 접속 정보를 지웁니다.
    if (Math.random() < 0.02)
      void db
        .query("delete from events where at < now() - interval '1 day'")
        .catch(() => undefined);
    if (Math.random() < 0.02)
      void db
        .query("delete from presence where seen_at < now() - interval '2 minutes'")
        .catch(() => undefined);
    const cursor = after === null ? (row?.last ?? '0') : (items.at(-1)?.seq ?? after);
    return { cursor, items, peers: row?.peers ?? [] };
  }

  /** 0.7.0~1.5.0 화면이 부르던 `POST /api/live`. 배포 전에 열어 둔 탭·설치된 현장 앱을 위해 남겨 둡니다. */
  async function live(request: Request, userId: string): Promise<Response> {
    if (request.method !== 'POST') {
      return json(405, { code: 'VALIDATION', message: '지원하지 않는 요청입니다.' });
    }
    const parsed = check(liveRequestSchema(), (await readBody(request)) ?? {});
    return json(
      200,
      await liveOnce(userId, parsed.ok ? parsed.value : { after: null, here: null }),
    );
  }

  const rpc: RpcService = { authenticate: verify, live: liveOnce, leave };

  /**
   * 매일 예약 작업. 하루 지난 변경 알림과 끊긴 접속 정보를 지운 뒤(요청 중에 가끔 하던 정리를 날마다 확실히),
   * 데모 모드면 처음 상태로 되돌리고, 초기화를 끈 운영이면 보관 기간이 지난 기록만 지웁니다.
   */
  async function daily(): Promise<Response> {
    await db.query("delete from events where at < now() - interval '1 day'");
    await db.query("delete from presence where seen_at < now() - interval '2 minutes'");
    const server = await getServer();
    if (options.demoReset !== false) {
      await server.reset();
      return json(200, { reset: true });
    }
    const pruned = await server.prune();
    console.log(
      `[sog] 보관 기간 정리: 멱등 기록 ${pruned.idempotency}건, 활동 기록 ${pruned.activity}건, 변경 이력 ${pruned.history}건`,
    );
    return json(200, { pruned });
  }

  return {
    rpc,
    async handle(request) {
      const url = new URL(request.url);
      try {
        // 이 처리기가 있으면 DB가 준비된 것이므로 상태 확인은 늘 실제 서버입니다(Worker는 따로 DB에 물어봄).
        if (isRpcPath(url.pathname))
          return await handleRpc(request, { health: async () => null, service: async () => rpc });
        if (url.pathname === '/api/health') return json(200, { mode: 'remote' });
        if (url.pathname === '/api/cron/reset' || url.pathname === '/api/cron/daily') {
          // 예약 작업(Worker의 scheduled)이 Authorization: Bearer <CRON_SECRET>을 붙여 부릅니다.
          if (
            !options.cronSecret ||
            !(await sameSecret(
              request.headers.get('authorization') ?? '',
              `Bearer ${options.cronSecret}`,
            ))
          ) {
            return json(401, { code: 'UNAUTHENTICATED', message: '예약 작업만 부를 수 있습니다.' });
          }
          if (url.pathname === '/api/cron/daily') return await daily();
          await (await getServer()).reset();
          return json(200, { reset: true });
        }
        // 새 화면은 tRPC(/api/trpc/live·presence.leave)를 씁니다. /api/live·DELETE /api/presence는 1.5.0까지의 화면,
        // /api/changes·/api/presence(GET·POST)는 0.7.0 전에 열어 둔 탭을 위해 남겨 둡니다.
        if (
          url.pathname === '/api/live' ||
          url.pathname === '/api/changes' ||
          url.pathname.startsWith('/api/presence')
        ) {
          const userId = await authenticate(request);
          if (!userId)
            return json(401, { code: 'UNAUTHENTICATED', message: '로그인이 필요합니다.' });
          if (url.pathname === '/api/live') return await live(request, userId);
          if (url.pathname === '/api/changes') return await changes(url);
          return await presence(request, url, userId);
        }
        const headers: Record<string, string> = {};
        request.headers.forEach((value, key) => (headers[key] = value));
        const result = await (
          await getServer()
        ).handle({
          method: request.method,
          url: url.pathname + url.search,
          headers,
          body: await readBody(request),
        });
        return json(result.status, result.body, result.headers);
      } catch (error) {
        const message =
          error instanceof SyntaxError
            ? '요청 본문이 JSON이 아닙니다.'
            : error instanceof RangeError
              ? error.message
              : '서버에서 문제가 생겼습니다.';
        const badRequest = error instanceof SyntaxError || error instanceof RangeError;
        if (!badRequest)
          console.error(`[sog] 처리하지 못한 오류: ${request.method} ${url.pathname}`, error);
        return json(badRequest ? 400 : 500, {
          code: badRequest ? 'VALIDATION' : 'INTERNAL',
          message,
        });
      }
    },
    close: () => db.close(),
  };
}
