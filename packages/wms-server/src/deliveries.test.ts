import type { ChangeEvent, Delivery, DeliveryList, PublicDeliveries } from '@sog/domain';
import { cityOf, deliveryGroup } from '@sog/domain/deliveries';
import { afterEach, describe, expect, it } from 'vitest';
import { issueToken, LOCAL_AUTH_SECRET } from './auth';
import { loadDemoSeed } from './demo-seed';
import { Database } from './idb';
import { createWmsServer, type WmsServer } from './server';

const opened: WmsServer[] = [];
let dbSeq = 0;

async function open(options: Parameters<typeof createWmsServer>[0] = {}): Promise<WmsServer> {
  const server = await createWmsServer({
    dbName: `deliveries-${dbSeq++}`,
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

const REQUEST = {
  recipient: '파리 서점',
  carrier: '온누리항공',
  destination: 'paris',
  via: ['dubai'],
  contents: '종이컵 1000개',
  boxes: 3,
  weightKg: 20,
  eta: '2027-02-01T18:00:00+09:00',
};

const list = async (server: WmsServer) =>
  (await call(server, 'GET', '/api/deliveries')).body as DeliveryList;
const create = async (server: WmsServer, patch: object = {}) =>
  (await call(server, 'POST', '/api/deliveries', { body: { ...REQUEST, ...patch } }))
    .body as Delivery;

afterEach(() => opened.splice(0).forEach((server) => server.close()));

describe('배송 자료', () => {
  it('서울에서 세계 주요 도시와 국내 도시로 가는 배송이 있고, 문제가 있는 것이 위에 온다', async () => {
    const { items, summary } = await list(await open());
    const cities = new Set(items.map((item) => item.destination));
    expect([...cities].filter((id) => !cityOf(id)?.domestic).length).toBeGreaterThanOrEqual(20);
    expect([...cities].every((id) => cityOf(id) !== null)).toBe(true);
    expect(Object.values(summary.groups).every((count) => count > 0)).toBe(true);
    expect(deliveryGroup(items[0]!)).toBe('late');
    // 지나온 기록의 마지막이 지금 단계와 같아야 한다
    for (const item of items) expect(item.events.at(-1)?.stage).toBe(item.stage);
  });

  it('로그인 없이는 도시별 건수만 볼 수 있다', async () => {
    const server = await open();
    const open$ = await call(server, 'GET', '/api/public/deliveries', { user: null });
    expect(open$.status).toBe(200);
    const { cities } = open$.body as PublicDeliveries;
    const total = cities.flatMap((item) => Object.values(item.groups)).reduce((a, b) => a + b, 0);
    expect(total).toBe((await list(server)).items.length);
    // 지도에 놓을 수 있게 도시의 이름과 자리도 준다
    expect(cities).toContainEqual(
      expect.objectContaining({ city: 'london', name: '런던', lat: 51.51, domestic: false }),
    );
    // 거래처, 운송사, 송장 번호가 새지 않는다
    expect(JSON.stringify(open$.body)).not.toMatch(/SH-|항공|해운|상사/);
    expect((await call(server, 'GET', '/api/deliveries', { user: null })).status).toBe(401);
    expect((await call(server, 'GET', '/api/deliveries', { user: 'u-lee' })).status).toBe(403);
  });
});

describe('배송 등록·수정·삭제', () => {
  it('등록하면 다음 번호를 받고, 같은 키로 다시 보내도 하나만 생긴다', async () => {
    const server = await open();
    const before = (await list(server)).items.length;
    const first = await call(server, 'POST', '/api/deliveries', { body: REQUEST, key: 'k1' });
    const again = await call(server, 'POST', '/api/deliveries', { body: REQUEST, key: 'k1' });
    expect(first.status).toBe(201);
    expect((again.body as Delivery).id).toBe((first.body as Delivery).id);
    expect(first.body).toMatchObject({
      stage: 'ready',
      hop: 0,
      version: 1,
      recipient: '파리 서점',
    });
    expect((first.body as Delivery).code).toMatch(/^SH-\d{4}-0043$/);
    expect((await list(server)).items).toHaveLength(before + 1);
  });

  it('맞지 않는 값은 까닭을 알려 주며 거절한다', async () => {
    const server = await open();
    const reject = async (patch: object) =>
      (await call(server, 'POST', '/api/deliveries', { body: { ...REQUEST, ...patch } })).body;
    expect(await reject({ destination: 'atlantis' })).toMatchObject({
      message: '도착 도시를 선택해 주세요.',
    });
    expect(await reject({ via: ['paris'] })).toMatchObject({
      message: '경유지와 도착지가 같습니다.',
    });
    expect(await reject({ via: ['dubai', 'dubai'] })).toMatchObject({
      message: '같은 경유지가 두 번 들어 있습니다.',
    });
    expect(await reject({ boxes: 0 })).toMatchObject({ code: 'VALIDATION' });
  });

  it('단계와 문제를 바꾸면 지나온 길에 남고, 처음 예정은 그대로다', async () => {
    const server = await open();
    const events: ChangeEvent[] = [];
    server.subscribe((event) => events.push(event));
    const made = await create(server);
    const patch = (version: number, body: object) =>
      call(server, 'PATCH', `/api/deliveries/${made.id}`, { ifMatch: version, body });
    const hub = (await patch(1, { stage: 'hub_arrived', note: '환적 대기' })).body as Delivery;
    expect(hub).toMatchObject({ hop: 1, version: 2 });
    expect(hub.events.at(-1)).toMatchObject({ place: '두바이', note: '환적 대기', by: 'u-kim' });
    const late = (await patch(2, { issue: 'delayed', eta: '2027-02-03T18:00:00+09:00' }))
      .body as Delivery;
    expect(deliveryGroup(late)).toBe('late');
    expect(late.firstEta).toBe(made.eta);
    // 상태가 그대로면 기록을 늘리지 않는다
    const renamed = (await patch(3, { recipient: '파리 책방' })).body as Delivery;
    expect(renamed.events).toHaveLength(late.events.length);
    expect(events.at(-1)?.topics).toEqual(['deliveries', `deliveries/${made.id}`]);
  });

  it('경로에 맞지 않는 단계로는 바꿀 수 없다', async () => {
    const server = await open();
    const direct = await create(server, { via: [] });
    const busan = await create(server, { via: [], destination: 'busan' });
    const patch = async (id: string, body: object) =>
      (await call(server, 'PATCH', `/api/deliveries/${id}`, { ifMatch: 1, body })).body;
    expect(await patch(direct.id, { stage: 'hub_arrived' })).toMatchObject({
      message: '경유지 단계로 바꾸려면 경유지가 있어야 합니다.',
    });
    expect(await patch(busan.id, { stage: 'customs' })).toMatchObject({
      message: '국내 배송에는 통관이 없습니다.',
    });
  });

  it('먼저 고친 사람이 있으면 412와 최신 내용을 돌려주고 덮어쓰지 않는다', async () => {
    const server = await open();
    const made = await create(server);
    const url = `/api/deliveries/${made.id}`;
    await call(server, 'PATCH', url, { ifMatch: 1, user: 'u-park', body: { boxes: 9 } });
    const mine = await call(server, 'PATCH', url, { ifMatch: 1, body: { boxes: 5 } });
    expect(mine.status).toBe(412);
    expect(mine.body).toMatchObject({ code: 'VERSION_CONFLICT', current: { boxes: 9 } });
    expect((await call(server, 'DELETE', url, { ifMatch: 1 })).status).toBe(412);
  });

  it('지우면 사라지고 누가 지웠는지 남으며, 지운 번호는 다시 쓰지 않는다', async () => {
    const server = await open();
    const first = await create(server);
    const second = await create(server);
    const url = `/api/deliveries/${first.id}`;
    expect((await call(server, 'DELETE', url, { ifMatch: 1 })).status).toBe(204);
    expect((await call(server, 'GET', url)).status).toBe(404);
    const feed = (await call(server, 'GET', '/api/activity?kind=delivery&limit=10')).body as {
      items: { kind: string; message: string }[];
    };
    expect(feed.items.find((item) => item.kind === 'delivery.deleted')?.message).toContain(
      first.code,
    );
    const third = await create(server);
    expect(Number(third.code.slice(-4))).toBe(Number(second.code.slice(-4)) + 1);
  });
});

describe('이미 쓰던 서버에 배송 채우기', () => {
  it('앞 버전의 데이터는 그대로 두고 배송만 한 번 채운다', async () => {
    const dbName = `upgrade-${dbSeq++}`;
    const storage = () => Database.open(dbName);
    const first = await open({ storage: await storage() });
    await call(first, 'PATCH', '/api/skus/sku-10201', { ifMatch: 1, body: { safetyStock: 77 } });
    const raw = await storage();
    await raw.write([
      { store: 'deliveries', clear: true },
      { store: 'meta', put: { id: 'seed', version: 6 } as { id: string } },
    ]);

    const next = await open({ storage: await storage() });
    const { items } = await list(next);
    expect(items.length).toBeGreaterThan(0);
    const sku = (await call(next, 'GET', '/api/skus/sku-10201')).body as {
      sku: { version: number };
    };
    const before = (await call(first, 'GET', '/api/skus/sku-10201')).body as {
      sku: { version: number };
    };
    expect(sku.sku.version).toBe(before.sku.version);

    // 모두 지운 뒤 다시 열어도 되살아나지 않는다
    for (const item of items)
      await call(next, 'DELETE', `/api/deliveries/${item.id}`, { ifMatch: item.version });
    const again = await open({ storage: await storage() });
    expect((await list(again)).items).toEqual([]);
    raw.close();
  });
});
