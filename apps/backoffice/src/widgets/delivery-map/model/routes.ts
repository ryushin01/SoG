import type { Delivery } from '@sog/domain';
import {
  byUrgency,
  deliveryGroup,
  deliveryLabel,
  deliveryPath,
  deliveryPosition,
  lateBy,
  lateText,
} from '@sog/domain/deliveries';
import { GROUP_COLOR } from '@/entities/delivery';
import { type Frame, type Point, project } from './projection';

interface Curve {
  from: Point;
  bend: Point;
  to: Point;
}

/** 휜 정도. 길이에 비례하되 지도를 벗어나지 않게 가둡니다. */
function curve(from: Point, to: Point): Curve {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const length = Math.hypot(dx, dy) || 1;
  const up = Math.min(70, length * 0.2);
  // 선에 수직인 방향 가운데 위쪽(거의 세로인 선은 오른쪽)으로 휩니다.
  const side = dx >= 0 ? 1 : -1;
  return {
    from,
    bend: [
      (from[0] + to[0]) / 2 + (dy / length) * up * side,
      (from[1] + to[1]) / 2 - (Math.abs(dx) / length) * up,
    ],
    to,
  };
}

function along({ from, bend, to }: Curve, t: number): Point {
  const at = (i: 0 | 1) => (1 - t) ** 2 * from[i] + 2 * (1 - t) * t * bend[i] + t * t * to[i];
  return [at(0), at(1)];
}

const fixed = (value: number) => value.toFixed(1);

export interface RouteView {
  key: string;
  color: string;
  d: string;
  /** 경유지와 도착지의 고리 */
  stops: { x: number; y: number; end: boolean }[];
  /** 배송마다의 지금 위치 */
  dots: { id: string; x: number; y: number; color: string }[];
  label: { x: number; y: number; anchor: 'start' | 'middle' | 'end'; name: string; note: string };
  /** 이름을 놓을 자리가 없으면 false. 목록에는 그대로 있습니다. */
  labelled: boolean;
}

type Box = [left: number, top: number, right: number, bottom: number];
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
/** 글자 폭 어림(한글은 한 글자가 글자 크기만큼) */
const widthOf = (text: string, size: number) =>
  [...text].reduce((sum, char) => sum + (char > '⺀' ? size * 0.93 : size * 0.55), 0);

/**
 * 같은 길로 가는 배송을 한 줄로 묶습니다. 선 색은 가장 먼저 봐야 할 배송의 상태이고, 급한 길을 맨 위에 그립니다.
 * size는 지도 좌표로 본 글자 크기입니다(지도가 작게 그려질수록 크게).
 */
export function layoutRoutes(
  deliveries: readonly Delivery[],
  frame: Frame,
  now: Date,
  size: number,
): RouteView[] {
  const groups = new Map<string, Delivery[]>();
  for (const delivery of [...deliveries].sort(byUrgency)) {
    const key = [...delivery.via, delivery.destination].join('>');
    groups.set(key, [...(groups.get(key) ?? []), delivery]);
  }
  const around = ([x, y]: Point, r: number): Box => [x - r, y - r, x + r, y + r];
  const shapes = [...groups].map(([key, own]) => {
    const path = deliveryPath(own[0]!);
    const points = path.map((city) => project(frame, city));
    const legs = points.slice(1).map((point, i) => curve(points[i]!, point));
    const dots = own.flatMap((delivery) => {
      const { leg, at } = deliveryPosition(delivery, now);
      const line = legs[leg];
      // 아직 떠나지 않은 배송은 출발지에 겹치므로 따로 찍지 않습니다.
      if (!line || (leg === 0 && at === 0)) return [];
      const [x, y] = along(line, at);
      return [{ id: delivery.id, x, y, color: GROUP_COLOR[deliveryGroup(delivery)] }];
    });
    return { key, own, path, points, legs, dots };
  });
  // 이름표가 점과 고리를 가리지 않게 그 자리를 먼저 막아 둡니다.
  const taken: Box[] = shapes.flatMap(({ dots, points }) => [
    ...points.map((point) => around(point, 4)),
    ...dots.map((dot) => around([dot.x, dot.y], 5)),
  ]);
  const views = shapes.map(({ key, own, path, points, legs, dots }): RouteView => {
    const first = own[0]!;
    // 이름표는 제 선 위에도 놓지 않습니다.
    const line = legs.flatMap((leg) =>
      Array.from({ length: 24 }, (_, i) => around(along(leg, i / 24), 1)),
    );
    const end = points.at(-1)!;
    const name = path.at(-1)!.name;
    const late = deliveryGroup(first) === 'late' ? ` ${lateText(lateBy(first))}` : '';
    const note = `${deliveryLabel(first)}${late}${own.length > 1 ? ` · ${own.length}건` : ''}`;
    const width = Math.max(widthOf(name, size), widthOf(note, size * 0.88));
    const gap = size * 0.9;
    const spots = [
      { dx: gap, dy: size * 0.3, anchor: 'start' as const },
      { dx: -gap, dy: size * 0.3, anchor: 'end' as const },
      { dx: 0, dy: size * 1.7, anchor: 'middle' as const },
      { dx: 0, dy: -size * 1.9, anchor: 'middle' as const },
      { dx: gap, dy: size * 1.5, anchor: 'start' as const },
      { dx: -gap, dy: -size * 1.1, anchor: 'end' as const },
      { dx: gap, dy: -size * 1.1, anchor: 'start' as const },
      { dx: -gap, dy: size * 1.5, anchor: 'end' as const },
    ].map((spot) => {
      const x = end[0] + spot.dx;
      const y = end[1] + spot.dy;
      const left = spot.anchor === 'start' ? x : spot.anchor === 'end' ? x - width : x - width / 2;
      const box: Box = [left, y - size, left + width, y + size * 1.3];
      return { ...spot, x, y, box };
    });
    const inside = (box: Box) =>
      box[0] > 2 && box[2] < frame.width - 2 && box[1] > 2 && box[3] < frame.height - 2;
    const free = spots.find(
      (spot) => inside(spot.box) && ![...taken, ...line].some((b) => overlaps(b, spot.box)),
    );
    const spot = free ?? spots[0]!;
    if (free) taken.push(free.box);
    return {
      key,
      color: GROUP_COLOR[deliveryGroup(first)],
      d: legs
        .map(
          (leg) =>
            `M${fixed(leg.from[0])} ${fixed(leg.from[1])}Q${fixed(leg.bend[0])} ${fixed(leg.bend[1])} ${fixed(leg.to[0])} ${fixed(leg.to[1])}`,
        )
        .join(''),
      stops: points.slice(1).map(([x, y], i) => ({ x, y, end: i === points.length - 2 })),
      dots,
      label: { x: spot.x, y: spot.y, anchor: spot.anchor, name, note },
      labelled: Boolean(free),
    };
  });
  // 급한 것부터 이름 자리를 잡고, 그리기는 급한 것이 위로 오게 뒤집습니다.
  return views.reverse();
}
