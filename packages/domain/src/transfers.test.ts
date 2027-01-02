import { describe, expect, it } from 'vitest';
import type { TransferLine, TransferRow } from './transfer-types';
import { byTransferOrder, summarizeTransfers, transferGap, transferState } from './transfers';

const now = new Date('2027-01-02T05:00:00Z');
const line = (qty: number, received: number | null = null): TransferLine => ({
  skuId: 'a',
  qty,
  received,
});
const row = (over: Partial<TransferRow>): TransferRow =>
  ({
    from: 'pyeongtaek',
    to: 'rotterdam',
    state: 'moving',
    qty: 10,
    eta: '2027-01-06T00:00:00Z',
    receivedAt: null,
    ...over,
  }) as TransferRow;

describe('창고 이동', () => {
  it('도착 예정이 지나면 확인을 기다리고, 받은 수량이 다르면 차이가 난 것이다', () => {
    const at = (eta: string, receivedAt: string | null, ...lines: TransferLine[]) =>
      transferState({ eta, receivedAt, lines }, now);
    expect(at('2027-01-03T00:00:00Z', null, line(3))).toBe('moving');
    expect(at('2027-01-02T04:00:00Z', null, line(3))).toBe('arrived');
    expect(at('2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z', line(3, 3))).toBe('received');
    // 합은 같지만 품목끼리 엇갈림
    const crossed = [line(3, 2), line(3, 4)];
    expect(at('2027-01-01T00:00:00Z', '2027-01-01T00:00:00Z', ...crossed)).toBe('short');
    expect(transferGap({ lines: crossed })).toBe('품목이 엇갈림');
    expect(transferGap({ lines: [line(300, 294)] })).toBe('6개 모자람');
    expect(transferGap({ lines: [line(3, 3)] })).toBe('-');
    expect(transferGap({ lines: [line(3)] })).toBe('-');
  });

  it('받을 차례가 맨 위, 그다음 곧 도착할 것, 끝난 것은 최근부터', () => {
    const rows = [
      row({ id: '4', state: 'received', receivedAt: '2026-12-24T00:00:00Z' }),
      row({ id: '3', state: 'short', receivedAt: '2026-12-29T00:00:00Z' }),
      row({ id: '2', eta: '2027-01-06T00:00:00Z' }),
      row({ id: '1', eta: '2027-01-04T00:00:00Z' }),
      row({ id: '0', state: 'arrived', eta: '2027-01-02T02:00:00Z' }),
    ];
    expect([...rows].sort(byTransferOrder).map(({ id }) => id)).toEqual(['0', '1', '2', '3', '4']);
    expect(summarizeTransfers([...rows, row({ from: 'singapore', qty: 5 })], now)).toEqual({
      moving: 4,
      dueToday: 1,
      movingQty: 35,
      fromHome: 30,
      arrived: 1,
      arrivedAt: '로테르담 거점',
      short: 1,
    });
  });
});
