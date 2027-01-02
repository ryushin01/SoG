/**
 * 배송 규칙. 서울에서 세계 주요 도시와 국내 도시로 나가는 배송의 상태 이름, 색 묶음, 지금 위치, 요약을 정합니다.
 * 도시는 실제 좌표를 쓰고, 거래처와 운송사는 모두 지어낸 이름입니다.
 */
import type {
  Delivery,
  DeliveryGroup,
  DeliveryIssue,
  DeliveryStage,
  DeliverySummary,
} from './delivery-types';

export interface City {
  name: string;
  lat: number;
  lon: number;
  /** 국내 배송은 통관이 없고 지도도 따로 봅니다. */
  domestic?: true;
}

/** 모든 배송이 떠나는 곳 */
export const ORIGIN: City = { name: '서울', lat: 37.57, lon: 126.98, domestic: true };

/** 보낼 수 있는 도시. 경유지로도 고릅니다. */
export const CITIES = {
  tokyo: { name: '도쿄', lat: 35.68, lon: 139.69 },
  osaka: { name: '오사카', lat: 34.69, lon: 135.5 },
  shanghai: { name: '상하이', lat: 31.23, lon: 121.47 },
  hongkong: { name: '홍콩', lat: 22.32, lon: 114.17 },
  hanoi: { name: '하노이', lat: 21.03, lon: 105.85 },
  bangkok: { name: '방콕', lat: 13.76, lon: 100.5 },
  singapore: { name: '싱가포르', lat: 1.35, lon: 103.82 },
  jakarta: { name: '자카르타', lat: -6.21, lon: 106.85 },
  mumbai: { name: '뭄바이', lat: 19.08, lon: 72.88 },
  dubai: { name: '두바이', lat: 25.2, lon: 55.27 },
  istanbul: { name: '이스탄불', lat: 41.01, lon: 28.98 },
  cairo: { name: '카이로', lat: 30.04, lon: 31.24 },
  nairobi: { name: '나이로비', lat: -1.29, lon: 36.82 },
  johannesburg: { name: '요하네스버그', lat: -26.2, lon: 28.05 },
  frankfurt: { name: '프랑크푸르트', lat: 50.11, lon: 8.68 },
  rotterdam: { name: '로테르담', lat: 51.92, lon: 4.48 },
  paris: { name: '파리', lat: 48.86, lon: 2.35 },
  london: { name: '런던', lat: 51.51, lon: -0.13 },
  madrid: { name: '마드리드', lat: 40.42, lon: -3.7 },
  sydney: { name: '시드니', lat: -33.87, lon: 151.21 },
  auckland: { name: '오클랜드', lat: -36.85, lon: 174.76 },
  anchorage: { name: '앵커리지', lat: 61.22, lon: -149.9 },
  vancouver: { name: '밴쿠버', lat: 49.28, lon: -123.12 },
  losangeles: { name: '로스앤젤레스', lat: 34.05, lon: -118.24 },
  chicago: { name: '시카고', lat: 41.88, lon: -87.63 },
  newyork: { name: '뉴욕', lat: 40.71, lon: -74.01 },
  mexicocity: { name: '멕시코시티', lat: 19.43, lon: -99.13 },
  saopaulo: { name: '상파울루', lat: -23.55, lon: -46.63 },
  gangneung: { name: '강릉', lat: 37.75, lon: 128.88, domestic: true },
  gwangju: { name: '광주', lat: 35.16, lon: 126.85, domestic: true },
  busan: { name: '부산', lat: 35.18, lon: 129.08, domestic: true },
  jeju: { name: '제주', lat: 33.5, lon: 126.53, domestic: true },
} as const satisfies Record<string, City>;

export type CityId = keyof typeof CITIES;

export function isCityId(value: string): value is CityId {
  return Object.hasOwn(CITIES, value);
}

/** 도시 정보. 목록에서 빠진 도시가 저장되어 있으면 null */
export function cityOf(id: string): City | null {
  return isCityId(id) ? CITIES[id] : null;
}

export const DELIVERY_STAGES = [
  'ready',
  'collected',
  'in_transit',
  'hub_arrived',
  'hub_departed',
  'arrived',
  'customs',
  'cleared',
  'out_for_delivery',
  'delivered',
  'returning',
  'returned',
  'cancelled',
] as const satisfies readonly DeliveryStage[];

export const DELIVERY_ISSUES = [
  'delayed',
  'customs_hold',
  'failed',
  'damaged',
  'lost',
] as const satisfies readonly DeliveryIssue[];

export const DELIVERY_STAGE_LABEL: Record<DeliveryStage, string> = {
  ready: '출고 준비',
  collected: '집화 완료',
  in_transit: '운송 중',
  hub_arrived: '경유지 도착',
  hub_departed: '경유지 출발',
  arrived: '도착국 도착',
  customs: '통관 중',
  cleared: '통관 완료',
  out_for_delivery: '배송 출발',
  delivered: '배송 완료',
  returning: '반송 중',
  returned: '반송 완료',
  cancelled: '취소',
};

