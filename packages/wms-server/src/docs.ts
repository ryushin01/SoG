/**
 * 저장소 이름 → 문서 타입과 스키마. 저장 계층(IndexedDB·Postgres)은 읽은 문서를 이 스키마로 확인해
 * 저장소에 맞는 타입으로 돌려줍니다(호출하는 쪽이 타입을 따로 단언하지 않음).
 */
import type {
  Activity,
  CountLine,
  CountTask,
  Delivery,
  DepotStock,
  ExportFile,
  GoodsReturn,
  HistoryEntry,
  Location,
  Movement,
  PackJob,
  ShipmentOrder,
  Sku,
  StockLevel,
  Transfer,
  Trip,
  User,
} from '@sog/domain';
import type { Schema } from '@sog/domain';
import {
  activitySchema,
  countLineSchema,
  countTaskSchema,
  deliverySchema,
  depotStockSchema,
  exportSchema,
  returnSchema,
  historyEntrySchema,
  idempotencySchema,
  locationSchema,
  movementSchema,
  packSchema,
  seedMetaSchema,
  shipmentOrderSchema,
  skuSchema,
  stockLevelSchema,
  type StoredIdempotency,
  transferSchema,
  tripSchema,
  userSchema,
} from '@sog/domain/stores';
import type { StoreName } from './idb';

export interface StoreDocs {
  meta: { id: string; version?: number };
  users: User;
  locations: Location;
  skus: Sku;
  stocks: StockLevel;
  movements: Movement;
  counts: CountTask;
  countLines: CountLine;
  orders: ShipmentOrder;
  deliveries: Delivery;
  returns: GoodsReturn;
  packs: PackJob;
  transfers: Transfer;
  depotStocks: DepotStock;
  exports: ExportFile;
  trips: Trip;
  history: HistoryEntry;
  activity: Activity;
  idempotency: StoredIdempotency;
}

export const STORE_SCHEMAS: { [K in StoreName]: () => Schema<StoreDocs[K]> } = {
  meta: seedMetaSchema,
  users: userSchema,
  locations: locationSchema,
  skus: skuSchema,
  stocks: stockLevelSchema,
  movements: movementSchema,
  counts: countTaskSchema,
  countLines: countLineSchema,
  orders: shipmentOrderSchema,
  deliveries: deliverySchema,
  returns: returnSchema,
  packs: packSchema,
  transfers: transferSchema,
  depotStocks: depotStockSchema,
  exports: exportSchema,
  trips: tripSchema,
  history: historyEntrySchema,
  activity: activitySchema,
  idempotency: idempotencySchema,
};

/** 저장소에서 읽은 문서 하나를 확인합니다. 모양이 다르면(손상·옛 형식) 오류로 멈춥니다. */
export function parseDoc<K extends StoreName>(store: K, value: unknown): StoreDocs[K] {
  const schema: () => Schema<StoreDocs[K]> = STORE_SCHEMAS[store];
  const result = schema().safeParse(value);
  if (!result.success) {
    throw new Error(
      `저장소 ${store}의 문서 모양이 맞지 않습니다: ${result.error.issues[0]?.message ?? ''}`,
    );
  }
  return result.data;
}
