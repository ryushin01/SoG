/** 포장과 운송편(상차) 문서와 요청·응답 타입 */
import type { ISODateString, Sku, Versioned } from './types';

export type BoxSize = 'small' | 'medium' | 'large';

export interface PackLine {
  skuId: string;
  qty: number;
}

/** 상자 하나. 무엇을 담을지 먼저 정해 두고, 다 담으면 닫습니다. */
export interface PackBox {
  /** 1부터. 송장에는 `SH-2701-0042/1`처럼 적습니다. */
  no: number;
  lines: PackLine[];
  size: BoxSize;
  /** 닫기 전에는 0 */
  weightKg: number;
  closedAt: ISODateString | null;
  closedBy: string | null;
}

/** 배송 한 건의 포장 */
export interface PackJob extends Versioned {
  id: string;
  /** 예: OB-2701-0052 */
  code: string;
  deliveryId: string;
  orderId: string | null;
  boxes: PackBox[];
  createdAt: ISODateString;
  createdBy: string;
}

export type PackSku = Pick<Sku, 'id' | 'code' | 'barcode' | 'name' | 'unit' | 'weight'>;

export interface PackBoxView extends Omit<PackBox, 'lines'> {
  lines: { sku: PackSku; qty: number }[];
}

export interface PackView extends Omit<PackJob, 'boxes'> {
  recipient: string;
  /** 송장 번호 */
  deliveryCode: string;
  destination: string;
  boxes: PackBoxView[];
}

export interface CloseBoxRequest {
  size: BoxSize;
  weightKg: number;
}

/** 운송편. 배송의 상자를 모두 실어야 출발합니다. */
export interface Trip extends Versioned {
  id: string;
  /** 예: TR-2701-0003 */
  code: string;
  /** 가는 곳. 화면에는 `인천행`으로 적습니다. */
  bound: string;
  vehicle: string;
  /** 상차문 번호 */
  dock: number;
  departAt: ISODateString;
  /** 실을 배송과 이미 실은 상자 번호 */
  loads: { deliveryId: string; loaded: number[] }[];
  departedAt: ISODateString | null;
  createdAt: ISODateString;
  createdBy: string;
}

export interface TripView extends Omit<Trip, 'loads'> {
  loads: {
    deliveryId: string;
    code: string;
    recipient: string;
    boxes: number;
    loaded: number[];
  }[];
}

export interface CreateTripRequest {
  bound: string;
  vehicle: string;
  dock: number;
  departAt: ISODateString;
  deliveryIds: string[];
}
