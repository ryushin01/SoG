import { describe, expect, it } from 'vitest';
import { byCustomsOrder, customsState, docProblem, exportGoods, exportTotal } from './exports';
import type { ExportRow } from './export-types';
import type { Sku } from './types';

const sku = (id: string, name: string): Sku =>
  ({ id, name, category: 'electronics', unitCost: 1000 }) as Sku;
const skus = [sku('a', '케이블'), sku('b', '센서')];
const box = (...lines: [string, number][]) => ({
  no: 1,
  lines: lines.map(([skuId, qty]) => ({ skuId, qty })),
  size: 'small' as const,
  weightKg: 0,
  closedAt: null,
  closedBy: null,
});

describe('수출 서류', () => {
  it('포장이 있으면 상자에 나뉜 같은 품목을 모은다', () => {
    const pack = { boxes: [box(['a', 3]), box(['a', 2], ['b', 1], ['없음', 1])] };
    const goods = exportGoods({ contents: '케이블 외 1종', boxes: 2 }, pack, skus);
    expect(goods.map(({ name, qty }) => [name, qty])).toEqual([
      ['케이블', 5],
      ['센서', 1],
    ]);
    expect(exportTotal(goods)).toBe(6000);
  });

  it('포장이 없으면 보내는 물건의 이름으로 찾고, 못 찾으면 비워 둔다', () => {
    expect(exportGoods({ contents: '센서 외 2종', boxes: 7 }, undefined, skus)[0]).toMatchObject({
      name: '센서',
      qty: 7,
      hs: '8536.50',
    });
    const empty = exportGoods({ contents: '수제 도자기', boxes: 1 }, undefined, skus);
    expect(empty[0]).toMatchObject({ name: '수제 도자기', hs: '', unitPrice: 0 });
    expect(docProblem('invoice', empty)).toContain('단가');
    expect(docProblem('origin', empty)).toContain('원산지');
    expect(docProblem('packing', empty)).toBeNull();
    expect(
      docProblem('invoice', exportGoods({ contents: '센서', boxes: 1 }, undefined, skus)),
    ).toBe(null);
  });

  it('상태는 배송 단계와 신고, 세관이 받아들인 때로 정해진다', () => {
    const now = new Date('2027-01-02T05:00:00Z');
    const at = (stage: Parameters<typeof customsState>[0]['stage'], file?: [string, string]) =>
      customsState(
        { stage, issue: null },
        file && { declaredAt: file[0], acceptedAt: file[1] },
        now,
      );
    expect(at('ready')).toBe('preparing');
    expect(at('ready', ['2027-01-02T04:55:00Z', '2027-01-02T05:05:00Z'])).toBe('declared');
    expect(at('in_transit', ['2027-01-02T03:00:00Z', '2027-01-02T04:00:00Z'])).toBe('exported');
    expect(at('customs')).toBe('customs');
    expect(at('cleared')).toBe('cleared');
    expect(at('delivered')).toBe('closed');
    expect(customsState({ stage: 'customs', issue: 'customs_hold' }, undefined, now)).toBe('held');
  });

  it('준비할 것이 맨 위, 끝난 통관이 맨 아래에 온다', () => {
    const row = (state: ExportRow['state'], code: string) => ({ state, code }) as ExportRow;
    const rows = [
      row('cleared', '1'),
      row('preparing', '2'),
      row('preparing', '3'),
      row('held', '4'),
    ];
    expect(rows.sort(byCustomsOrder).map(({ code }) => code)).toEqual(['3', '2', '4', '1']);
  });
});
