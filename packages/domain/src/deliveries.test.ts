import { describe, expect, it } from 'vitest';
import {
  byUrgency,
  CITIES,
  deliveryGroup,
  deliveryLabel,
  deliveryPath,
  deliveryPlace,
  deliveryPosition,
  DELIVERY_STAGES,
  lateBy,
  lateText,
  ORIGIN,
  remainingStages,
  summarizeDeliveries,
} from './deliveries';
import type { Delivery } from './delivery-types';

/** 2027-01-02 12:00(한국 시간) */
const NOW = new Date('2027-01-02T03:00:00.000Z');
const hours = (count: number) => new Date(NOW.getTime() + count * 3_600_000).toISOString();

function delivery(patch: Partial<Delivery> = {}): Delivery {
  return {
    id: 'sh-1',
    code: 'SH-2701-0001',
    recipient: '뉴욕 공구점',
    carrier: '푸른하늘항공',
    destination: 'newyork',
    via: [],
    stage: 'in_transit',
    issue: null,
    hop: 0,
    contents: '드릴',
    boxes: 1,
    weightKg: 1,
    eta: hours(10),
    firstEta: hours(10),
    createdAt: hours(-20),
    createdBy: 'u-park',
    events: [
      { stage: 'in_transit', issue: null, place: '서울', note: '', at: hours(-10), by: 'u-park' },
    ],
    version: 1,
    updatedAt: hours(-10),
    updatedBy: 'u-park',
    ...patch,
  };
}

describe('배송 상태', () => {
  it('문제가 있으면 단계보다 문제의 색과 이름이 먼저이고, 끝난 배송은 지난 문제를 쓰지 않는다', () => {
    expect(deliveryGroup(delivery())).toBe('moving');
    expect(deliveryGroup(delivery({ issue: 'delayed' }))).toBe('late');
    expect(deliveryLabel(delivery({ issue: 'delayed' }))).toBe('지연');
    expect(deliveryGroup(delivery({ issue: 'customs_hold' }))).toBe('stopped');
    expect(deliveryGroup(delivery({ stage: 'delivered', issue: 'delayed' }))).toBe('done');
    expect(deliveryLabel(delivery({ stage: 'delivered', issue: 'delayed' }))).toBe('배송 완료');
  });

  it('문제가 있는 배송이 먼저, 그 안에서는 도착이 이른 것이 먼저다', () => {
    const items = [
      delivery({ code: 'done', stage: 'delivered', eta: hours(-30) }),
      delivery({ code: 'done-new', stage: 'delivered', eta: hours(-2) }),
      delivery({ code: 'move' }),
      delivery({ code: 'late-far', issue: 'delayed', eta: hours(40) }),
      delivery({ code: 'late-near', issue: 'delayed', eta: hours(4) }),
    ];
    expect(items.sort(byUrgency).map((item) => item.code)).toEqual([
      'late-near',
      'late-far',
      'move',
      'done-new',
      'done',
    ]);
  });
});

