import { PGlite } from '@electric-sql/pglite';
import type { SkuDetail } from '@sog/domain';
import { issueToken } from '@sog/wms-server';
import { createTRPCClient, httpLink, TRPCClientError } from '@trpc/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type ApiHandler, createApiHandler } from './api';
import { fromPglite } from './sql';
import type { AppRouter } from './trpc';

const SECRET = 'test-secret-test-secret-test-secret';

let api: ApiHandler;
let queries: number;
/** 클라이언트가 보낸 요청(방법·주소) */
let sent: string[];

beforeEach(async () => {
  const db = fromPglite(await PGlite.create());
  queries = 0;
  sent = [];
  api = await createApiHandler(
    { ...db, query: (text, params) => (queries++, db.query(text, params)) },
    { authSecret: SECRET },
  );
});

afterEach(async () => {
  vi.restoreAllMocks();
  await api.close();
});

async function tokenOf(user: string): Promise<string> {
  return (await issueToken(SECRET, user, Math.floor(Date.now() / 1000))).token;
}

/** 앱과 같은 tRPC 클라이언트(묶음 없는 httpLink)로 로컬 실제 서버를 부릅니다. */
async function clientAs(user: string | null) {
  const token = user ? await tokenOf(user) : null;
  return createTRPCClient<AppRouter>({
    links: [
      httpLink({
        url: 'https://sog.test/api/trpc',
        headers: () => (token ? { Authorization: `Bearer ${token}` } : {}),
        fetch: async (url, init) => {
          const request = new Request(url, {
            method: init?.method ?? 'GET',
            headers: new Headers(Object.entries(init?.headers ?? {})),
            body: typeof init?.body === 'string' ? init.body : undefined,
          });
          sent.push(`${request.method} ${new URL(request.url).pathname}`);
          return api.handle(request);
        },
      }),
    ],
  });
}

const here = (tabId: string, resource: string) => ({
  tabId,
  app: '백오피스',
  resource,
  editing: true,
  detail: '',
});

describe('tRPC 라우터(/api/trpc)', () => {
  it('상태 확인은 실제 서버 모드를 알린다', async () => {
    const client = await clientAs(null);
    await expect(client.health.query()).resolves.toEqual({ mode: 'remote' });
    expect(sent).toEqual(['GET /api/trpc/health']);
  });

  it('실시간 반영은 요청 하나·쿼리 하나로 접속 신호를 남기고 놓친 변경·접속자·새 순번을 받는다', async () => {
    const kim = await clientAs('u-kim');
    const park = await clientAs('u-park');
    const first = await kim.live.mutate({ after: null, here: here('t1', 'skus/sku-10201') });
    expect(first.items).toEqual([]);

    // 다른 사람이 품목을 고칩니다(업무 API는 그대로 REST).
    const auth = { authorization: `Bearer ${await tokenOf('u-park')}` };
    const detail: SkuDetail = await (
      await api.handle(new Request('https://sog.test/api/skus/sku-10201', { headers: auth }))
    ).json();
    await api.handle(
      new Request('https://sog.test/api/skus/sku-10201', {
        method: 'PATCH',
        headers: {
          ...auth,
          'content-type': 'application/json',
          'if-match': `"${detail.sku.version}"`,
        },
        body: JSON.stringify({ safetyStock: detail.sku.safetyStock + 1 }),
      }),
    );

    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    queries = 0;
    sent = [];
    const second = await park.live.mutate({
      after: first.cursor,
      here: here('t2', 'skus/sku-10201'),
    });
    expect(sent).toEqual(['POST /api/trpc/live']);
    expect(queries).toBe(1);
    expect(second.items.map((item) => [item.by, item.topics.includes('skus/sku-10201')])).toEqual([
      ['u-park', true],
    ]);
    expect(second.items[0]!.at).toMatch(/Z$/);
    expect(second.peers).toContainEqual(
      expect.objectContaining({ tabId: 't1', userId: 'u-kim', editing: true }),
    );
    expect(Number(second.cursor)).toBeGreaterThan(Number(first.cursor));
  });

  it('잘못된 순번·위치는 처음 연결처럼(신호 없이) 처리하고, 로그인하지 않으면 401', async () => {
    const kim = await clientAs('u-kim');
    const start = await kim.live.mutate({ after: null, here: null });
    const odd = await kim.live.mutate({
      after: '1; drop table events',
      here: { ...here('', 'skus/x') },
    });
    expect([odd.items, odd.cursor, odd.peers]).toEqual([[], start.cursor, []]);

    const error = await (
      await clientAs(null)
    ).live
      .mutate({ after: null, here: null })
      .catch((cause: unknown) => cause);
    expect(error).toBeInstanceOf(TRPCClientError);
    expect(error).toMatchObject({ data: { httpStatus: 401, code: 'UNAUTHORIZED' } });
  });

  it('떠나면 자기 탭의 접속 표시만 지운다', async () => {
    const kim = await clientAs('u-kim');
    const lee = await clientAs('u-lee');
    await kim.live.mutate({ after: null, here: here('t1', 'skus/sku-1') });
    // 다른 사람은 내 탭 ID를 알아도 지우지 못합니다.
    await lee.presence.leave.mutate({ tabId: 't1' });
    const seen = await lee.live.mutate({ after: null, here: null });
    expect(seen.peers).toContainEqual(expect.objectContaining({ tabId: 't1' }));
    await kim.presence.leave.mutate({ tabId: 't1' });
    expect((await lee.live.mutate({ after: null, here: null })).peers).toEqual([]);
  });

  it('묶음 요청(batch)은 받지 않아 요청 하나가 호출 하나다', async () => {
    const response = await api.handle(
      new Request('https://sog.test/api/trpc/health,health?batch=1&input={}'),
    );
    expect(response.status).toBe(400);
  });

  it('64KB가 넘는 본문은 413, 응답은 저장하지 않게(no-store) 한다', async () => {
    const response = await api.handle(
      new Request('https://sog.test/api/trpc/live', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ after: null, here: null, pad: 'x'.repeat(70_000) }),
      }),
    );
    expect(response.status).toBe(413);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('처리하지 못한 오류는 문구·스택을 감추고 500으로 답한다', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(api.rpc, 'live').mockRejectedValue(new Error('relation "events" does not exist'));
    const response = await api.handle(
      new Request('https://sog.test/api/trpc/live', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${await tokenOf('u-kim')}`,
        },
        body: JSON.stringify({ after: null, here: null }),
      }),
    );
    expect(response.status).toBe(500);
    const text = await response.text();
    expect(text).toContain('서버에서 문제가 생겼습니다.');
    expect(text).not.toContain('relation');
    expect(text).not.toContain('stack');
    expect(error).toHaveBeenCalled();
  });
});
