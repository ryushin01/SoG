import type {
  Movement,
  SkuDetail,
  Transfer,
  TransferList,
  TransferRow,
  WarehouseItem,
} from '@sog/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { issueToken, LOCAL_AUTH_SECRET } from './auth';
import { loadDemoSeed } from './demo-seed';
import { createWmsServer, type WmsServer } from './server';

const opened: WmsServer[] = [];
let dbSeq = 0;

async function open(options: Parameters<typeof createWmsServer>[0] = {}): Promise<WmsServer> {
  const server = await createWmsServer({
    dbName: `transfers-${dbSeq++}`,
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
  (await call(server, 'GET', '/api/transfers')).body as TransferList;
const items = async (server: WmsServer, warehouse: string) =>
  (
    (await call(server, 'GET', `/api/warehouses/${warehouse}/items`)).body as {
      items: WarehouseItem[];
    }
  ).items;
const freeOf = async (server: WmsServer, warehouse: string, skuId: string) =>
  (await items(server, warehouse)).find((item) => item.skuId === skuId)?.free ?? 0;
const send = (server: WmsServer, body: object) =>
  call(server, 'POST', '/api/transfers', { body: { eta: '2027-02-01T18:00:00+09:00', ...body } });
const receive = (
  server: WmsServer,
  transfer: Transfer | TransferRow,
  body: object,
  ifMatch?: number,
) =>
  call(server, 'POST', `/api/transfers/${transfer.id}/receive`, {
    ifMatch: ifMatch ?? transfer.version,
    body,
  });

afterEach(() => opened.splice(0).forEach((server) => server.close()));

describe('창고 이동', () => {
  it('초기 자료: 받을 차례가 맨 위에 오고, 지표가 목록과 맞다', async () => {
    const { items: rows, summary } = await list(await open());
    expect(rows[0]).toMatchObject({ state: 'arrived', to: 'rotterdam', qty: 420 });
    expect(rows.map((item) => item.state)).toEqual([
      'arrived',
      'moving',
      'moving',
      'short',
      'received',
    ]);
    expect(summary).toMatchObject({
      moving: 3,
      movingQty: 1240,
      fromHome: 980,
      arrived: 1,
      arrivedAt: '로테르담 거점',
      short: 1,
    });
  });

  it('평택에서 보내면 재고가 바로 줄고, 거점에서 받은 만큼 거점 재고가 는다', async () => {
    const server = await open();
    const [item] = await items(server, 'pyeongtaek');
    const { skuId } = item!;
    const there = await freeOf(server, 'rotterdam', skuId);
    const made = await send(server, {
      from: 'pyeongtaek',
      to: 'rotterdam',
      lines: [{ skuId, qty: 5 }],
    });
    expect(made.status).toBe(201);
    const transfer = made.body as Transfer;
    expect(await freeOf(server, 'pyeongtaek', skuId)).toBe(item!.free - 5);
    expect(await freeOf(server, 'rotterdam', skuId)).toBe(there);
    const { items: moves } = (await call(server, 'GET', `/api/movements?skuId=${skuId}`)).body as {
      items: Movement[];
    };
    expect(moves.some((move) => move.ref === transfer.code && move.type === 'shipment')).toBe(true);

    const lines = [{ skuId, received: 4 }];
    expect((await receive(server, transfer, { lines }, 9)).status).toBe(412);
    expect((await receive(server, transfer, { lines: [] })).status).toBe(400);
    expect((await receive(server, transfer, { lines })).status).toBe(200);
    expect(await freeOf(server, 'rotterdam', skuId)).toBe(there + 4);
    expect((await receive(server, transfer, { lines }, 2)).status).toBe(409);
    const after = (await list(server)).items.find((row) => row.id === transfer.id)!;
    expect(after).toMatchObject({ state: 'short', received: 4 });
  });

  it('평택으로 받으면 고른 로케이션의 재고에 더한다', async () => {
    const server = await open();
    const row = (await list(server)).items.find((item) => item.to === 'pyeongtaek')!;
    const { skuId, qty } = row.lines[0]!;
    const lines = [{ skuId, received: qty }];
    expect((await receive(server, row, { lines })).status).toBe(400);
    const { locations } = (await call(server, 'GET', '/api/reference')).body as {
      locations: { id: string }[];
    };
    const locationId = locations.at(-1)!.id;
    const at = async () =>
      ((await call(server, 'GET', `/api/skus/${skuId}`)).body as SkuDetail).stocks.find(
        (stock) => stock.locationId === locationId,
      )?.onHand ?? 0;
    const before = await at();
    expect((await receive(server, row, { lines, locationId })).status).toBe(200);
    expect(await at()).toBe(before + qty);
  });

  it('모자라거나 같은 창고거나 품목이 겹치면 거절하고 재고를 그대로 둔다', async () => {
    const server = await open();
    const [home] = await items(server, 'pyeongtaek');
    const [depot] = await items(server, 'singapore');
    const line = (item: WarehouseItem, qty: number) => ({ skuId: item.skuId, qty });
    const status = async (body: object) => (await send(server, body)).status;
    const route = { from: 'pyeongtaek', to: 'singapore' };
    expect(await status({ ...route, lines: [line(home!, home!.free + 1)] })).toBe(409);
    expect(
      await status({ from: 'singapore', to: 'rotterdam', lines: [line(depot!, depot!.free + 1)] }),
    ).toBe(409);
    expect(await status({ ...route, to: 'pyeongtaek', lines: [line(home!, 1)] })).toBe(400);
    expect(await status({ ...route, lines: [line(home!, 1), line(home!, 1)] })).toBe(400);
    expect(await status({ ...route, lines: [] })).toBe(400);
    expect(await freeOf(server, 'pyeongtaek', home!.skuId)).toBe(home!.free);
    expect(await status({ from: 'singapore', to: 'rotterdam', lines: [line(depot!, 2)] })).toBe(
      201,
    );
    expect(await freeOf(server, 'singapore', depot!.skuId)).toBe(depot!.free - 2);
    expect((await call(server, 'GET', '/api/warehouses/없음/items')).status).toBe(404);
    expect((await call(server, 'GET', '/api/transfers', { user: 'u-lee' })).status).toBe(403);
  });
});
