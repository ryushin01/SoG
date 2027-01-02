import type { Delivery, OrderDetail, PackView, TripView } from '@sog/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { issueToken, LOCAL_AUTH_SECRET } from './auth';
import { loadDemoSeed } from './demo-seed';
import { Database } from './idb';
import { createWmsServer, type WmsServer } from './server';

const opened: WmsServer[] = [];
let dbSeq = 0;

async function open(options: Parameters<typeof createWmsServer>[0] = {}): Promise<WmsServer> {
  const server = await createWmsServer({
    dbName: `shipping-${dbSeq++}`,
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

const packs = async (server: WmsServer, query = '') =>
  ((await call(server, 'GET', `/api/packs${query}`)).body as { items: PackView[] }).items;
const trips = async (server: WmsServer) =>
  ((await call(server, 'GET', '/api/trips', { user: 'u-lee' })).body as { items: TripView[] })
    .items;
const close = (server: WmsServer, pack: { id: string }, no: number, options: object = {}) =>
  call(server, 'POST', `/api/packs/${pack.id}/boxes/${no}/close`, {
    user: 'u-lee',
    body: { size: 'medium', weightKg: 4.2 },
    ...options,
  });
const loadBox = (server: WmsServer, trip: TripView, deliveryId: string, no: number) =>
  call(server, 'PUT', `/api/trips/${trip.id}/loads/${deliveryId}/${no}`, { user: 'u-lee' });
const delivery = async (server: WmsServer, id: string) =>
  (await call(server, 'GET', `/api/deliveries/${id}`)).body as Delivery;

const TRIP = { bound: '인천', vehicle: '5톤 트럭', dock: 2, departAt: '2027-02-01T16:30:00+09:00' };
const DELIVERY = {
  recipient: '파리 서점',
  carrier: '온누리항공',
  destination: 'paris',
  via: [],
  contents: '종이컵 1000개',
  boxes: 2,
  weightKg: 20,
  eta: '2027-02-01T18:00:00+09:00',
};

afterEach(() => opened.splice(0).forEach((server) => server.close()));

describe('포장', () => {
  it('초기 자료의 포장은 배송의 상자 수와 맞고, 닫은 상자와 남은 상자가 섞여 있다', async () => {
    const server = await open();
    const items = await packs(server);
    expect(items).toHaveLength(3);
    for (const pack of items)
      expect((await delivery(server, pack.deliveryId)).boxes).toBe(pack.boxes.length);
    expect(items[0]!.boxes[0]!.closedAt).not.toBeNull();
    expect(items[0]!.boxes.at(-1)!.closedAt).toBeNull();
  });

  it('상자를 모두 닫으면 배송의 무게가 실제 값이 되고 지나온 길에 남는다', async () => {
    const server = await open();
    const pack = (await packs(server)).find((item) => item.boxes.every((box) => !box.closedAt))!;
    for (const box of pack.boxes) expect((await close(server, pack, box.no)).status).toBe(200);
    const after = await delivery(server, pack.deliveryId);
    expect(after.weightKg).toBe(Math.round(pack.boxes.length * 4.2));
    expect(after.events.at(-1)).toMatchObject({ note: '포장을 마쳤습니다.', by: 'u-lee' });
    // 다 담은 포장은 현장 목록에서 빠지고, 배송으로 찾으면 나온다
    expect((await packs(server)).some((item) => item.id === pack.id)).toBe(false);
    expect(await packs(server, `?deliveryId=${pack.deliveryId}`)).toHaveLength(1);
  });

  it('같은 상자는 한 번만 닫고, 다시 보낸 같은 요청에는 같은 답을 준다', async () => {
    const server = await open();
    const pack = (await packs(server))[0]!;
    const no = pack.boxes.find((box) => !box.closedAt)!.no;
    expect((await close(server, pack, no, { body: { size: 'medium', weightKg: 0 } })).status).toBe(
      400,
    );
    expect((await close(server, pack, no, { key: 'same' })).status).toBe(200);
    expect((await close(server, pack, no, { key: 'same' })).status).toBe(200);
    expect((await close(server, pack, no, { key: 'other' })).status).toBe(409);
    expect((await close(server, pack, 99)).status).toBe(404);
  });

  it('출고한 지시로 배송을 등록하면 집은 만큼 포장이 생기고, 배송을 지우면 다시 등록할 수 있다', async () => {
    const server = await open();
    const { items } = (await call(server, 'GET', '/api/orders?status=picked,reserved')).body as {
      items: { id: string; status: string; version: number }[];
    };
    const order = items.find((item) => item.status === 'picked')!;
    const waiting = items.find((item) => item.status === 'reserved')!;
    const register = (orderId: string) =>
      call(server, 'POST', '/api/deliveries', { body: { ...DELIVERY, orderId } });
    expect((await register(waiting.id)).status).toBe(409);
    await call(server, 'POST', `/api/orders/${order.id}/ship`, { ifMatch: order.version });
    const made = (await register(order.id)).body as Delivery;
    const [pack] = await packs(server, `?deliveryId=${made.id}`);
    const { order: shipped, route } = (await call(server, 'GET', `/api/orders/${order.id}`))
      .body as OrderDetail;
    expect(shipped.deliveryId).toBe(made.id);
    const packed = pack!.boxes.flatMap((box) => box.lines).reduce((sum, line) => sum + line.qty, 0);
    expect(packed).toBe(route.reduce((sum, item) => sum + (item.pickedQty ?? 0), 0));
    expect(made.boxes).toBe(pack!.boxes.length);
    expect((await register(order.id)).status).toBe(409);

    await call(server, 'DELETE', `/api/deliveries/${made.id}`, { ifMatch: made.version });
    expect(await packs(server, `?deliveryId=${made.id}`)).toEqual([]);
    expect((await register(order.id)).status).toBe(201);
  });
});

describe('운송편', () => {
  it('상자를 모두 실어야 출발하고, 출발하면 배송이 수거된 것으로 바뀐다', async () => {
    const server = await open();
    const trip = (await trips(server)).find((item) => item.bound === '광주')!;
    const { deliveryId, boxes } = trip.loads[0]!;
    const depart = async () => {
      const { version } = (await trips(server)).find((item) => item.id === trip.id)!;
      return call(server, 'POST', `/api/trips/${trip.id}/depart`, {
        user: 'u-lee',
        ifMatch: version,
      });
    };
    expect((await depart()).status).toBe(409);
    for (let no = 1; no <= boxes; no++)
      expect((await loadBox(server, trip, deliveryId, no)).status).toBe(200);
    // 두 번 찍어도 한 번만 센다
    expect((await loadBox(server, trip, deliveryId, 1)).status).toBe(200);
    expect((await loadBox(server, trip, deliveryId, boxes + 1)).status).toBe(400);
    expect(
      (await call(server, 'POST', `/api/trips/${trip.id}/depart`, { ifMatch: 1 })).status,
    ).toBe(412);
    expect((await depart()).status).toBe(200);
    expect(await delivery(server, deliveryId)).toMatchObject({ stage: 'collected' });
    expect((await depart()).status).toBe(409);
    expect((await loadBox(server, trip, deliveryId, 1)).status).toBe(409);
    expect((await trips(server)).at(-1)!.id).toBe(trip.id);
  });

  it('포장 중이거나 이미 나갔거나 다른 편에 있는 배송은 배정할 수 없다', async () => {
    const server = await open();
    const create = (deliveryIds: string[], user = 'u-kim') =>
      call(server, 'POST', '/api/trips', { user, body: { ...TRIP, deliveryIds } });
    const packing = (await packs(server))[0]!.deliveryId;
    const taken = (await trips(server))[0]!.loads[0]!.deliveryId;
    expect((await create([])).status).toBe(400);
    expect((await create([packing])).status).toBe(409);
    expect((await create([taken])).status).toBe(409);
    const made = (await call(server, 'POST', '/api/deliveries', { body: DELIVERY }))
      .body as Delivery;
    expect((await create([made.id], 'u-lee')).status).toBe(403);
    const trip = (await create([made.id])).body as TripView;
    expect(trip).toMatchObject({ bound: '인천', loads: [{ deliveryId: made.id, loaded: [] }] });
    expect((await loadBox(server, trip, taken, 1)).status).toBe(409);
    const removed = await call(server, 'DELETE', `/api/trips/${trip.id}`, { ifMatch: 1 });
    expect(removed.status).toBe(204);
    expect((await create([made.id])).status).toBe(201);
  });
});

describe('이미 쓰던 서버에 포장 채우기', () => {
  // 1.13.0까지의 배송만 있던 서버(7·8)와, 1.14.0이 배송 없이 포장만 채운 서버(9)
  it.each([8, 9])('시드 %i의 서버에 포장과 딸린 배송을 함께 채운다', async (version) => {
    const dbName = `shipping-upgrade-${dbSeq++}`;
    const storage = () => Database.open(dbName);
    const first = await open({ storage: await storage() });
    const linked = (await packs(first)).map((pack) => pack.deliveryId);
    const raw = await storage();
    await raw.write([
      ...linked.map((id) => ({ store: 'deliveries' as const, delete: id })),
      ...(version === 8 ? [{ store: 'packs' as const, clear: true as const }] : []),
      { store: 'meta', put: { id: 'seed', version } as { id: string } },
    ]);

    const next = await open({ storage: await storage() });
    const filled = await packs(next);
    expect(filled.map((pack) => pack.deliveryId)).toEqual(linked);

    // 배송을 지우면 포장도 함께 사라지고, 다시 열어도 되살아나지 않는다
    for (const id of linked)
      await call(next, 'DELETE', `/api/deliveries/${id}`, {
        ifMatch: (await delivery(next, id)).version,
      });
    const again = await open({ storage: await storage() });
    expect(await packs(again)).toEqual([]);
    raw.close();
  });
});

describe('이미 쓰던 서버의 계정 이름 바꾸기', () => {
  it('기록은 그대로 두고 계정과 글 속의 옛 이름만 한 번 바꾼다', async () => {
    const dbName = `rename-upgrade-${dbSeq++}`;
    const storage = () => Database.open(dbName);
    await open({ storage: await storage() });
    const raw = await storage();
    const all = async () =>
      JSON.stringify(
        await Promise.all(
          (['users', 'history', 'activity'] as const).map((store) => raw.all(store)),
        ),
      );
    const fresh = await all();
    const [one] = await raw.all('activity');
    const mine = { ...one, id: 'ac-mine', message: '김하늘님이 직접 남긴 기록' };
    await raw.write([
      {
        store: 'users',
        put: { id: 'u-park', name: '박도윤', role: 'manager', team: '센터장' } as { id: string },
      },
      { store: 'activity', put: mine },
      { store: 'meta', put: { id: 'seed', version: 12 } as { id: string } },
    ]);

    await open({ storage: await storage() });
    expect(await raw.get('users', 'u-park')).toMatchObject({ name: '유신', team: '센터장' });
    expect(await raw.get('activity', 'ac-mine')).toMatchObject({
      ...mine,
      message: '신하늘님이 직접 남긴 기록',
    });
    await raw.write([{ store: 'activity', delete: 'ac-mine' }]);
    expect(await all()).toBe(fresh);
    raw.close();
  });
});
