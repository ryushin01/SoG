import { describe, expect, it } from 'vitest';
import type { GoodsReturn } from './return-types';
import {
  byReturnOrder,
  returnGroup,
  returnLabel,
  returnOutcome,
  returnPlace,
  summarizeReturns,
} from './returns';

const now = new Date('2027-01-02T03:00:00Z');
const item = (over: Partial<GoodsReturn> = {}): GoodsReturn => ({
  id: 'rt-1',
  code: 'RT-2701-0001',
  sender: '광주 전기 재료',
  skuId: 'sku-1',
  qty: 6,
  reason: 'changed_mind',
  stage: 'coming',
  place: '대전 물류소',
  expectedAt: '2027-01-02T09:00:00Z',
  arrivedAt: null,
  restocked: 0,
  quarantined: 0,
  discarded: 0,
  locationId: null,
  note: '',
  inspectedAt: null,
  inspectedBy: null,
  createdAt: '2027-01-01T00:00:00Z',
  createdBy: 'u-kim',
  version: 1,
  updatedAt: '2027-01-01T00:00:00Z',
  updatedBy: 'u-kim',
  ...over,
});
const done = (over: Partial<GoodsReturn>) =>
  item({ stage: 'done', inspectedAt: '2027-01-01T00:00:00Z', ...over });

describe('반품', () => {
  it('검수에서 다시 팔 것이 하나도 없고 격리했으면 파손, 아니면 반송 완료다', () => {
    expect(returnLabel(item())).toBe('반송 중');
    expect(returnLabel(item({ stage: 'waiting' }))).toBe('검수 대기');
    expect(returnLabel(done({ quarantined: 6 }))).toBe('파손');
    expect(returnLabel(done({ restocked: 4, quarantined: 2 }))).toBe('반송 완료');
    expect(returnOutcome(done({ restocked: 4, discarded: 2 }))).toBe('재입고 4 · 폐기 2');
  });

  it('하나로 끝난 처리는 이름만, 재입고는 단위까지 적는다', () => {
    expect(returnOutcome(item())).toBe('-');
    expect(returnOutcome(done({ restocked: 6 }), '개')).toBe('재입고 6개');
    expect(returnOutcome(done({ quarantined: 6 }))).toBe('격리');
    expect(returnOutcome(done({ discarded: 6 }))).toBe('폐기');
    expect(returnOutcome(done({ restocked: 1, quarantined: 2, discarded: 3 }))).toBe(
      '재입고 1 · 격리 2 · 폐기 3',
    );
  });

  it('상태마다 지금 위치와 색 묶음이 다르다', () => {
    const at = (over: GoodsReturn, locationCode: string | null = null) => [
      returnPlace({ ...over, skuName: '케이블', unit: '개', locationCode }),
      returnGroup(over),
    ];
    expect(at(item())).toEqual(['대전 물류소', 'back']);
    expect(at(item({ stage: 'waiting' }))).toEqual(['반품 구역 R-02', 'ready']);
    expect(at(done({ restocked: 6 }), 'B-04-2')).toEqual(['B-04-2', 'done']);
    expect(at(done({ restocked: 6 }))[0]).toBe('재입고');
    expect(at(done({ quarantined: 6 }))).toEqual(['격리 구역 Q-02', 'stopped']);
    expect(at(done({ discarded: 6 }))).toEqual(['폐기 구역', 'done']);
  });

  it('돌아오는 중이 맨 위, 검수는 오래 기다린 것부터, 끝난 것이 맨 아래에 온다', () => {
    const order = [
      done({ id: 'a' }),
      item({ id: 'b' }),
      item({ id: 'c', stage: 'waiting', arrivedAt: '2027-01-02T01:00:00Z' }),
      item({ id: 'd', stage: 'waiting', arrivedAt: '2026-12-31T01:00:00Z' }),
    ].sort(byReturnOrder);
    expect(order.map(({ id }) => id)).toEqual(['b', 'd', 'c', 'a']);
  });

  it('지표: 오늘 예정, 가장 오래 기다린 시간, 최근 30일 재입고 비율, 많은 까닭', () => {
    const summary = summarizeReturns(
      [
        item(),
        item({ stage: 'waiting', arrivedAt: '2027-01-01T03:00:00Z' }),
        done({ qty: 4, restocked: 3, discarded: 1, reason: 'defective' }),
        done({ qty: 9, discarded: 9, inspectedAt: '2026-11-01T00:00:00Z' }),
      ],
      now,
    );
    expect(summary).toEqual({
      coming: 1,
      dueToday: 1,
      waiting: 1,
      oldestMs: 86_400_000,
      restockRate: 0.75,
      topReason: { reason: 'changed_mind', share: 0.75 },
    });
    expect(summarizeReturns([], now)).toMatchObject({ restockRate: null, topReason: null });
  });
});
