import { allocate, stockStatus } from '@sog/domain';
import { describe, expect, it } from 'vitest';
import backofficeCopy from '../../../apps/backoffice/public/demo-seed.json';
import countCopy from '../../../apps/count/public/demo-seed.json';
import { DEMO_SEED } from './demo-seed';
import { materializeSeed } from './seed';
import { DEMO_SEED_NUMBER, generateSeed, serializeSeed } from './seed-generator';

/** 2026-11-27 15:30(한국 시간) */
const NOW = new Date('2026-11-27T06:30:00.000Z');

describe('데모 시드 생성(Faker 고정 seed)', () => {
  it('같은 seed면 언제나 같은 데이터가 나온다', () => {
    expect(serializeSeed(generateSeed(DEMO_SEED_NUMBER))).toBe(
      serializeSeed(generateSeed(DEMO_SEED_NUMBER)),
    );
    expect(serializeSeed(generateSeed(1))).not.toBe(serializeSeed(generateSeed(DEMO_SEED_NUMBER)));
  });

  it('저장소의 시드 파일은 지금 생성기로 다시 만든 것과 같다(pnpm --filter @sog/wms-server seed)', () => {
    expect(JSON.parse(serializeSeed(generateSeed()))).toEqual(DEMO_SEED);
  });

  it('두 앱이 정적 파일로 받는 시드도 같은 파일이다', () => {
    expect(backofficeCopy).toEqual(DEMO_SEED);
    expect(countCopy).toEqual(DEMO_SEED);
  });
});

describe('데모 창고 구성', () => {
  const { stores } = generateSeed();
  const statusOf = (skuId: string) => {
    const sku = stores.skus.find((item) => item.id === skuId)!;
    const onHand = stores.stocks
      .filter((stock) => stock.skuId === skuId)
      .reduce((sum, stock) => sum + stock.onHand, 0);
    return stockStatus(onHand, sku.safetyStock);
  };

  it('6개 구역 132칸, 10개 분류 120개 품목, 작업자 9명, 실사 10건, 출고 지시 12건', () => {
    expect(new Set(stores.locations.map((location) => location.zone))).toEqual(
      new Set(['A', 'B', 'C', 'D', 'E', 'F']),
    );
    expect(stores.locations).toHaveLength(132);
    expect(stores.skus).toHaveLength(120);
    expect(new Set(stores.skus.map((sku) => sku.category)).size).toBe(10);
    expect(stores.users).toHaveLength(9);
    expect(stores.counts).toHaveLength(10);
    expect(stores.orders).toHaveLength(12);
    // 품목 이름·번호 규칙: 첫 품목은 화면 예시(README)에 쓰는 USB-C 케이블
    expect(stores.skus[0]).toMatchObject({
      id: 'sku-10201',
      code: 'SOG-10201',
      name: '산업용 USB-C 케이블 1m',
    });
    expect(stores.skus.every((sku) => /^880\d{10}$/.test(sku.barcode))).toBe(true);
  });

  it('최근 60일 입출고가 하루 6~13건씩 있고, 품목마다 1~3곳에 나눠 둔다', () => {
    const manual = stores.movements.filter((movement) => movement.type !== 'count');
    const days = new Set(
      manual
        .filter((m) => m.at.startsWith('@d'))
        .map((m) => Math.floor(Number(m.at.slice(2)) / 864e5)),
    );
    expect(days.size).toBe(60);
    for (const sku of stores.skus) {
      const places = stores.stocks.filter((stock) => stock.skuId === sku.id).length;
      expect(places).toBeGreaterThanOrEqual(1);
      expect(places).toBeLessThanOrEqual(3);
    }
  });

  it('안전 재고 부족·품절 품목이 있고, 알림 장면(냉장 부족·냉동 품절)이 남는다', () => {
    const statuses = stores.skus.map((sku) => statusOf(sku.id));
    expect(statuses).toContain('low');
    expect(statuses).toContain('out');
    expect(statuses.filter((status) => status === 'ok').length).toBeGreaterThan(80);
    const alerts = stores.activity.filter(
      (item) => item.kind === 'stock.low' || item.kind === 'stock.out',
    );
    const alertSku = (kind: string, category: string) =>
      alerts.some(
        (item) =>
          item.kind === kind &&
          stores.skus.some(
            (sku) => sku.category === category && item.target === `/inventory/${sku.id}`,
          ),
      );
    expect(alertSku('stock.low', 'chilled')).toBe(true);
    expect(alertSku('stock.out', 'frozen')).toBe(true);
  });

  it('동시 수정 충돌: 첫 품목은 아무도 고치지 않은 v1이다', () => {
    expect(stores.skus[0]!.version).toBe(1);
    expect(stores.history.some((entry) => entry.skuId === 'sku-10201')).toBe(false);
  });

  it('마지막 재고 예약: 참치 통조림의 가용 재고를 두 관리자가 절반 넘게씩 예약하면 한쪽만 된다', () => {
    const tuna = stores.skus.find((sku) => sku.name === '참치 통조림 150g')!;
    const own = stores.stocks.filter((stock) => stock.skuId === tuna.id);
    const free = own.reduce((sum, stock) => sum + stock.onHand - stock.reserved, 0);
    expect(free).toBeGreaterThanOrEqual(2);
    const half = Math.floor(free / 2) + 1;
    expect(allocate(own, half)).not.toBeNull();
    expect(half * 2).toBeGreaterThan(free);
  });

  it('실사 도중 입출고: 진행 중인 실사(ct-003)에 아직 세지 않은 칸이 있다', () => {
    const task = stores.counts.find((count) => count.id === 'ct-003')!;
    expect(task.status).toBe('in_progress');
    const lines = stores.countLines.filter((line) => line.taskId === 'ct-003');
    expect(lines.some((line) => line.status === 'pending')).toBe(true);
    expect(lines.some((line) => line.status === 'counted')).toBe(true);
    // 검토 대기(ct-002)에는 차이가 있어 검토 화면에서 바로 보입니다.
    const review = stores.countLines.filter((line) => line.taskId === 'ct-002');
    expect(review.some((line) => line.countedQty !== line.expectedQty)).toBe(true);
  });
});

describe('시드 불러오기(시각 맞추기)', () => {
  it('시각 표시를 초기화 시점 기준 시각으로, 번호의 연월을 그때 연월로 바꾼다', () => {
    const rows = materializeSeed(DEMO_SEED, NOW);
    const iso = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
    for (const movement of rows.movements) {
      expect(movement.at).toMatch(iso);
      expect(Date.parse(String(movement.at))).toBeLessThan(NOW.getTime());
    }
    const count = rows.counts.find((row) => row.id === 'ct-002')!;
    expect(count.code).toBe('CC-2611-002');
    const order = rows.orders.find((row) => row.id === 'so-003')!;
    expect(order.code).toBe('SO-2611-0003');
    expect(Date.parse(String(order.dueAt))).toBeGreaterThan(NOW.getTime());
    expect(JSON.stringify(rows)).not.toMatch(/@[nd]-?\d|\{ym/);
  });

  it('같은 시드 파일과 같은 시각이면 언제나 같은 문서가 나온다', () => {
    expect(materializeSeed(DEMO_SEED, NOW)).toEqual(materializeSeed(DEMO_SEED, NOW));
  });

  it('모양이 맞지 않는 시드 파일은 받지 않는다', () => {
    expect(() => materializeSeed({ format: 2 }, NOW)).toThrow('데모 시드 파일이 올바르지 않습니다');
  });
});
