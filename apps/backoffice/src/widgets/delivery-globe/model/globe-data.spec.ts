import type { Delivery } from '@sog/domain';
import { describe, expect, it } from 'vitest';
import { globeData } from './globe-data';

const now = new Date('2027-01-02T03:00:00Z');
const delivery = (over: Partial<Delivery>): Delivery => ({
  id: 'd1',
  code: 'SH-2701-0001',
  recipient: '런던 서점',
  carrier: '온누리항공',
  destination: 'london',
  via: [],
  stage: 'in_transit',
  issue: null,
  hop: 0,
  contents: '책',
  boxes: 1,
  weightKg: 1,
  eta: '2027-01-03T03:00:00Z',
  firstEta: '2027-01-03T03:00:00Z',
  createdAt: '2027-01-01T03:00:00Z',
  createdBy: '신하늘',
  events: [],
  version: 1,
  updatedAt: '2027-01-01T03:00:00Z',
  updatedBy: '신하늘',
  ...over,
});

describe('globeData', () => {
  it('서울에서 시작하고, 경유지를 지나는 길과 지금 자리를 만든다', () => {
    const { sites, arcs } = globeData(
      [delivery({ via: ['dubai'], stage: 'hub_arrived', hop: 1 })],
      now,
    );
    expect(sites.map((site) => site.name)).toEqual(['서울', '두바이', '런던']);
    expect(sites[2]?.net).toBe('경유지 도착');
    expect(arcs).toEqual([expect.objectContaining({ path: [0, 1, 2], leg: 0, at: 1 })]);
  });

  it('같은 길은 한 번만 긋고, 급한 배송의 상태가 도시에 적힌다', () => {
    const { sites, arcs } = globeData(
      [delivery({ id: 'a' }), delivery({ id: 'b', issue: 'delayed' })],
      now,
    );
    expect(arcs.map(({ id, bare }) => [id, bare ?? false])).toEqual([
      ['b', false],
      ['a', true],
    ]);
    expect(sites[1]?.net).toBe('지연 · 2건');
  });

  it('아직 떠나지 않은 배송은 길만 있고 자리 표시가 없다', () => {
    const { arcs } = globeData([delivery({ stage: 'ready' })], now);
    expect(arcs[0]?.leg).toBeUndefined();
  });
});
