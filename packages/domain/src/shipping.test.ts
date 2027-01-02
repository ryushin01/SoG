import { describe, expect, it } from 'vitest';
import { code128Modules } from './code128';
import {
  checkBox,
  findLine,
  isPacked,
  packedKg,
  parseBoxLabel,
  planBoxes,
  sizeText,
  tripProgress,
  tripTitle,
} from './shipping';
import type { PackBoxView, TripView } from './shipping-types';

type Measured = { id: string; weight: number; dimensions: [number, number, number] };
const sku = (id: string, weight: number, side: number): Measured => ({
  id,
  weight,
  dimensions: [side, side, side],
});

describe('상자 나누기', () => {
  const goods: Record<string, Measured> = {
    light: sku('light', 100, 100),
    heavy: sku('heavy', 9_000, 100),
    huge: sku('huge', 1_000, 900),
  };
  const plan = (...lines: [string, number][]) =>
    planBoxes(
      lines.map(([skuId, qty]) => ({ skuId, qty })),
      (id) => goods[id],
    );

  it('적으면 작은 상자 하나에 담고, 줄마다 수량을 모은다', () => {
    const [box, ...rest] = plan(['light', 4]);
    expect(rest).toEqual([]);
    expect(box).toMatchObject({ no: 1, size: 'small', lines: [{ skuId: 'light', qty: 4 }] });
  });

  it('무게나 부피가 넘치면 다음 상자로 넘기고, 모두 더하면 처음 수량과 같다', () => {
    const heavy = plan(['heavy', 5], ['light', 1]);
    expect(heavy.map((box) => box.no)).toEqual([1, 2, 3]);
    const sum = (id: string) =>
      heavy.flatMap((box) => box.lines).reduce((n, l) => n + (l.skuId === id ? l.qty : 0), 0);
    expect([sum('heavy'), sum('light')]).toEqual([5, 1]);
    expect(plan(['huge', 2]).map((box) => box.size)).toEqual(['large', 'large']);
    expect(plan(['unknown', 2])).toHaveLength(1);
  });
});

describe('상자', () => {
  const line = {
    sku: { id: 's', code: 'SOG-1', barcode: '880', name: '케이블', unit: 'EA', weight: 350 },
    qty: 10,
  };
  const box: PackBoxView = {
    no: 1,
    lines: [line],
    size: 'medium',
    weightKg: 0,
    closedAt: null,
    closedBy: null,
  };
  it('무게는 담은 물건에 빈 상자를 더한다', () => {
    expect(packedKg([line], 'medium')).toBe(3.9);
    expect(sizeText('medium')).toBe('중형 400×300×250');
  });
  it('바코드나 품목 코드로 줄을 찾는다', () => {
    expect(findLine(box, ' sog-1 ')).toBe(line);
    expect(findLine(box, '880')).toBe(line);
    expect(findLine(box, '881')).toBeUndefined();
    expect(isPacked({ boxes: [box] })).toBe(false);
  });
});

describe('상차', () => {
  const trip = (bound: string, dock: number, code: string, loaded: number[] = []): TripView => ({
    id: bound,
    code: 'TR-2701-0001',
    bound,
    vehicle: '11톤 트럭',
    dock,
    departAt: '2027-01-02T07:30:00Z',
    departedAt: null,
    loads: [{ deliveryId: `d-${bound}`, code, recipient: '뉴욕 공구점', boxes: 3, loaded }],
    createdAt: '2027-01-02T00:00:00Z',
    createdBy: 'u-kim',
    version: 1,
    updatedAt: '2027-01-02T00:00:00Z',
    updatedBy: 'u-kim',
  });
  const incheon = trip('인천', 3, 'SH-2701-0441', [1, 9]);
  const busan = trip('부산', 5, 'SH-2701-0440');

  it('이 편의 상자만 싣고, 다른 편의 상자는 옮길 문을 알려 준다', () => {
    expect(checkBox('sh-2701-0441/2', incheon, [busan])).toEqual({
      ok: true,
      deliveryId: 'd-인천',
      no: 2,
    });
    expect(checkBox('SH-2701-0440/3', incheon, [busan])).toEqual({
      ok: false,
      message: '이 상자는 부산행입니다. 5번 상차문으로 옮기세요.',
      label: 'SH-2701-0440 / 3',
    });
    const messageOf = (text: string) => {
      const result = checkBox(text, incheon, [busan]);
      return result.ok ? '' : result.message;
    };
    expect(messageOf('SH-2701-0441/1')).toBe('이미 실은 상자입니다.');
    expect(messageOf('SH-2701-0441/4')).toBe('이 배송은 상자가 3개입니다.');
    expect(messageOf('SH-2701-0999/1')).toBe('이 운송편에 실을 상자가 아닙니다.');
    expect(messageOf('8800000000001')).toContain('상자 송장이 아닙니다');
  });

  it('없어진 상자 번호는 실은 수에서 뺀다', () => {
    expect(tripProgress(incheon)).toEqual({ loaded: 1, total: 3 });
    expect(tripTitle(incheon)).toBe('인천행 11톤 트럭');
    expect(parseBoxLabel('SH-2701-0441')).toBeNull();
  });
});

describe('Code 128', () => {
  it('글자마다 11모듈이고 시작·검증·끝 부호가 붙는다', () => {
    const modules = code128Modules('SH-2701-0441/2')!;
    expect(modules).toHaveLength(11 * (14 + 2) + 13);
    expect(modules.startsWith('11010010000')).toBe(true);
    expect(modules.endsWith('1100011101011')).toBe(true);
    expect(code128Modules('한글')).toBeNull();
  });
  it('알려진 값과 같다(PJJ123C의 검증 글자는 값 55)', () => {
    // 위키백과의 본보기는 A 묶음(시작 103)이라 B 묶음(104)에서는 검증 값이 1 큽니다.
    const modules = code128Modules('PJJ123C')!;
    expect(modules.slice(-24, -13)).toBe('11101000110');
  });
});
