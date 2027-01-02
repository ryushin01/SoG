import type {
  ChangeEvent,
  CountTaskDetail,
  DashboardKpis,
  HistoryEntry,
  LocationDetail,
  LocationOverview,
  Movement,
  OrderDetail,
  OrderSummary,
  ShipmentOrder,
  StockLevel,
  Page,
  SkuDetail,
  SkuSummary,
  Zone,
} from '@sog/domain';
import { SKU_PAGE_MAX } from '@sog/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEMO_PASSWORD, issueToken, LOCAL_AUTH_SECRET } from './auth';
import type { StoreName } from './idb';
import { loadDemoSeed } from './demo-seed';
import { generateSeed } from './seed-generator';
import { createWmsServer, type WmsServer } from './server';
import type { Storage } from './storage';

const opened: WmsServer[] = [];
let dbSeq = 0;

/** 같은 DB를 여는 서버 여러 개 = 같은 브라우저의 탭 여러 개 */
async function tabs(count: number) {
  const dbName = `test-${dbSeq++}`;
  const servers: WmsServer[] = [];
  for (let i = 0; i < count; i++)
    servers.push(await createWmsServer({ dbName, seed: loadDemoSeed }));
  opened.push(...servers);
  return servers;
}

/** 로그인한 사용자로 요청합니다. user: null이면 토큰 없이 보냅니다. */
async function call(
  server: WmsServer,
  method: string,
  url: string,
  options: {
    body?: unknown;
    ifMatch?: number;
    user?: string | null;
    key?: string;
    token?: string;
  } = {},
) {
  const user = options.user === undefined ? 'u-kim' : options.user;
  const token =
    options.token ??
    (user
      ? (await issueToken(LOCAL_AUTH_SECRET, user, Math.floor(Date.now() / 1000))).token
      : undefined);
  return server.handle({
    method,
    url,
    body: options.body,
    headers: {
      Authorization: token ? `Bearer ${token}` : undefined,
      'If-Match': options.ifMatch === undefined ? undefined : `"${options.ifMatch}"`,
      'Idempotency-Key': options.key,
    },
  });
}

afterEach(() => {
  opened.splice(0).forEach((server) => server.close());
});

async function firstStock(server: WmsServer, minAvailable = 10) {
  const list = (await call(server, 'GET', '/api/skus?size=100')).body as Page<SkuSummary>;
  for (const sku of list.items) {
    const detail = (await call(server, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
    const stock = detail.stocks.find((s) => s.onHand - s.reserved >= minAvailable);
    if (stock) return { sku, stock };
  }
  throw new Error('재고가 있는 품목이 없습니다.');
}

describe('조회', () => {
  it('처음 열면 데모 데이터를 넣고 품목을 페이지로 돌려준다', async () => {
    const [server] = await tabs(1);
    const response = await call(server!, 'GET', '/api/skus?size=10&sort=onHand&dir=desc');
    const page = response.body as Page<SkuSummary>;
    expect(response.status).toBe(200);
    expect(page.total).toBe(120);
    expect(page.items).toHaveLength(10);
    expect(page.items[0]!.onHand).toBeGreaterThanOrEqual(page.items[9]!.onHand);
  });

  it('바코드로 품목을 찾는다', async () => {
    const [server] = await tabs(1);
    const all = (await call(server!, 'GET', '/api/skus?size=1')).body as Page<SkuSummary>;
    const barcode = all.items[0]!.barcode;
    const found = (await call(server!, 'GET', `/api/skus?q=${barcode}`)).body as Page<SkuSummary>;
    expect(found.items.map((sku) => sku.barcode)).toEqual([barcode]);
  });
});

describe('창고 도면', () => {
  it('로케이션마다 수량·상태·실사 중 여부를 돌려준다', async () => {
    const [server] = await tabs(1);
    const { items } = (await call(server!, 'GET', '/api/locations/overview')).body as {
      items: LocationOverview[];
    };
    expect(items).toHaveLength(132);
    expect(items.some((item) => item.status === 'empty')).toBe(true);
    // ct-003(A구역 2통로)이 진행 중
    expect(
      items.find((item) => item.location.code.startsWith('A-02-') && item.units > 0)!.countingTask,
    ).toMatch(/^CC-/);
    expect(
      items
        .filter((item) => item.location.zone === 'A' && item.location.aisle === 1)
        .every((i) => i.countingTask === null),
    ).toBe(true);
  });

  it('마지막 수량까지 출고해 0이 된 로케이션은 비어 있음이 아니라 품절로 표시한다', async () => {
    const [server] = await tabs(1);
    const list = (await call(server!, 'GET', `/api/skus?size=${SKU_PAGE_MAX}`))
      .body as Page<SkuSummary>;
    // 로케이션 한 곳에만 있는 품목을 골라 그 재고를 모두 출고합니다(품목 전체에서 찾음).
    for (const sku of list.items) {
      const detail = (await call(server!, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
      if (
        detail.stocks.length !== 1 ||
        detail.stocks[0]!.reserved > 0 ||
        detail.stocks[0]!.onHand < 1
      )
        continue;
      const stock = detail.stocks[0]!;
      const others = (
        (await call(server!, 'GET', `/api/locations/${stock.locationId}`)).body as LocationDetail
      ).items;
      if (others.length !== 1) continue;
      const shipped = await call(server!, 'POST', '/api/movements', {
        body: {
          type: 'shipment',
          skuId: sku.id,
          fromLocationId: stock.locationId,
          qty: stock.onHand,
          reason: '전량 출고',
        },
      });
      expect(shipped.body).toEqual(expect.objectContaining({ type: 'shipment' }));
      const { items } = (await call(server!, 'GET', '/api/locations/overview')).body as {
        items: LocationOverview[];
      };
      const cell = items.find((item) => item.location.id === stock.locationId)!;
      expect(cell.units).toBe(0);
      expect(cell.skuCount).toBe(0);
      expect(cell.status).toBe('out');
      return;
    }
    throw new Error('조건에 맞는 품목이 없습니다.');
  });

  it('로케이션 상세는 수량이 많은 품목부터 보여 준다', async () => {
    const [server] = await tabs(1);
    const { items } = (await call(server!, 'GET', '/api/locations/overview')).body as {
      items: LocationOverview[];
    };
    const busy = items.find((item) => item.skuCount > 1)!;
    const detail = (await call(server!, 'GET', `/api/locations/${busy.location.id}`))
      .body as LocationDetail;
    expect(detail.items).toHaveLength(busy.skuCount);
    expect(detail.items[0]!.onHand).toBeGreaterThanOrEqual(detail.items.at(-1)!.onHand);
  });
});

describe('낙관적 잠금', () => {
  it('버전 없이 수정하면 428로 거절한다', async () => {
    const [server] = await tabs(1);
    const response = await call(server!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 5 },
    });
    expect(response.status).toBe(428);
  });

  it('두 사용자가 같은 버전으로 저장하면 뒤의 저장은 412와 최신 값을 받는다', async () => {
    const [a, b] = await tabs(2);
    const detail = (await call(a!, 'GET', '/api/skus/sku-10201')).body as SkuDetail;
    const version = detail.sku.version;

    const first = await call(a!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 11 },
      ifMatch: version,
    });
    const second = await call(b!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 99 },
      ifMatch: version,
      user: 'u-park',
    });

    expect(first.status).toBe(200);
    expect(first.headers['ETag']).toBe(`"${version + 1}"`);
    expect(second.status).toBe(412);
    const conflict = second.body as { code: string; current: SkuDetail };
    expect(conflict.code).toBe('VERSION_CONFLICT');
    expect(conflict.current.sku.safetyStock).toBe(11);
  });
});

