/** 배송 문서와 요청·응답 타입 */
import type { ISODateString, Versioned } from './types';

/** 배송이 지나는 단계 */
export type DeliveryStage =
  | 'ready'
  | 'collected'
  | 'in_transit'
  | 'hub_arrived'
  | 'hub_departed'
  | 'arrived'
  | 'customs'
  | 'cleared'
  | 'out_for_delivery'
  | 'delivered'
  | 'returning'
  | 'returned'
  | 'cancelled';

/** 단계와 따로 붙는 문제 */
export type DeliveryIssue = 'delayed' | 'customs_hold' | 'failed' | 'damaged' | 'lost';

export type DeliveryGroup =
  'ready' | 'moving' | 'hub' | 'customs' | 'done' | 'late' | 'stopped' | 'back';

/** 지나온 기록 한 줄 */
export interface DeliveryEvent {
  stage: DeliveryStage;
  issue: DeliveryIssue | null;
  /** 그때 있던 곳 */
  place: string;
  note: string;
  at: ISODateString;
  by: string;
}

export interface Delivery extends Versioned {
  id: string;
  /** 송장 번호. 예: SH-2701-0042 */
  code: string;
  recipient: string;
  carrier: string;
  /** 도착 도시(CITIES의 키) */
  destination: string;
  /** 지나가는 도시(차례대로, 두 곳까지) */
  via: string[];
  stage: DeliveryStage;
  issue: DeliveryIssue | null;
  /** 지금까지 닿은 경유지 수 */
  hop: number;
  contents: string;
  boxes: number;
  weightKg: number;
  /** 지금의 도착 예정 */
  eta: ISODateString;
  /** 처음 정한 도착 예정. 늦은 시간을 셀 때 씁니다. */
  firstEta: ISODateString;
  createdAt: ISODateString;
  createdBy: string;
  events: DeliveryEvent[];
}

export interface DeliverySummary {
  total: number;
  groups: Record<DeliveryGroup, number>;
  departedToday: number;
  worstLateMs: number;
  dueToday: number;
  deliveredToday: number;
  /** 최근 30일에 처음 예정 안에 도착한 비율(0~1). 도착한 배송이 없으면 null */
  onTimeRate: number | null;
  domesticDays: number | null;
  overseasDays: number | null;
}

export interface DeliveryList {
  items: Delivery[];
  summary: DeliverySummary;
}

/** 배송 등록 */
export interface CreateDeliveryRequest {
  recipient: string;
  carrier: string;
  destination: string;
  via: string[];
  contents: string;
  boxes: number;
  weightKg: number;
  eta: ISODateString;
  /** 출고한 지시. 적으면 집은 물건을 상자로 나눈 포장도 함께 만듭니다. */
  orderId?: string | undefined;
}

/** 배송 수정. 보낸 칸만 바뀝니다. 단계나 문제가 바뀌면 note가 지나온 기록에 남습니다. */
export interface DeliveryPatch extends Partial<Omit<CreateDeliveryRequest, 'orderId'>> {
  stage?: DeliveryStage;
  issue?: DeliveryIssue | null;
  hop?: number;
  note?: string;
}

/** 로그인 없이 보는 도시별 건수. 거래처와 송장 번호는 넣지 않습니다. */
export interface PublicDeliveries {
  cities: {
    city: string;
    name: string;
    lat: number;
    lon: number;
    domestic: boolean;
    groups: Partial<Record<DeliveryGroup, number>>;
  }[];
}
