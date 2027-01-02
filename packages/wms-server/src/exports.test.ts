import type { Delivery, ExportList, ExportView, PackView } from '@sog/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { issueToken, LOCAL_AUTH_SECRET } from './auth';
import { loadDemoSeed } from './demo-seed';
import { createWmsServer, type WmsServer } from './server';

const opened: WmsServer[] = [];
let dbSeq = 0;

async function open(options: Parameters<typeof createWmsServer>[0] = {}): Promise<WmsServer> {
  const server = await createWmsServer({
    dbName: `exports-${dbSeq++}`,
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
  (await call(server, 'GET', '/api/exports')).body as ExportList;
const view = async (server: WmsServer, id: string) =>
  (await call(server, 'GET', `/api/exports/${id}`)).body as ExportView;
const rowOf = async (server: WmsServer, recipient: string) =>
  (await list(server)).items.find((item) => item.recipient === recipient)!;
/** 지금 버전으로 서류를 만들거나 신고합니다. */
async function act(server: WmsServer, id: string, path: string) {
  const { version } = await view(server, id);
  return call(server, 'POST', `/api/exports/${id}/${path}`, { ifMatch: version });
}

afterEach(() => opened.splice(0).forEach((server) => server.close()));

describe('통관 목록', () => {
  it('해외 배송만, 할 일이 있는 것만 차례대로 보여 준다', async () => {
    const { items, summary } = await list(await open());
    expect(items.find((item) => item.state === 'held')).toMatchObject({
      recipient: '런던 편집 매장',
      ready: 2,
      missing: 'origin',
    });
    expect(new Set(items.map((item) => item.state))).toEqual(
      new Set(['held', 'preparing', 'declared', 'customs', 'cleared']),
    );
    expect(items.some((item) => ['부산', '광주', '제주', '강릉'].includes(item.city))).toBe(false);
    expect(summary).toMatchObject({ held: 1, heldName: '런던 편집 매장', declared: 1 });
    expect(summary.preparing).toBe(items.filter((item) => item.state === 'preparing').length);
    expect(summary.acceptMs).toBeGreaterThan(0);
    expect(summary.oldestMs).toBeGreaterThan(0);
  });
});

describe('수출 서류', () => {
  it('포장을 마쳐야 만들 수 있고, 셋을 갖추면 신고해 번호를 받고 잠시 뒤 수리된다', async () => {
    let at = new Date();
    const server = await open({ now: () => at });
    const { deliveryId: id } = await rowOf(server, '로스앤젤레스 공구점');
    expect((await act(server, id, 'docs/invoice')).status).toBe(409);
    const { items } = (await call(server, 'GET', `/api/packs?deliveryId=${id}`)).body as {
      items: PackView[];
    };
    for (const box of items[0]!.boxes.filter(({ closedAt }) => !closedAt))
      await call(server, 'POST', `/api/packs/${items[0]!.id}/boxes/${box.no}/close`, {
        body: { size: 'large', weightKg: 12 },
      });
    expect((await act(server, id, 'docs/invoice')).status).toBe(200);
    expect((await act(server, id, 'declare')).status).toBe(409);
    expect((await act(server, id, 'docs/packing')).status).toBe(200);
    expect((await act(server, id, 'docs/origin')).status).toBe(200);
    expect((await act(server, id, 'docs/없음')).status).toBe(404);
    expect((await act(server, id, 'declare')).status).toBe(200);
    const declared = await view(server, id);
    expect(declared).toMatchObject({ state: 'declared' });
    expect(declared.declarationNo).toMatch(/^EX-\d{2}-\d{6}$/);
    // 신고한 뒤에는 고치거나 다시 신고할 수 없다
    expect((await act(server, id, 'declare')).status).toBe(409);
    expect((await act(server, id, 'docs/origin')).status).toBe(409);
    at = new Date(at.getTime() + 11 * 60_000);
    expect((await view(server, id)).state).toBe('exported');
  });

  it('품목 정보를 고치면 만든 서류를 다시 만들어야 하고, 잘못된 값과 옛 버전은 거절한다', async () => {
    const server = await open();
    const { deliveryId: id } = await rowOf(server, '두바이 면세 창고');
    await act(server, id, 'docs/invoice');
    const before = await view(server, id);
    const save = (ifMatch: number, patch: object) =>
      call(server, 'PUT', `/api/exports/${id}/goods`, {
        ifMatch,
        body: { goods: [{ ...before.goods[0]!, ...patch }] },
      });
    expect((await save(before.version, { hs: '85' })).status).toBe(400);
    expect((await save(before.version - 1, {})).status).toBe(412);
    expect((await save(before.version, { origin: '베트남' })).status).toBe(200);
    const after = await view(server, id);
    expect(after.goods[0]!.origin).toBe('베트남');
    expect(after.docs.invoice).toBeNull();
  });

  it('보류된 배송은 모자란 서류를 다시 내면 통관이 이어진다', async () => {
    const server = await open();
    const { deliveryId: id } = await rowOf(server, '런던 편집 매장');
    expect((await act(server, id, 'docs/origin')).status).toBe(200);
    expect((await view(server, id)).state).toBe('customs');
    const delivery = (await call(server, 'GET', `/api/deliveries/${id}`)).body as Delivery;
    expect(delivery.issue).toBeNull();
    expect(delivery.events.at(-1)!.note).toContain('원산지 증명');
  });

  it('국내 배송에는 없고, 관리자만 보며, 배송을 지우면 함께 사라진다', async () => {
    const server = await open();
    const { items } = (await call(server, 'GET', '/api/deliveries')).body as { items: Delivery[] };
    const busan = items.find((item) => item.destination === 'busan')!;
    expect((await call(server, 'GET', `/api/exports/${busan.id}`)).status).toBe(409);
    expect((await call(server, 'GET', '/api/exports', { user: 'u-lee' })).status).toBe(403);
    const paris = items.find((item) => item.recipient === '파리 생활용품')!;
    await call(server, 'DELETE', `/api/deliveries/${paris.id}`, { ifMatch: paris.version });
    expect(await rowOf(server, '파리 생활용품')).toBeUndefined();
    expect((await call(server, 'GET', `/api/exports/${paris.id}`)).status).toBe(404);
  });
});
