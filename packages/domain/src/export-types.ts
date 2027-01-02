/** 수출 서류와 통관의 문서, 요청·응답 타입 */
import type { PackBoxView } from './shipping-types';
import type { ISODateString, Versioned } from './types';

/** 상업 송장, 포장 명세서, 원산지 증명 */
export type ExportDocKind = 'invoice' | 'packing' | 'origin';

export interface ExportGoods {
  name: string;
  /** 품목 분류 번호(HS, 여섯 자리). 예: 8544.42 */
  hs: string;
  origin: string;
  qty: number;
  unitPrice: number;
}

/** 배송 한 건의 수출 서류. 처음 고치거나 만들 때 저장하고, 그 전에는 포장이나 배송 내용으로 채워 보여 줍니다. */
export interface ExportFile extends Versioned {
  id: string;
  deliveryId: string;
  goods: ExportGoods[];
  /** 서류마다 만든 때. 없으면 아직 만들지 않음 */
  docs: Record<ExportDocKind, ISODateString | null>;
  /** 예: EX-27-000412 */
  declarationNo: string | null;
  declaredAt: ISODateString | null;
  /** 세관이 신고를 받아들이는 때. 가상의 세관이라 신고할 때 정해 둡니다. */
  acceptedAt: ISODateString | null;
  log: { text: string; at: ISODateString; by: string }[];
}

export type CustomsState =
  'preparing' | 'declared' | 'exported' | 'customs' | 'held' | 'cleared' | 'closed';

export interface ExportRow {
  deliveryId: string;
  code: string;
  recipient: string;
  city: string;
  state: CustomsState;
  ready: number;
  /** 처음으로 없는 서류. 모두 있으면 null */
  missing: ExportDocKind | null;
  declarationNo: string | null;
}

export interface ExportList {
  items: ExportRow[];
  summary: {
    preparing: number;
    /** 서류를 준비하는 것 가운데 오늘 출발하는 운송편에 실린 것 */
    leavingToday: number;
    declared: number;
    /** 신고부터 수리까지 걸린 평균(ms). 없으면 null */
    acceptMs: number | null;
    customs: number;
    oldestMs: number;
    held: number;
    /** 보류된 곳 하나 */
    heldName: string | null;
  };
}

export interface ExportView extends ExportFile {
  code: string;
  recipient: string;
  city: string;
  state: CustomsState;
  boxCount: number;
  weightKg: number;
  /** 포장이 있으면 상자마다 담은 것 */
  boxes: PackBoxView[];
  /** 포장이 있는데 아직 다 담지 않았으면 서류를 만들 수 없습니다. */
  packing: boolean;
}

export interface ExportGoodsRequest {
  goods: ExportGoods[];
}
