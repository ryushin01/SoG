import type { Delivery, DeliveryGroup } from '@sog/domain';
import {
  byUrgency,
  deliveryGroup,
  deliveryLabel,
  deliveryPath,
  deliveryPosition,
} from '@sog/domain/deliveries';
import { GLOBE_COLOR } from '@/entities/delivery';

type Rgb = [number, number, number];

export interface GlobeSite {
  name: string;
  net: string;
  lat: number;
  lon: number;
  color: Rgb;
}

export interface GlobeArc {
  /** sites의 번호. 첫 번호는 늘 출발지(0) */
  path: number[];
  color: Rgb;
  id: string;
  /** 지금 있는 구간과 그 구간에서 간 정도 */
  leg?: number;
  at?: number;
  /** 같은 길의 둘째 배송부터는 길을 다시 긋지 않고 지금 자리만 찍습니다. */
  bare?: true;
}

export interface GlobeData {
  sites: GlobeSite[];
  arcs: GlobeArc[];
}

const rgb = (group: DeliveryGroup): Rgb => {
  const hex = GLOBE_COLOR[group];
  const at = (from: number) => Number.parseInt(hex.slice(from, from + 2), 16) / 255;
  return [at(1), at(3), at(5)];
};

/** 배송을 지구본 엔진이 그리는 도시와 길로 바꿉니다. 급한 배송의 색이 그 도시와 길의 색입니다. */
export function globeData(deliveries: readonly Delivery[], now: Date): GlobeData {
  const sites: GlobeSite[] = [];
  const index = new Map<string, number>();
  const arcs: GlobeArc[] = [];
  const drawn = new Set<string>();
  const count = new Map<string, number>();
  const ordered = [...deliveries].sort(byUrgency);
  for (const { destination } of ordered) count.set(destination, (count.get(destination) ?? 0) + 1);

  for (const delivery of ordered) {
    const path = deliveryPath(delivery).map((city, i, all) => {
      const known = index.get(city.name);
      const end = i === all.length - 1;
      const total = count.get(delivery.destination) ?? 1;
      const net = end ? `${deliveryLabel(delivery)}${total > 1 ? ` · ${total}건` : ''}` : '';
      if (known !== undefined) {
        // 경유지로 먼저 나온 도시가 도착지이기도 하면 그때 상태를 채웁니다.
        const site = sites[known];
        if (site && net && !site.net)
          Object.assign(site, { net, color: rgb(deliveryGroup(delivery)) });
        return known;
      }
      index.set(city.name, sites.length);
      sites.push({
        name: city.name,
        net: i === 0 ? '출발' : net,
        lat: city.lat,
        lon: city.lon,
        color: i === 0 ? [1, 1, 1] : rgb(deliveryGroup(delivery)),
      });
      return sites.length - 1;
    });
    const key = path.join('>');
    const { leg, at } = deliveryPosition(delivery, now);
    arcs.push({
      path,
      color: rgb(deliveryGroup(delivery)),
      id: delivery.id,
      // 아직 떠나지 않은 배송은 출발지에 겹치므로 따로 찍지 않습니다.
      ...(leg === 0 && at === 0 ? {} : { leg, at }),
      ...(drawn.has(key) ? { bare: true as const } : {}),
    });
    drawn.add(key);
  }
  return { sites, arcs };
}
