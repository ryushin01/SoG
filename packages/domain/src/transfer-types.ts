/** 창고 사이 이동과 해외 거점 재고의 문서, 요청·응답 타입 */
import type { ISODateString, Versioned } from './types';

/** 평택 1센터와 해외 거점 */
export type WarehouseId = 'pyeongtaek' | 'rotterdam' | 'losangeles' | 'singapore';
export type DepotId = Exclude<WarehouseId, 'pyeongtaek'>;

/** 해외 거점의 재고. 평택처럼 로케이션을 나누지 않고 품목마다 수량만 둡니다. */
export interface DepotStock extends Versioned {
  /** 거점과 품목. 예: rotterdam:sku-10201 */
  id: string;
  depot: DepotId;
  skuId: string;
  onHand: number;
}

export interface TransferLine {
  skuId: string;
  qty: number;
  /** 받은 수량. 받기 전에는 null */
  received: number | null;
}

/** 만들면 바로 보낸 것으로 보고 나가는 창고의 재고에서 뺍니다. */
export interface Transfer extends Versioned {
  id: string;
  /** 예: TF-2701-0008 */
  code: string;
  from: WarehouseId;
  to: WarehouseId;
  lines: TransferLine[];
  eta: ISODateString;
  receivedAt: ISODateString | null;
  receivedBy: string | null;
  note: string;
  createdAt: ISODateString;
  createdBy: string;
}

/** 옮기는 중 → 도착해 확인을 기다림 → 받음(수량이 다르면 차이 있음) */
export type TransferState = 'moving' | 'arrived' | 'received' | 'short';

export interface TransferRow extends Omit<Transfer, 'lines'> {
  state: TransferState;
  qty: number;
  received: number | null;
  lines: (TransferLine & { name: string; unit: string })[];
}

export interface TransferList {
  items: TransferRow[];
  summary: {
    moving: number;
    dueToday: number;
    movingQty: number;
    /** 옮기는 것 가운데 평택에서 나간 수량 */
    fromHome: number;
    arrived: number;
    arrivedAt: string | null;
    /** 최근 30일에 받은 것 가운데 수량이 다른 이동 */
    short: number;
  };
}

/** 나가는 창고에 있는 품목과 보낼 수 있는 수량 */
export interface WarehouseItem {
  skuId: string;
  name: string;
  code: string;
  unit: string;
  free: number;
}

export interface CreateTransferRequest {
  from: WarehouseId;
  to: WarehouseId;
  eta: ISODateString;
  lines: { skuId: string; qty: number }[];
}

export interface ReceiveTransferRequest {
  lines: { skuId: string; received: number }[];
  /** 평택으로 받을 때 넣을 로케이션 */
  locationId?: string | null;
  note?: string;
}
