import type { Delivery } from '@sog/domain';
import { CITIES, type City } from '@sog/domain/deliveries';
import { FRAMES, project } from './projection';
import { layoutRoutes } from './routes';

const NOW = new Date('2027-01-02T03:00:00.000Z');
const hours = (count: number) => new Date(NOW.getTime() + count * 3_600_000).toISOString();

const delivery = (id: string, patch: Partial<Delivery> = {}): Delivery => ({
  id,
  code: id,
  recipient: '받는 곳',
  carrier: '운송사',
  destination: 'newyork',
  via: [],
  stage: 'in_transit',
  issue: null,
  hop: 0,
  contents: '물건',
  boxes: 1,
  weightKg: 1,
  eta: hours(10),
  firstEta: hours(10),
  createdAt: hours(-10),
  createdBy: 'u-park',
  events: [],
  version: 1,
  updatedAt: hours(-10),
  updatedBy: 'u-park',
  ...patch,
});

describe('배송 지도의 길', () => {
  it('모든 도시가 지도 안에 들어온다', () => {
    const cities: City[] = Object.values(CITIES);
    for (const city of cities) {
      const frame = city.domestic ? FRAMES.korea : FRAMES.world;
      const [x, y] = project(frame, city);
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(frame.width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(frame.height);
    }
  });

  it('같은 길은 한 줄로 묶고, 가장 급한 배송의 색과 건수를 쓴다', () => {
    const [route, ...others] = layoutRoutes(
      [delivery('a'), delivery('b', { issue: 'delayed', eta: hours(12) })],
      FRAMES.world,
      NOW,
      11,
    );
    expect(others).toEqual([]);
    expect(route!.color).toBe('#ca1540');
    expect(route!.label.note).toBe('지연 2시간 · 2건');
    expect(route!.dots.map((dot) => dot.color).sort()).toEqual(['#2680ec', '#ca1540']);
  });

  it('급한 길을 나중에 그려 위에 놓고, 이름표끼리 겹치지 않게 한다', () => {
    const routes = layoutRoutes(
      [
        delivery('late', { destination: 'london', issue: 'delayed' }),
        delivery('a', { destination: 'paris' }),
        delivery('b', { destination: 'rotterdam' }),
        delivery('c', { destination: 'frankfurt' }),
      ],
      FRAMES.world,
      NOW,
      11,
    );
    expect(routes.at(-1)!.key).toBe('london');
    expect(routes.at(-1)!.labelled).toBe(true);
    const spots = routes.filter((route) => route.labelled).map((r) => `${r.label.x},${r.label.y}`);
    expect(new Set(spots).size).toBe(spots.length);
  });
});