export const DELIVERY_ISSUE_LABEL: Record<DeliveryIssue, string> = {
  delayed: '지연',
  customs_hold: '통관 보류',
  failed: '배송 실패',
  damaged: '파손',
  lost: '분실',
};

/** 지도와 목록이 함께 쓰는 상태 색 묶음(여덟 가지) */
export const DELIVERY_GROUP_LABEL: Record<DeliveryGroup, string> = {
  ready: '준비',
  moving: '운송 중',
  hub: '경유지 도착',
  customs: '통관',
  done: '배송 완료',
  late: '지연',
  stopped: '보류·사고',
  back: '반송·취소',
};

const STAGE_GROUP: Record<DeliveryStage, DeliveryGroup> = {
  ready: 'ready',
  collected: 'ready',
  in_transit: 'moving',
  hub_arrived: 'hub',
  hub_departed: 'moving',
  arrived: 'moving',
  customs: 'customs',
  cleared: 'customs',
  out_for_delivery: 'moving',
  delivered: 'done',
  returning: 'back',
  returned: 'back',
  cancelled: 'back',
};

/** 더 움직이지 않는 단계. 끝난 배송의 지난 문제는 색에 쓰지 않습니다. */
const CLOSED: readonly DeliveryStage[] = ['delivered', 'returned', 'cancelled'];
/** 국내 배송에는 없는 단계 */
export const OVERSEAS_STAGES: readonly DeliveryStage[] = ['arrived', 'customs', 'cleared'];

type StageOf = Pick<Delivery, 'stage' | 'issue'>;

export const isClosed = (delivery: Pick<Delivery, 'stage'>): boolean =>
  CLOSED.includes(delivery.stage);

/** 색 묶음. 문제가 있으면 단계보다 문제가 먼저입니다. */
export function deliveryGroup(delivery: StageOf): DeliveryGroup {
  if (delivery.issue && !isClosed(delivery))
    return delivery.issue === 'delayed' ? 'late' : 'stopped';
  return STAGE_GROUP[delivery.stage];
}

/** 화면에 보일 상태 이름. 문제가 있으면 문제의 이름입니다. */
export function deliveryLabel(delivery: StageOf): string {
  return delivery.issue && !isClosed(delivery)
    ? DELIVERY_ISSUE_LABEL[delivery.issue]
    : DELIVERY_STAGE_LABEL[delivery.stage];
}

/** 먼저 봐야 하는 차례(작을수록 먼저) */
const URGENCY: Record<DeliveryGroup, number> = {
  late: 0,
  stopped: 1,
  back: 2,
  customs: 3,
  hub: 4,
  moving: 5,
  ready: 6,
  done: 7,
};

/** 문제가 있는 배송, 도착이 이른 배송 차례로 놓습니다. */
export function byUrgency(a: Delivery, b: Delivery): number {
  const order = URGENCY[deliveryGroup(a)] - URGENCY[deliveryGroup(b)];
  // 끝난 배송은 최근에 끝난 것부터, 나머지는 도착 예정이 이른 것부터
  const time = isClosed(a) ? b.eta.localeCompare(a.eta) : a.eta.localeCompare(b.eta);
  return order || time || a.code.localeCompare(b.code);
}

/** 서울부터 도착지까지의 도시 */
export function deliveryPath(delivery: Pick<Delivery, 'via' | 'destination'>): City[] {
  return [ORIGIN, ...[...delivery.via, delivery.destination].flatMap((id) => cityOf(id) ?? [])];
}

/**
 * 지금 있는 자리. leg는 몇째 구간인지(0부터), at은 그 구간의 얼마를 갔는지(0~1)입니다.
 * 위치 신호를 받지 않으므로 가는 중인 구간은 마지막 기록과 도착 예정 사이의 시간으로 어림합니다.
 */
export function deliveryPosition(delivery: Delivery, now: Date): { leg: number; at: number } {
  const last = delivery.via.length;
  const { stage } = delivery;
  if (stage === 'ready' || stage === 'collected' || stage === 'returned' || stage === 'cancelled')
    return { leg: 0, at: 0 };
  if (stage === 'hub_arrived') return { leg: Math.max(0, delivery.hop - 1), at: 1 };
  if (stage === 'in_transit' || stage === 'hub_departed' || stage === 'returning') {
    const from = Date.parse(delivery.events.at(-1)?.at ?? delivery.createdAt);
    const span = Date.parse(delivery.eta) - from;
    const gone = span > 0 ? (now.getTime() - from) / span : 0.5;
    // 구간 끝에 붙으면 도착한 것처럼 보이므로 가운데 쪽으로 가둡니다.
    const at = Math.min(0.8, Math.max(0.2, gone));
    return { leg: Math.min(delivery.hop, last), at: stage === 'returning' ? 1 - at : at };
  }
  return { leg: last, at: 1 };
}