describe('재고 이동의 동시성', () => {
  it('두 탭이 동시에 가용 재고를 넘게 출고하면 하나만 성공한다', async () => {
    const [a, b] = await tabs(2);
    const { sku, stock } = await firstStock(a!);
    const free = stock.onHand - stock.reserved;
    const qty = Math.floor(free / 2) + 1;
    const body = {
      type: 'shipment',
      skuId: sku.id,
      fromLocationId: stock.locationId,
      qty,
      reason: '동시 출고',
    };

    const results = await Promise.all([
      call(a!, 'POST', '/api/movements', { body }),
      call(b!, 'POST', '/api/movements', { body, user: 'u-park' }),
    ]);

    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const after = (await call(a!, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
    expect(after.stocks.find((s) => s.id === stock.id)!.onHand).toBe(stock.onHand - qty);
  });

  it('같은 멱등 키로 다시 보내면 이동을 한 번만 반영한다', async () => {
    const [server] = await tabs(1);
    const { sku, stock } = await firstStock(server!);
    const body = {
      type: 'receipt',
      skuId: sku.id,
      toLocationId: stock.locationId,
      qty: 5,
      reason: '재전송 확인',
    };

    const first = await call(server!, 'POST', '/api/movements', { body, key: 'k-1' });
    const replay = await call(server!, 'POST', '/api/movements', { body, key: 'k-1' });

    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(replay.headers['Idempotent-Replayed']).toBe('true');
    expect((replay.body as Movement).id).toBe((first.body as Movement).id);
    const after = (await call(server!, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
    expect(after.stocks.find((s) => s.id === stock.id)!.onHand).toBe(stock.onHand + 5);
  });

  it('이동은 출발지와 도착지 재고를 함께 바꾸고 총량은 그대로 둔다', async () => {
    const [server] = await tabs(1);
    const { sku, stock } = await firstStock(server!);
    const total = (detail: SkuDetail) => detail.stocks.reduce((sum, s) => sum + s.onHand, 0);
    const before = (await call(server!, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
    const destination = 'loc-D-01-04-1';
    const destBefore = before.stocks.find((s) => s.locationId === destination)?.onHand ?? 0;

    const response = await call(server!, 'POST', '/api/movements', {
      body: {
        type: 'transfer',
        skuId: sku.id,
        fromLocationId: stock.locationId,
        toLocationId: destination,
        qty: 3,
        reason: '출고 대기',
      },
    });

    expect(response.status).toBe(201);
    const after = (await call(server!, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
    expect(after.stocks.find((s) => s.id === stock.id)!.onHand).toBe(stock.onHand - 3);
    expect(after.stocks.find((s) => s.locationId === destination)!.onHand).toBe(destBefore + 3);
    expect(total(after)).toBe(total(before));
  });
});

describe('실사 흐름', () => {
  it('재실사 요청 뒤 옛 버전으로 저장하면 충돌, 최신 버전으로 저장하면 성공한다', async () => {
    const [backoffice, field] = await tabs(2);
    const detail = (await call(field!, 'GET', '/api/counts/ct-003')).body as CountTaskDetail;
    const line = detail.lines.find((l) => l.status === 'counted')!;

    const recount = await call(backoffice!, 'POST', `/api/counts/ct-003/lines/${line.id}/recount`, {
      ifMatch: line.version,
    });
    expect(recount.status).toBe(200);

    const stale = await call(field!, 'PUT', `/api/counts/ct-003/lines/${line.id}`, {
      body: { countedQty: 1 },
      ifMatch: line.version,
      user: 'u-lee',
    });
    expect(stale.status).toBe(412);
    const latest = (stale.body as { current: { version: number; status: string } }).current;
    expect(latest.status).toBe('recount');

    const retry = await call(field!, 'PUT', `/api/counts/ct-003/lines/${line.id}`, {
      body: { countedQty: 1 },
      ifMatch: latest.version,
      user: 'u-lee',
    });
    expect(retry.status).toBe(200);
  });

  it('승인하면 센 뒤에 일어난 입출고까지 더해 재고를 맞춘다', async () => {
    const [server] = await tabs(1);
    const detail = (await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail;
    const target = detail.lines[0]!;

    // 모든 줄을 장부대로 세고, 첫 줄만 2개 적게 셉니다.
    for (const line of detail.lines) {
      const counted = line.id === target.id ? Math.max(0, line.expectedQty - 2) : line.expectedQty;
      const response = await call(server!, 'PUT', `/api/counts/ct-004/lines/${line.id}`, {
        body: { countedQty: counted },
        ifMatch: line.version,
        user: 'u-lee',
      });
      expect(response.status).toBe(200);
    }
    // 센 뒤에 같은 로케이션에 4개 입고
    await call(server!, 'POST', '/api/movements', {
      body: {
        type: 'receipt',
        skuId: target.skuId,
        toLocationId: target.locationId,
        qty: 4,
        reason: '실사 중 입고',
      },
    });

    const task = ((await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail).task;
    const submit = await call(server!, 'POST', '/api/counts/ct-004/submit', {
      ifMatch: task.version,
      user: 'u-lee',
    });
    expect(submit.status).toBe(200);

    const review = (await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail;
    expect(review.lines.find((l) => l.id === target.id)!.movedSinceCount).toBe(4);

    const approve = await call(server!, 'POST', '/api/counts/ct-004/approve', {
      ifMatch: review.task.version,
    });
    expect(approve.status).toBe(200);

    const sku = (await call(server!, 'GET', `/api/skus/${target.skuId}`)).body as SkuDetail;
    const counted = Math.max(0, target.expectedQty - 2);
    expect(sku.stocks.find((s) => s.id === target.stockId)!.onHand).toBe(counted + 4);
  });

  it('확정 수량이 출고 예약보다 적어지는 실사는 승인하지 않는다', async () => {
    const [server] = await tabs(1);
    const detail = (await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail;
    const target = detail.lines.find((l) => l.expectedQty > 0)!;
    // 그 품목의 가용 재고를 모두 출고 지시로 예약합니다.
    const stocks = ((await call(server!, 'GET', `/api/skus/${target.skuId}`)).body as SkuDetail)
      .stocks;
    const free = stocks.reduce((sum, s) => sum + Math.max(0, s.onHand - s.reserved), 0);
    const order = await call(server!, 'POST', '/api/orders', {
      body: {
        customer: '예약',
        dueAt: new Date().toISOString(),
        assigneeId: 'u-lee',
        lines: [{ skuId: target.skuId, qty: free }],
      },
    });
    expect(order.status).toBe(201);

    // 예약된 재고를 0개로 셉니다.
    for (const line of detail.lines) {
      const fresh = (await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail;
      const current = fresh.lines.find((l) => l.id === line.id)!;
      await call(server!, 'PUT', `/api/counts/ct-004/lines/${line.id}`, {
        body: { countedQty: line.id === target.id ? 0 : line.expectedQty },
        ifMatch: current.version,
        user: 'u-lee',
      });
    }
    const task = ((await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail).task;
    await call(server!, 'POST', '/api/counts/ct-004/submit', {
      ifMatch: task.version,
      user: 'u-lee',
    });
    const review = (await call(server!, 'GET', '/api/counts/ct-004')).body as CountTaskDetail;
    const approve = await call(server!, 'POST', '/api/counts/ct-004/approve', {
      ifMatch: review.task.version,
    });
    expect(approve.status).toBe(409);
    expect((approve.body as { code: string }).code).toBe('INSUFFICIENT_STOCK');
    const after = ((await call(server!, 'GET', `/api/skus/${target.skuId}`)).body as SkuDetail)
      .stocks;
    expect(after.find((s) => s.id === target.stockId)!.onHand).toBe(
      stocks.find((s) => s.id === target.stockId)!.onHand,
    );
  });

  it('아직 세지 않은 줄이 있으면 제출할 수 없다', async () => {
    const [server] = await tabs(1);
    const detail = (await call(server!, 'GET', '/api/counts/ct-003')).body as CountTaskDetail;
    const response = await call(server!, 'POST', '/api/counts/ct-003/submit', {
      ifMatch: detail.task.version,
    });
    expect(response.status).toBe(409);
  });

  it('다른 실사에 들어 있는 재고는 새 작업에서 뺀다', async () => {
    const [server] = await tabs(1);
    const response = await call(server!, 'POST', '/api/counts', {
      body: {
        title: '중복 확인',
        // 출고 대기 구역은 검토 대기 중인 ct-010이 모든 재고를 맡고 있습니다.
        zone: 'D',
        assigneeId: 'u-jung',
        blind: false,
        dueAt: new Date().toISOString(),
      },
    });
    expect(response.status).toBe(409);
  });
});

describe('변경 알림', () => {
  it('한 탭의 변경을 다른 탭이 받는다', async () => {
    const [a, b] = await tabs(2);
    const received = new Promise<ChangeEvent>((resolve) => b!.subscribe(resolve));
    const detail = (await call(a!, 'GET', '/api/skus/sku-10201')).body as SkuDetail;
    await call(a!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 7 },
      ifMatch: detail.sku.version,
    });
    const event = await received;
    expect(event.topics).toContain('skus/sku-10201');
    expect(event.origin).toBe(a!.origin);
  });
});

describe('출고 지시', () => {
  async function stocksOf(server: WmsServer, skuId: string): Promise<StockLevel[]> {
    return ((await call(server, 'GET', `/api/skus/${skuId}`)).body as SkuDetail).stocks;
  }

  it('시드의 출고 지시 수량은 열린 출고 지시의 할당 합계와 같다', async () => {
    const [server] = await tabs(1);
    const { items } = (await call(server!, 'GET', '/api/orders?status=reserved,picking,picked'))
      .body as {
      items: OrderSummary[];
    };
    expect(items.length).toBeGreaterThanOrEqual(2);
    const expected = new Map<string, number>();
    for (const summary of items) {
      const detail = (await call(server!, 'GET', `/api/orders/${summary.id}`)).body as OrderDetail;
      for (const a of detail.route) expected.set(a.stockId, (expected.get(a.stockId) ?? 0) + a.qty);
    }
    const list = (await call(server!, 'GET', '/api/skus?size=100')).body as Page<SkuSummary>;
    for (const sku of list.items) {
      for (const stock of await stocksOf(server!, sku.id)) {
        expect(stock.reserved).toBe(expected.get(stock.id) ?? 0);
      }
    }
  });

  it('두 탭이 마지막 재고로 동시에 출고 지시를 만들면 하나만 예약된다', async () => {
    const [a, b] = await tabs(2);
    const { sku } = await firstStock(a!);
    const free = (await stocksOf(a!, sku.id)).reduce(
      (sum, s) => sum + Math.max(0, s.onHand - s.reserved),
      0,
    );
    const qty = Math.floor(free / 2) + 1;
    const body = (customer: string) => ({
      customer,
      dueAt: new Date().toISOString(),
      assigneeId: 'u-lee',
      lines: [{ skuId: sku.id, qty }],
    });
    const results = await Promise.all([
      call(a!, 'POST', '/api/orders', { body: body('가'), user: 'u-kim' }),
      call(b!, 'POST', '/api/orders', { body: body('나'), user: 'u-park' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const reserved = (await stocksOf(a!, sku.id)).reduce((sum, s) => sum + s.reserved, 0);
    const before = free; // 가용 재고에서 한 번만 빠졌는지
    const after = (await stocksOf(a!, sku.id)).reduce(
      (sum, s) => sum + Math.max(0, s.onHand - s.reserved),
      0,
    );
    expect(before - after).toBe(qty);
    expect(reserved).toBeGreaterThanOrEqual(qty);
  });

  it('피킹을 마치고 출고하면 집은 만큼 재고가 줄고, 덜 집은 예약은 풀린다', async () => {
    const [server] = await tabs(1);
    const { sku } = await firstStock(server!, 6);
    const created = await call(server!, 'POST', '/api/orders', {
      body: {
        customer: '시험상사',
        dueAt: new Date().toISOString(),
        assigneeId: 'u-lee',
        lines: [{ skuId: sku.id, qty: 5 }],
      },
      key: 'order-1',
    });
    expect(created.status).toBe(201);
    const order = created.body as ShipmentOrder;
    const before = await stocksOf(server!, sku.id);

    // 작업자가 할당마다 집습니다. 마지막 할당은 하나 덜 집습니다.
    let detail = (await call(server!, 'GET', `/api/orders/${order.id}`)).body as OrderDetail;
    const route = detail.route;
    for (const [index, a] of route.entries()) {
      const last = index === route.length - 1;
      const picked = await call(server!, 'PUT', `/api/orders/${order.id}/allocations/${a.id}`, {
        body: { pickedQty: last ? a.qty - 1 : a.qty, note: last ? '파손 1개' : '' },
        ifMatch: detail.order.version,
        user: 'u-lee',
      });
      expect(picked.status).toBe(200);
      detail = (await call(server!, 'GET', `/api/orders/${order.id}`)).body as OrderDetail;
    }
    expect(detail.order.status).toBe('picked');

    // 오래된 버전으로 출고하면 412
    const stale = await call(server!, 'POST', `/api/orders/${order.id}/ship`, { ifMatch: 1 });
    expect(stale.status).toBe(412);
    const shipped = await call(server!, 'POST', `/api/orders/${order.id}/ship`, {
      ifMatch: detail.order.version,
    });
    expect(shipped.status).toBe(200);

    const after = await stocksOf(server!, sku.id);
    const sum = (list: StockLevel[], key: 'onHand' | 'reserved') =>
      list.reduce((s, x) => s + x[key], 0);
    expect(sum(before, 'onHand') - sum(after, 'onHand')).toBe(4);
    expect(sum(before, 'reserved') - sum(after, 'reserved')).toBe(5);
  });

  it('작업자는 출고 지시를 만들거나 출고할 수 없고, 덜 집으면 사유가 필요하다', async () => {
    const [server] = await tabs(1);
    const made = await call(server!, 'POST', '/api/orders', {
      body: {
        customer: 'x',
        dueAt: new Date().toISOString(),
        assigneeId: 'u-lee',
        lines: [{ skuId: 'sku-10201', qty: 1 }],
      },
      user: 'u-lee',
    });
    expect(made.status).toBe(403);
    const detail = (await call(server!, 'GET', '/api/orders/so-003')).body as OrderDetail;
    const a = detail.route[0]!;
    const noReason = await call(server!, 'PUT', `/api/orders/so-003/allocations/${a.id}`, {
      body: { pickedQty: a.qty - 1 },
      ifMatch: detail.order.version,
      user: 'u-jung',
    });
    expect(noReason.status).toBe(400);

    // 예약 수량을 그대로 집으면 사유 없이 저장됩니다.
    const full = await call(server!, 'PUT', `/api/orders/so-003/allocations/${a.id}`, {
      body: { pickedQty: a.qty },
      ifMatch: detail.order.version,
      user: 'u-jung',
    });
    expect(full.status).toBe(200);
  });

  it('취소하면 예약을 모두 푼다', async () => {
    const [server] = await tabs(1);
    const detail = (await call(server!, 'GET', '/api/orders/so-003')).body as OrderDetail;
    const stockIds = new Set(detail.route.map((a) => a.stockId));
    const skuIds = new Set(detail.lines.map((l) => l.sku.id));
    const reservedOf = async () => {
      let total = 0;
      for (const skuId of skuIds) {
        for (const s of await stocksOf(server!, skuId)) if (stockIds.has(s.id)) total += s.reserved;
      }
      return total;
    };
    const before = await reservedOf();
    const cancelled = await call(server!, 'POST', '/api/orders/so-003/cancel', {
      ifMatch: detail.order.version,
    });
    expect(cancelled.status).toBe(200);
    expect(before - (await reservedOf())).toBe(detail.route.reduce((s, a) => s + a.qty, 0));
  });
});

describe('출고 지시 예약 규칙(입력·상태)', () => {
  const order = (lines: { skuId: string; qty: number }[], assigneeId = 'u-lee') => ({
    customer: '규칙상사',
    dueAt: new Date().toISOString(),
    assigneeId,
    lines,
  });

  it('작업자가 아니거나, 같은 품목이 두 번이거나, 없는 품목이면 400으로 예약하지 않는다', async () => {
    const [server] = await tabs(1);
    const cases = [
      order([{ skuId: 'sku-10201', qty: 1 }], 'u-kim'),
      order([
        { skuId: 'sku-10201', qty: 1 },
        { skuId: 'sku-10201', qty: 2 },
      ]),
      order([{ skuId: 'sku-없음', qty: 1 }]),
    ];
    const messages: string[] = [];
    for (const body of cases) {
      const response = await call(server!, 'POST', '/api/orders', { body });
      expect(response.status).toBe(400);
      messages.push((response.body as { message: string }).message);
    }
    expect(messages).toEqual([
      '피킹 작업자를 선택해 주세요.',
      '같은 품목이 두 번 들어 있습니다.',
      '없는 품목이 들어 있습니다.',
    ]);
  });

  it('할당보다 많이 집으면 400, 없는 할당은 404, 피킹 전 출고는 409, 출고한 지시는 피킹·취소할 수 없다', async () => {
    const [server] = await tabs(1);
    let detail = (await call(server!, 'GET', '/api/orders/so-003')).body as OrderDetail;
    const a = detail.route[0]!;
    const over = await call(server!, 'PUT', `/api/orders/so-003/allocations/${a.id}`, {
      body: { pickedQty: a.qty + 1 },
      ifMatch: detail.order.version,
      user: 'u-jung',
    });
    expect(over.status).toBe(400);
    const missing = await call(server!, 'PUT', '/api/orders/so-003/allocations/al-없음', {
      body: { pickedQty: 1 },
      ifMatch: detail.order.version,
      user: 'u-jung',
    });
    expect(missing.status).toBe(404);
    const early = await call(server!, 'POST', '/api/orders/so-003/ship', {
      ifMatch: detail.order.version,
    });
    expect(early.status).toBe(409);

    for (const allocation of detail.route) {
      const picked = await call(server!, 'PUT', `/api/orders/so-003/allocations/${allocation.id}`, {
        body: { pickedQty: allocation.qty },
        ifMatch: detail.order.version,
        user: 'u-jung',
      });
      expect(picked.status).toBe(200);
      detail = (await call(server!, 'GET', '/api/orders/so-003')).body as OrderDetail;
    }
    const shipped = await call(server!, 'POST', '/api/orders/so-003/ship', {
      ifMatch: detail.order.version,
    });
    expect(shipped.status).toBe(200);
    detail = (await call(server!, 'GET', '/api/orders/so-003')).body as OrderDetail;
    const pickAfter = await call(server!, 'PUT', `/api/orders/so-003/allocations/${a.id}`, {
      body: { pickedQty: a.qty },
      ifMatch: detail.order.version,
      user: 'u-jung',
    });
    expect(pickAfter.status).toBe(409);
    const cancel = await call(server!, 'POST', '/api/orders/so-003/cancel', {
      ifMatch: detail.order.version,
    });
    expect(cancel.status).toBe(409);
  });
});

describe('실사 정산 규칙(상태)', () => {
  it('제출하지 않은 실사는 승인하지 않는다(409)', async () => {
    const [server] = await tabs(1);
    const detail = (await call(server!, 'GET', '/api/counts/ct-003')).body as CountTaskDetail;
    expect(detail.task.status).not.toBe('submitted');
    const response = await call(server!, 'POST', '/api/counts/ct-003/approve', {
      ifMatch: detail.task.version,
    });
    expect(response.status).toBe(409);
  });

  it('담당 작업자를 고르지 않으면 실사를 만들지 않는다(400)', async () => {
    const [server] = await tabs(1);
    const response = await call(server!, 'POST', '/api/counts', {
      body: { title: '규칙 실사', zone: 'A', assigneeId: 'u-kim', dueAt: new Date().toISOString() },
    });
    expect(response.status).toBe(400);
  });
});

describe('로그인과 권한', () => {
  it('공개 비밀번호로 로그인하면 토큰을 받고, 틀리면 401', async () => {
    const [server] = await tabs(1);
    const ok = await call(server!, 'POST', '/api/auth/login', {
      body: { userId: 'u-lee', password: DEMO_PASSWORD },
      user: null,
    });
    expect(ok.status).toBe(200);
    const token = (ok.body as { token: string }).token;
    const tasks = await call(server!, 'GET', '/api/counts?assigneeId=u-lee', { token, user: null });
    expect(tasks.status).toBe(200);
    const wrong = await call(server!, 'POST', '/api/auth/login', {
      body: { userId: 'u-lee', password: 'x' },
      user: null,
    });
    expect(wrong.status).toBe(401);
  });

  it('토큰이 없거나 위조·만료되면 401, 기준 정보는 로그인 없이 볼 수 있다', async () => {
    const [server] = await tabs(1);
    expect((await call(server!, 'GET', '/api/skus', { user: null })).status).toBe(401);
    const forged = (await issueToken('other-secret', 'u-kim', Math.floor(Date.now() / 1000))).token;
    expect((await call(server!, 'GET', '/api/skus', { token: forged, user: null })).status).toBe(
      401,
    );
    const expired = (
      await issueToken(LOCAL_AUTH_SECRET, 'u-kim', Math.floor(Date.now() / 1000) - 10, 5)
    ).token;
    expect((await call(server!, 'GET', '/api/skus', { token: expired, user: null })).status).toBe(
      401,
    );
    expect((await call(server!, 'GET', '/api/reference', { user: null })).status).toBe(200);
  });

  it('작업자는 관리자 기능을 쓸 수 없고, 남에게 배정된 실사·피킹도 할 수 없다', async () => {
    const [server] = await tabs(1);
    expect((await call(server!, 'POST', '/api/_reset', { user: 'u-lee' })).status).toBe(403);
    const detail = (await call(server!, 'GET', '/api/skus/sku-10201', { user: 'u-lee' }))
      .body as SkuDetail;
    expect(
      (
        await call(server!, 'PATCH', '/api/skus/sku-10201', {
          body: { safetyStock: 1 },
          ifMatch: detail.sku.version,
          user: 'u-lee',
        })
      ).status,
    ).toBe(403);

    // ct-003은 이서준 담당: 최민아는 셀 수 없음
    const task = (await call(server!, 'GET', '/api/counts/ct-003', { user: 'u-choi' }))
      .body as CountTaskDetail;
    const line = task.lines.find((l) => l.status === 'pending')!;
    const other = await call(server!, 'PUT', `/api/counts/ct-003/lines/${line.id}`, {
      body: { countedQty: 1 },
      ifMatch: line.version,
      user: 'u-choi',
    });
    expect(other.status).toBe(403);
    const own = await call(server!, 'PUT', `/api/counts/ct-003/lines/${line.id}`, {
      body: { countedQty: 1 },
      ifMatch: line.version,
      user: 'u-lee',
    });
    expect(own.status).toBe(200);
  });
});

describe('변경 이력', () => {
  it('품목 수정·재고 조정을 이전 값과 함께 남기고, 막힌 시도도 남긴다', async () => {
    const [a, b] = await tabs(2);
    const detail = (await call(a!, 'GET', '/api/skus/sku-10201')).body as SkuDetail;
    await call(a!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 11 },
      ifMatch: detail.sku.version,
    });
    const blocked = await call(b!, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 99 },
      ifMatch: detail.sku.version,
      user: 'u-park',
    });
    expect(blocked.status).toBe(412);
    const stock = detail.stocks[0]!;
    await call(a!, 'POST', `/api/stocks/${stock.id}/adjust`, {
      body: { onHand: stock.onHand + 2, reason: '실물 확인' },
      ifMatch: stock.version,
    });

    await new Promise((resolve) => setTimeout(resolve, 20));
    const { items } = (await call(a!, 'GET', '/api/skus/sku-10201/history')).body as {
      items: HistoryEntry[];
    };
    const skuEdit = items.find((e) => e.kind === 'sku' && !e.blocked)!;
    expect(skuEdit.changes).toEqual([
      { field: 'safetyStock', label: '안전 재고', before: detail.sku.safetyStock, after: 11 },
    ]);
    expect(skuEdit.by).toBe('u-kim');
    const attempt = items.find((e) => e.blocked)!;
    expect(attempt.by).toBe('u-park');
    expect(attempt.changes[0]).toMatchObject({ field: 'safetyStock', before: 11, after: 99 });
    const adjust = items.find((e) => e.kind === 'stock')!;
    expect(adjust.changes[0]).toMatchObject({
      field: 'onHand',
      before: stock.onHand,
      after: stock.onHand + 2,
    });
    expect(adjust.locationCode).toBe(stock.location.code);
    expect(adjust.reason).toContain('조정');
  });
});

describe('활동 기록 필터', () => {
  it('종류 묶음과 사람으로 거르고 전체 건수를 알려 준다', async () => {
    const [server] = await tabs(1);
    const { stock } = await firstStock(server!);
    for (const user of ['u-kim', 'u-park']) {
      await call(server!, 'POST', '/api/movements', {
        user,
        body: {
          type: 'shipment',
          skuId: stock.skuId,
          fromLocationId: stock.locationId,
          qty: 1,
          reason: '필터 확인',
        },
      });
    }
    const page = (url: string) =>
      call(server!, 'GET', url).then(
        (response) => response.body as { items: { kind: string; by: string }[]; total: number },
      );
    const counts = await page('/api/activity?kind=count&limit=200');
    expect(counts.items.length).toBeGreaterThan(0);
    expect(counts.items.every((item) => item.kind.startsWith('count.'))).toBe(true);
    const mine = await page('/api/activity?kind=movement&by=u-park&limit=1');
    expect(mine.items.map((item) => [item.kind, item.by])).toEqual([['movement', 'u-park']]);
    expect(mine.total).toBeGreaterThanOrEqual(1);
    const all = await page('/api/activity?limit=5');
    expect(all.items.length).toBe(5);
    expect(all.total).toBeGreaterThan(5);
  });
});

describe('입력 검증과 오류 응답', () => {
  it('다른 작업의 항목에는 재실사를 요청할 수 없다(승인된 작업의 항목이 바뀌지 않음)', async () => {
    const [server] = await tabs(1);
    const approved = (await call(server!, 'GET', '/api/counts/ct-001')).body as CountTaskDetail;
    expect(approved.task.status).toBe('approved');
    const line = approved.lines.find((l) => l.status === 'counted')!;

    const response = await call(server!, 'POST', `/api/counts/ct-003/lines/${line.id}/recount`, {
      ifMatch: line.version,
    });
    expect(response.status).toBe(404);
    const after = (await call(server!, 'GET', '/api/counts/ct-001')).body as CountTaskDetail;
    expect(after.lines.find((l) => l.id === line.id)!.status).toBe('counted');
  });

  it('깨진 주소는 404, 숫자가 아닌 쪽 번호·개수와 모르는 정렬 키는 기본값으로 돌린다', async () => {
    const [server] = await tabs(1);
    expect((await call(server!, 'GET', '/api/skus/%E0%A4%A')).status).toBe(404);

    const page = (await call(server!, 'GET', '/api/skus?page=abc&size=abc&sort=__proto__'))
      .body as Page<SkuSummary>;
    expect([page.page, page.size, page.items.length]).toEqual([1, 20, 20]);
    expect(page.items.map((sku) => sku.code)).toEqual(
      [...page.items.map((sku) => sku.code)].sort((a, b) => a.localeCompare(b)),
    );
    // 품목을 고르는 목록은 상한까지 한 번에 받아 모든 품목을 봅니다(너무 큰 값은 상한으로).
    const all = (await call(server!, 'GET', '/api/skus?size=100000&sort=name'))
      .body as Page<SkuSummary>;
    expect([all.size, all.total, all.items.length]).toEqual([SKU_PAGE_MAX, 120, 120]);

    const few = (await call(server!, 'GET', '/api/movements?limit=abc')).body as {
      items: Movement[];
    };
    expect(few.items.length).toBe(50);
    const many = (await call(server!, 'GET', '/api/movements?limit=100000')).body as {
      items: Movement[];
    };
    expect(many.items.length).toBeLessThanOrEqual(200);
  });

  it('실사 작업의 로케이션은 고른 구역 안에서만 받는다', async () => {
    const [server] = await tabs(1);
    const response = await call(server!, 'POST', '/api/counts', {
      body: {
        title: '구역 밖 로케이션',
        zone: 'A',
        assigneeId: 'u-lee',
        dueAt: new Date(Date.now() + 86_400_000).toISOString(),
        locationIds: ['loc-C-01-01-1'],
      },
    });
    expect(response.status).toBe(400);
  });

  it('처리하지 못한 오류는 내부 문구 없이 INTERNAL로 답하고 서버 로그에 남긴다', async () => {
    const failing: Storage = {
      // 시드가 최신이라 처음 여는 일은 넘어가고, 요청을 처리할 때 실패합니다.
      get: async () => ({ id: 'seed', version: 999 }) as never,
      getMany: async () => [],
      all: async () => {
        throw new Error('relation "docs" does not exist');
      },
      write: async () => undefined,
      deleteOlderThan: async () => 0,
      close: () => undefined,
    };
    const server = await createWmsServer({
      storage: failing,
      dbName: `test-${dbSeq++}`,
      seed: loadDemoSeed,
    });
    opened.push(server);
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await call(server, 'GET', '/api/dashboard');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      code: 'INTERNAL',
      message: '서버에서 문제가 생겼습니다. 잠시 뒤 다시 시도해 주세요.',
    });
    expect(String(log.mock.calls[0]?.[0])).toContain('GET /api/dashboard');
    log.mockRestore();
  });
});

describe('오래된 기록 정리(초기화를 끈 운영)', () => {
  it('보관 기간이 지난 멱등 기록(1일)·활동 기록(90일)·변경 이력(365일)만 지우고 업무 데이터는 둔다', async () => {
    let clock = Date.parse('2026-11-20T00:00:00Z');
    const server = await createWmsServer({
      dbName: `test-${dbSeq++}`,
      now: () => new Date(clock),
      seed: loadDemoSeed,
    });
    opened.push(server);
    const as = async () =>
      (await issueToken(LOCAL_AUTH_SECRET, 'u-kim', Math.floor(clock / 1000))).token;
    const detail = (await call(server, 'GET', '/api/skus/sku-10201', { token: await as() }))
      .body as SkuDetail;
    const edit = await call(server, 'PATCH', '/api/skus/sku-10201', {
      body: { safetyStock: 99 },
      ifMatch: detail.sku.version,
      key: 'prune-1',
      token: await as(),
    });
    expect(edit.status).toBe(200);
    const DAY = 86_400_000;

    // 이틀 뒤: 다시 보내기 판단에 쓰는 멱등 기록만 지웁니다.
    clock += 2 * DAY;
    expect(await server.prune()).toEqual({ idempotency: 1, activity: 0, history: 0 });

    // 100일 뒤: 활동 기록(시드 포함)이 지워지고 변경 이력은 남습니다.
    clock += 98 * DAY;
    const later = await server.prune();
    expect(later.idempotency).toBe(0);
    expect(later.activity).toBeGreaterThan(100);
    expect(later.history).toBe(0);
    const feed = (await call(server, 'GET', '/api/activity', { token: await as() })).body as {
      total: number;
    };
    expect(feed.total).toBe(0);
    const kept = (await call(server, 'GET', '/api/skus/sku-10201/history', { token: await as() }))
      .body as { items: HistoryEntry[] };
    expect(kept.items.length).toBeGreaterThan(0);

    // 400일 뒤: 변경 이력도 지웁니다. 품목·재고·입출고 기록은 그대로입니다.
    clock += 300 * DAY;
    expect((await server.prune()).history).toBeGreaterThan(0);
    const gone = (await call(server, 'GET', '/api/skus/sku-10201/history', { token: await as() }))
      .body as { items: HistoryEntry[] };
    expect(gone.items).toHaveLength(0);
    const sku = (await call(server, 'GET', '/api/skus/sku-10201', { token: await as() }))
      .body as SkuDetail;
    expect(sku.sku.safetyStock).toBe(99);
    const moves = (await call(server, 'GET', '/api/movements?limit=5', { token: await as() }))
      .body as { items: Movement[] };
    expect(moves.items.length).toBeGreaterThan(0);
  });
});

describe('옛 시드가 남은 저장소(실제 서버)', () => {
  it('저장된 로케이션이 없는 구역은 기준 정보·운영 현황·실사 만들기에 쓰지 않는다', async () => {
    // 실제 서버는 시드 버전이 바뀌어도 저장된 데이터를 지우지 않습니다. 구역을 더하기 전(시드 3)의 데이터처럼
    // E·F 구역 로케이션과 그 재고가 없는 저장소를 만듭니다.
    const seed = generateSeed().stores;
    const oldZone = (locationId: string) => /^loc-[EF]-/.test(locationId);
    const rows = new Map<StoreName, Map<string, unknown>>();
    const put = (store: StoreName, doc: { id: string }) => {
      if (!rows.has(store)) rows.set(store, new Map());
      rows.get(store)!.set(doc.id, structuredClone(doc));
    };
    put('meta', { id: 'seed', version: 3 } as { id: string });
    seed.users.forEach((doc) => put('users', doc));
    seed.locations.filter((doc) => !oldZone(doc.id)).forEach((doc) => put('locations', doc));
    seed.skus.forEach((doc) => put('skus', doc));
    seed.stocks.filter((doc) => !oldZone(doc.locationId)).forEach((doc) => put('stocks', doc));
    const docs = (store: StoreName) => [...(rows.get(store)?.values() ?? [])];
    const storage: Storage = {
      get: async (store, id) => structuredClone(rows.get(store)?.get(id)) as never,
      getMany: async (store, ids) =>
        ids
          .map((id) => rows.get(store)?.get(id))
          .filter(Boolean)
          .map((doc) => structuredClone(doc)) as never,
      all: async (store) => structuredClone(docs(store)) as never,
      write: async (ops) => {
        for (const op of ops) {
          if ('put' in op) put(op.store, op.put);
          else if ('delete' in op) rows.get(op.store)?.delete(op.delete);
          else rows.get(op.store)?.clear();
        }
      },
      deleteOlderThan: async () => 0,
      close: () => undefined,
    };
    const server = await createWmsServer({
      storage,
      dbName: `test-${dbSeq++}`,
      seed: loadDemoSeed,
    });
    opened.push(server);

    const reference = (await call(server, 'GET', '/api/reference')).body as { zones: Zone[] };
    expect(reference.zones.map((zone) => zone.code)).toEqual(['A', 'B', 'C', 'D']);
    const dashboard = (await call(server, 'GET', '/api/dashboard')).body as DashboardKpis;
    expect(dashboard.zoneValue.map((zone) => zone.zone)).toEqual(['A', 'B', 'C', 'D']);
    const count = await call(server, 'POST', '/api/counts', {
      body: {
        title: '냉동 확인',
        zone: 'E',
        assigneeId: 'u-jung',
        blind: false,
        dueAt: new Date().toISOString(),
      },
    });
    expect(count.status).toBe(400);
  });
});

describe('요청 본문 확인(@sog/domain 스키마)', () => {
  it('잘못된 본문은 400과 첫 문구로 답하고, 맞으면 공백을 지운 값으로 저장한다', async () => {
    const [server] = await tabs(1);
    const badType = await call(server!, 'POST', '/api/movements', {
      body: { type: 'gift', skuId: 'sku-10201', qty: 1, reason: '시험' },
    });
    expect([badType.status, (badType.body as { message: string }).message]).toEqual([
      400,
      '이동 유형을 선택해 주세요.',
    ]);
    const badQty = await call(server!, 'POST', '/api/movements', {
      body: {
        type: 'receipt',
        skuId: 'sku-10201',
        toLocationId: 'loc-A-01-01-1',
        qty: 0,
        reason: '시험',
      },
    });
    expect((badQty.body as { message: string }).message).toBe(
      '수량은(는) 1 이상의 정수여야 합니다.',
    );

    const detail = (await call(server!, 'GET', '/api/skus/sku-10201')).body as SkuDetail;
    const blank = await call(server!, 'PATCH', '/api/skus/sku-10201', {
      body: { name: '   ' },
      ifMatch: detail.sku.version,
    });
    expect([blank.status, (blank.body as { message: string }).message]).toEqual([
      400,
      '품목명을(를) 입력해 주세요.',
    ]);
    const saved = await call(server!, 'PATCH', '/api/skus/sku-10201', {
      body: { name: '  산업용 USB-C 케이블 1m  ', description: '  ' },
      ifMatch: detail.sku.version,
    });
    expect(saved.status).toBe(200);
    expect((saved.body as { name: string; description: string }).name).toBe(
      '산업용 USB-C 케이블 1m',
    );
    expect((saved.body as { description: string }).description).toBe('');

    const noLines = await call(server!, 'POST', '/api/orders', {
      body: {
        customer: '시험유통',
        assigneeId: 'u-lee',
        dueAt: new Date().toISOString(),
        lines: [],
      },
    });
    expect((noLines.body as { message: string }).message).toBe('품목을 하나 이상 넣어 주세요.');
  });

  it('로그인 본문이 맞지 않으면 계정 문구와 같은 401로 답한다', async () => {
    const [server] = await tabs(1);
    for (const body of [null, { userId: 'u-kim', password: 1234 }, { userId: ['u-kim'] }]) {
      const response = await call(server!, 'POST', '/api/auth/login', { body, user: null });
      expect([response.status, (response.body as { message: string }).message]).toEqual([
        401,
        '계정이나 비밀번호가 맞지 않습니다.',
      ]);
    }
  });
});

describe('안전 재고 알림', () => {
  /** 로케이션 한 곳에만 있고 예약이 없는, 상태가 정상인 품목 */
  async function singleStockSku(server: WmsServer) {
    const list = (await call(server, 'GET', '/api/skus?size=500&status=ok'))
      .body as Page<SkuSummary>;
    for (const sku of list.items) {
      const detail = (await call(server, 'GET', `/api/skus/${sku.id}`)).body as SkuDetail;
      const [stock, ...rest] = detail.stocks;
      if (stock && rest.length === 0 && stock.reserved === 0 && detail.sku.safetyStock > 1) {
        return { detail, stock };
      }
    }
    throw new Error('알맞은 품목이 없습니다.');
  }

  it('재고를 줄여 정상 → 부족, 부족 → 품절이 되면 활동 기록과 alerts 이벤트로 알리고, 그대로면 알리지 않는다', async () => {
    const [server] = await tabs(1);
    const events: ChangeEvent[] = [];
    server!.subscribe((event) => events.push(event));
    const { detail, stock } = await singleStockSku(server!);
    const { sku } = detail;

    const low = await call(server!, 'POST', `/api/stocks/${stock.id}/adjust`, {
      body: { onHand: sku.safetyStock - 1, reason: '파손 폐기' },
      ifMatch: stock.version,
    });
    expect(low.status).toBe(200);
    const alert = events.find((event) => event.topics.includes('alerts'));
    expect(alert?.topics).toEqual(['alerts', `skus/${sku.id}`]);
    expect(alert?.message).toBe(
      `${sku.name} 재고가 안전 재고 아래로 떨어졌습니다(보유 ${sku.safetyStock - 1}${sku.unit} · 안전 재고 ${sku.safetyStock}${sku.unit}).`,
    );

    // 부족 → 부족(더 줄었지만 품절은 아님)은 알리지 않습니다.
    events.length = 0;
    const lower = await call(server!, 'POST', `/api/stocks/${stock.id}/adjust`, {
      body: { onHand: 1, reason: '파손 폐기' },
      ifMatch: (low.body as StockLevel).version,
    });
    expect(lower.status).toBe(200);
    expect(events.some((event) => event.topics.includes('alerts'))).toBe(false);

    const out = await call(server!, 'POST', `/api/stocks/${stock.id}/adjust`, {
      body: { onHand: 0, reason: '유통기한 경과 폐기' },
      ifMatch: (lower.body as StockLevel).version,
    });
    expect(out.status).toBe(200);
    expect(events.find((event) => event.topics.includes('alerts'))?.message).toBe(
      `${sku.name} 재고가 모두 떨어졌습니다(품절, 안전 재고 ${sku.safetyStock}${sku.unit}).`,
    );

    const feed = (await call(server!, 'GET', '/api/activity?kind=stock&limit=10')).body as {
      items: { kind: string; target: string }[];
    };
    expect(feed.items.slice(0, 2).map((item) => item.kind)).toEqual(['stock.out', 'stock.low']);
    expect(feed.items[0]!.target).toBe(`/inventory/${sku.id}`);
  });

  it('안전 재고를 보유보다 높이면 부족 알림, 입고로 늘면 알리지 않는다', async () => {
    const [server] = await tabs(1);
    const events: ChangeEvent[] = [];
    server!.subscribe((event) => events.push(event));
    const { detail, stock } = await singleStockSku(server!);
    const raised = await call(server!, 'PATCH', `/api/skus/${detail.sku.id}`, {
      body: { safetyStock: stock.onHand + 10 },
      ifMatch: detail.sku.version,
    });
    expect(raised.status).toBe(200);
    expect(events.filter((event) => event.topics.includes('alerts'))).toHaveLength(1);

    events.length = 0;
    const receipt = await call(server!, 'POST', '/api/movements', {
      body: {
        type: 'receipt',
        skuId: detail.sku.id,
        toLocationId: stock.locationId,
        qty: 3,
        reason: '정기 입고',
      },
    });
    expect(receipt.status).toBe(201);
    expect(events.some((event) => event.topics.includes('alerts'))).toBe(false);
  });
});