describe('배송 경로와 위치', () => {
  const two = { via: ['dubai', 'nairobi'], destination: 'johannesburg' };

  it('서울에서 출발해 경유지를 거쳐 도착지로 간다', () => {
    expect(deliveryPath(delivery(two)).map((city) => city.name)).toEqual([
      ORIGIN.name,
      '두바이',
      '나이로비',
      '요하네스버그',
    ]);
  });

  it('가는 중에는 시간으로 어림하고, 경유지와 도착지에서는 그 자리에 선다', () => {
    expect(deliveryPosition(delivery(), NOW)).toEqual({ leg: 0, at: 0.5 });
    // 예정이 지나도 구간 끝에 붙이지 않는다
    expect(deliveryPosition(delivery({ eta: hours(-1) }), NOW).at).toBe(0.8);
    expect(deliveryPosition(delivery({ eta: hours(-20) }), NOW).at).toBe(0.5);
    expect(deliveryPosition(delivery({ ...two, stage: 'hub_arrived', hop: 2 }), NOW)).toEqual({
      leg: 1,
      at: 1,
    });
    expect(deliveryPosition(delivery({ ...two, stage: 'hub_departed', hop: 1 }), NOW).leg).toBe(1);
    expect(deliveryPosition(delivery({ ...two, stage: 'customs', hop: 2 }), NOW)).toEqual({
      leg: 2,
      at: 1,
    });
    expect(deliveryPosition(delivery({ stage: 'ready' }), NOW)).toEqual({ leg: 0, at: 0 });
  });

  it('모든 단계에 지금 위치를 글로 적을 수 있다', () => {
    for (const stage of DELIVERY_STAGES)
      expect(deliveryPlace(delivery({ ...two, stage, hop: 1 }))).toBeTruthy();
    expect(deliveryPlace(delivery({ ...two, stage: 'hub_departed', hop: 2 }))).toBe(
      '나이로비 출발',
    );
  });

  it('남은 단계는 지금 다음부터이고, 국내에는 통관이 없다', () => {
    const rest = remainingStages(delivery({ ...two, stage: 'hub_arrived', hop: 2 }));
    expect(rest[0]).toEqual({ stage: 'hub_departed', place: '나이로비' });
    expect(rest.map((item) => item.stage)).toContain('customs');
    const domestic = remainingStages(delivery({ destination: 'busan' }));
    expect(domestic.map((item) => item.stage)).toEqual(['out_for_delivery', 'delivered']);
    expect(remainingStages(delivery({ stage: 'returning' }))).toEqual([]);
  });

  it('도시 좌표는 모두 지도 범위 안이다', () => {
    for (const city of Object.values(CITIES)) {
      expect(Math.abs(city.lat)).toBeLessThan(70);
      expect(Math.abs(city.lon)).toBeLessThanOrEqual(180);
    }
  });
});

describe('늦은 시간과 요약', () => {
  it('처음 예정보다 늦어진 만큼만 센다', () => {
    expect(lateBy(delivery({ eta: hours(12), firstEta: hours(10) }))).toBe(2 * 3_600_000);
    expect(lateBy(delivery({ eta: hours(8), firstEta: hours(10) }))).toBe(0);
    expect(lateText(51 * 3_600_000)).toBe('2일 3시간');
    expect(lateText(100 * 60_000)).toBe('1시간 40분');
    expect(lateText(10_000)).toBe('1분 미만');
  });

  it('오늘 출발·도착과 정시 도착률, 평균 기간을 배송에서 센다', () => {
    const done = (destination: string, days: number, end: number, due: number) =>
      delivery({
        destination,
        stage: 'delivered',
        eta: hours(end),
        firstEta: hours(due),
        events: [
          {
            stage: 'in_transit',
            issue: null,
            place: '',
            note: '',
            at: hours(end - days * 24),
            by: '',
          },
          { stage: 'delivered', issue: null, place: '', note: '', at: hours(end), by: '' },
        ],
      });
    const summary = summarizeDeliveries(
      [
        delivery({ issue: 'delayed', eta: hours(5), firstEta: hours(1) }),
        delivery({ events: [] }),
        done('busan', 1, -2, 0),
        done('tokyo', 3, -50, -60),
        // 서른 날이 지난 것은 지표에 넣지 않는다
        done('tokyo', 3, -800, -900),
      ],
      NOW,
    );
    expect(summary).toMatchObject({
      total: 5,
      departedToday: 1,
      dueToday: 2,
      deliveredToday: 1,
      worstLateMs: 4 * 3_600_000,
      onTimeRate: 0.5,
      domesticDays: 1,
      overseasDays: 3,
    });
    expect(summary.groups).toMatchObject({ late: 1, moving: 1, done: 3 });
    expect(summarizeDeliveries([], NOW)).toMatchObject({ onTimeRate: null, domesticDays: null });
  });
});