/** 지금 위치를 글로. 예: 두바이 출발, 런던 세관 */
export function deliveryPlace(delivery: Delivery): string {
  const end = cityOf(delivery.destination)?.name ?? delivery.destination;
  const hub = cityOf(delivery.via[delivery.hop - 1] ?? '')?.name ?? '경유지';
  switch (delivery.stage) {
    case 'ready':
      return '서울 창고';
    case 'collected':
      return '서울 집화장';
    case 'in_transit':
      return `${ORIGIN.name} 출발`;
    case 'hub_arrived':
      return hub;
    case 'hub_departed':
      return `${hub} 출발`;
    case 'arrived':
      return end;
    case 'customs':
    case 'cleared':
      return `${end} 세관`;
    case 'out_for_delivery':
      return `${end} 배송지로 이동`;
    case 'delivered':
      return '인수 확인';
    case 'returning':
      return `${end}에서 되돌아오는 중`;
    case 'returned':
      return '서울 창고 입고';
    case 'cancelled':
      return '-';
  }
}

/** 처음 예정보다 늦어진 시간(ms). 늦지 않았으면 0 */
export const lateBy = (delivery: Pick<Delivery, 'eta' | 'firstEta'>): number =>
  Math.max(0, Date.parse(delivery.eta) - Date.parse(delivery.firstEta));

/** 늦은 시간을 글로. 예: 2일 3시간 */
export function lateText(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  const parts = [
    days ? `${days}일` : '',
    hours ? `${hours}시간` : '',
    !days && rest ? `${rest}분` : '',
  ];
  return parts.filter(Boolean).join(' ') || '1분 미만';
}

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
/** 한국 시간으로 며칠째인지(날짜 비교용) */
const dayOf = (time: number) => Math.floor((time + KST) / DAY);
const average = (values: number[]) =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;

/** 배송 현황의 지표와 색 묶음별 건수 */
export function summarizeDeliveries(deliveries: readonly Delivery[], now: Date): DeliverySummary {
  const groups: Record<DeliveryGroup, number> = {
    ready: 0,
    moving: 0,
    hub: 0,
    customs: 0,
    done: 0,
    late: 0,
    stopped: 0,
    back: 0,
  };
  for (const delivery of deliveries) groups[deliveryGroup(delivery)] += 1;
  const today = dayOf(now.getTime());
  const atStage = (delivery: Delivery, stage: DeliveryStage) => {
    const event = delivery.events.find((item) => item.stage === stage);
    return event ? Date.parse(event.at) : null;
  };
  const delivered = deliveries.flatMap((delivery) => {
    const end = delivery.stage === 'delivered' ? atStage(delivery, 'delivered') : null;
    if (end === null || now.getTime() - end > 30 * DAY) return [];
    const start = atStage(delivery, 'in_transit') ?? Date.parse(delivery.createdAt);
    const domestic = cityOf(delivery.destination)?.domestic === true;
    return [{ end, days: (end - start) / DAY, domestic, due: Date.parse(delivery.firstEta) }];
  });
  const late = deliveries.filter((delivery) => deliveryGroup(delivery) === 'late');
  return {
    total: deliveries.length,
    groups,
    departedToday: deliveries.filter((delivery) => {
      const at = atStage(delivery, 'in_transit');
      return at !== null && dayOf(at) === today;
    }).length,
    worstLateMs: Math.max(0, ...late.map(lateBy)),
    dueToday: deliveries.filter(
      (delivery) => !isClosed(delivery) && dayOf(Date.parse(delivery.eta)) === today,
    ).length,
    deliveredToday: delivered.filter((item) => dayOf(item.end) === today).length,
    onTimeRate: delivered.length
      ? delivered.filter((item) => item.end <= item.due).length / delivered.length
      : null,
    domesticDays: average(delivered.filter((item) => item.domestic).map((item) => item.days)),
    overseasDays: average(delivered.filter((item) => !item.domestic).map((item) => item.days)),
  };
}

/** 앞으로 지날 단계와 그곳. 끝났거나 되돌아오는 배송은 없습니다. */
export function remainingStages(delivery: Delivery): { stage: DeliveryStage; place: string }[] {
  const end = cityOf(delivery.destination);
  const name = end?.name ?? delivery.destination;
  const hubs = delivery.via.flatMap((id) => {
    const place = cityOf(id)?.name ?? id;
    return [
      { stage: 'hub_arrived' as const, place },
      { stage: 'hub_departed' as const, place },
    ];
  });
  const plan: { stage: DeliveryStage; place: string }[] = [
    { stage: 'ready', place: `${ORIGIN.name} 창고` },
    { stage: 'collected', place: `${ORIGIN.name} 집화장` },
    { stage: 'in_transit', place: ORIGIN.name },
    ...hubs,
    ...(end?.domestic
      ? []
      : ([
          { stage: 'arrived', place: name },
          { stage: 'customs', place: `${name} 세관` },
          { stage: 'cleared', place: `${name} 세관` },
        ] as const)),
    { stage: 'out_for_delivery', place: name },
    { stage: 'delivered', place: delivery.recipient },
  ];
  // 경유지가 둘이면 같은 단계가 두 번 나오므로 닿은 경유지 수만큼 건너뜁니다.
  const skip = delivery.stage.startsWith('hub_') ? delivery.hop : 1;
  let seen = 0;
  const now = plan.findIndex((item) => item.stage === delivery.stage && ++seen === skip);
  return now < 0 ? [] : plan.slice(now + 1);
}
