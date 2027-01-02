import type { GoodsReturn, Movement, ReturnList, SkuDetail } from '@sog/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { issueToken, LOCAL_AUTH_SECRET } from './auth';
import { loadDemoSeed } from './demo-seed';
import { createWmsServer, type WmsServer } from './server';

const opened: WmsServer[] = [];
let dbSeq = 0;

async function open(options: Parameters<typeof createWmsServer>[0] = {}): Promise<WmsServer> {
  const server = await createWmsServer({
    dbName: `returns-${dbSeq++}`,
    seed: loadDemoSeed,
    ...options,
  });
  opened.push(server);
  return server;
}

async function call(
  server: WmsServer,
  method: string,
  url: string,
  options: { body?: unknown; ifMatch?: number; user?: string | null; key?: string } = {},
) {
  const user = options.user === undefined ? 'u-kim' : options.user;
  const token =
    user && (await issueToken(LOCAL_AUTH_SECRET, user, Math.floor(Date.now() / 1000))).token;
  return server.handle({
    method,
    url,
    body: options.body,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.ifMatch === undefined ? {} : { 'If-Match': `"${options.ifMatch}"` }),
      ...(options.key ? { 'Idempotency-Key': options.key } : {}),
    },
  });
}

const list = async (server: WmsServer) =>
  (await call(server, 'GET', '/api/returns')).body as ReturnList;
const stockOf = async (server: WmsServer, skuId: string, locationId: string) =>
  ((await call(server, 'GET', `/api/skus/${skuId}`)).body as SkuDetail).stocks.find(
    (stock) => stock.locationId === locationId,
  )?.onHand ?? 0;

async function create(server: WmsServer, patch: object = {}) {
  const { skuId } = (await list(server)).items[0]!;
  const body = {
    sender: '광주 전기 재료',
    skuId,
    qty: 6,
    reason: 'changed_mind',
    place: '대전 물류소',
    expectedAt: '2027-02-01T18:00:00+09:00',
    ...patch,
  };
  return call(server, 'POST', '/api/returns', { body });
}
const arrive = (server: WmsServer, item: GoodsReturn) =>
  call(server, 'POST', `/api/returns/${item.id}/arrive`, { ifMatch: item.version });

afterEach(() => opened.splice(0).forEach((server) => server.close()));

describe('반품', () => {
  it('초기 자료에 세 상태가 모두 있고, 끝난 것은 처리 수량의 합이 맞다', async () => {
    const { items, summary } = await list(await open());
    expect(new Set(items.map((item) => item.stage))).toEqual(
      new Set(['coming', 'waiting', 'done']),
    );
    expect(summary.coming).toBe(items.filter((item) => item.stage === 'coming').length);
    for (const item of items.filter(({ stage }) => stage === 'done'))
      expect(item.restocked + item.quarantined + item.discarded).toBe(item.qty);
  });

  it('등록 → 도착 → 검수를 거치면 재입고한 만큼만 재고가 늘고 이동 기록이 남는다', async () => {
    const server = await open();
    const made = await create(server);
    expect(made.status).toBe(201);
    const item = made.body as GoodsReturn;
    const here = (await arrive(server, item)).body as GoodsReturn;
    expect(here).toMatchObject({ stage: 'waiting', version: 2 });

    const { stocks } = (await call(server, 'GET', `/api/skus/${item.skuId}`)).body as SkuDetail;
    const locationId = stocks[0]!.locationId;
    const before = await stockOf(server, item.skuId, locationId);
    const inspected = await call(server, 'POST', `/api/returns/${item.id}/inspect`, {
      ifMatch: here.version,
      body: { restocked: 4, quarantined: 1, discarded: 1, locationId, note: '상자 눌림' },
    });
    expect(inspected.body).toMatchObject({ stage: 'done', restocked: 4, inspectedBy: 'u-kim' });
    expect(await stockOf(server, item.skuId, locationId)).toBe(before + 4);
    const { items } = (await call(server, 'GET', `/api/movements?skuId=${item.skuId}`)).body as {
      items: Movement[];
    };
    expect(items).toContainEqual(expect.objectContaining({ ref: item.code, qty: 4 }));

    // 검수를 마친 뒤에는 다시 검수하거나 지울 수 없다
    const done = inspected.body as GoodsReturn;
    const again = { ifMatch: done.version, body: { restocked: 0, quarantined: 6, discarded: 0 } };
    expect((await call(server, 'POST', `/api/returns/${item.id}/inspect`, again)).status).toBe(409);
    const removed = await call(server, 'DELETE', `/api/returns/${item.id}`, {
      ifMatch: done.version,
    });
    expect(removed.status).toBe(409);
  });

  it('재고가 없던 로케이션에도 넣을 수 있다', async () => {
    const server = await open();
    const waiting = (await list(server)).items.find((item) => item.stage === 'waiting')!;
    const { stocks } = (await call(server, 'GET', `/api/skus/${waiting.skuId}`)).body as SkuDetail;
    const used = new Set(stocks.map((stock) => stock.locationId));
    const { locations } = (await call(server, 'GET', '/api/reference')).body as {
      locations: { id: string }[];
    };
    const empty = locations.find((location) => !used.has(location.id))!.id;
    const body = { restocked: waiting.qty, quarantined: 0, discarded: 0, locationId: empty };
    const url = `/api/returns/${waiting.id}/inspect`;
    expect((await call(server, 'POST', url, { ifMatch: waiting.version, body })).status).toBe(200);
    expect(await stockOf(server, waiting.skuId, empty)).toBe(waiting.qty);
  });

  it('합이 다르거나, 넣을 곳이 없거나, 차례가 아니거나, 그사이 바뀌었으면 거절한다', async () => {
    const server = await open();
    const item = (await create(server)).body as GoodsReturn;
    const inspect = (ifMatch: number, restocked: number, quarantined: number) =>
      call(server, 'POST', `/api/returns/${item.id}/inspect`, {
        ifMatch,
        body: { restocked, quarantined, discarded: 0 },
      });
    expect((await inspect(1, 0, 6)).status).toBe(409);
    await arrive(server, item);
    expect((await arrive(server, item)).status).toBe(412);
    expect((await arrive(server, { ...item, version: 2 })).status).toBe(409);
    expect((await inspect(1, 0, 6)).status).toBe(412);
    expect((await inspect(2, 0, 5)).status).toBe(400);
    expect((await inspect(2, 6, 0)).status).toBe(400);
    expect((await create(server, { qty: 0 })).status).toBe(400);
    expect((await create(server, { skuId: 'sku-none' })).status).toBe(404);
  });

  it('검수 전에는 지울 수 있고, 관리자만 볼 수 있다', async () => {
    const server = await open();
    const item = (await create(server)).body as GoodsReturn;
    const removed = await call(server, 'DELETE', `/api/returns/${item.id}`, { ifMatch: 1 });
    expect(removed.status).toBe(204);
    expect((await list(server)).items.some(({ id }) => id === item.id)).toBe(false);
    expect((await call(server, 'GET', '/api/returns', { user: 'u-lee' })).status).toBe(403);
    expect((await call(server, 'GET', '/api/returns', { user: null })).status).toBe(401);
  });
});
