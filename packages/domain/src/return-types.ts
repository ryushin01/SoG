/** 반품 문서와 요청·응답 타입 */
import type { ISODateString, Versioned } from './types';

/** 돌아오는 중 → 창고에 들어와 검수를 기다림 → 검수를 마침 */
export type ReturnStage = 'coming' | 'waiting' | 'done';

export type ReturnReason =
  'refused' | 'order_cancelled' | 'changed_mind' | 'crushed' | 'wrong_item' | 'defective';

export interface GoodsReturn extends Versioned {
  id: string;
  /** 예: RT-2701-0031 */
  code: string;
  /** 물건을 돌려보낸 곳 */
  sender: string;
  skuId: string;
  qty: number;
  reason: ReturnReason;
  stage: ReturnStage;
  /** 돌아오는 중일 때 마지막으로 들은 위치 */
  place: string;
  expectedAt: ISODateString;
  arrivedAt: ISODateString | null;
  /** 검수 결과. 셋을 더하면 qty와 같습니다(검수 전에는 모두 0). */
  restocked: number;
  quarantined: number;
  discarded: number;
  /** 재입고한 로케이션 */
  locationId: string | null;
  note: string;
  inspectedAt: ISODateString | null;
  inspectedBy: string | null;
  createdAt: ISODateString;
  createdBy: string;
}

/** 목록 한 줄. 화면이 품목과 로케이션을 따로 묻지 않게 이름을 붙여 줍니다. */
export interface ReturnRow extends GoodsReturn {
  skuName: string;
  unit: string;
  locationCode: string | null;
}

export interface ReturnSummary {
  coming: number;
  /** 오늘 들어올 예정 */
  dueToday: number;
  waiting: number;
  /** 가장 오래 검수를 기다린 시간(ms). 없으면 0 */
  oldestMs: number;
  /** 최근 30일에 검수한 수량 가운데 재입고한 비율(0~1). 없으면 null */
  restockRate: number | null;
  topReason: { reason: ReturnReason; share: number } | null;
}

export interface ReturnList {
  items: ReturnRow[];
  summary: ReturnSummary;
}

/** 반품 등록 */
export interface CreateReturnRequest {
  sender: string;
  skuId: string;
  qty: number;
  reason: ReturnReason;
  place: string;
  expectedAt: ISODateString;
}

/** 검수 결과. 재입고가 있으면 넣을 로케이션이 필요합니다. */
export interface InspectReturnRequest {
  restocked: number;
  quarantined: number;
  discarded: number;
  locationId?: string | null;
  note?: string;
}
