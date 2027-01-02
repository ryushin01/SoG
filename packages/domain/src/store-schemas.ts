/**
 * 저장 문서 스키마(zod/mini). 업무 서버의 저장 계층(IndexedDB·Postgres)이 읽은 문서를 이 스키마로 확인합니다.
 * 현장 앱 기기 사본은 copy-schemas.ts에 있습니다. 읽은 값은 외부 입력과 같게 다룹니다(모양이 다르면 쓰지 않음).
 * 첫 화면 묶음에 들어가지 않도록 하위 경로(`@sog/domain/stores`)로만 가져옵니다(앱에서는 `import()`로 받는 데모 서버만 씀).
 * 스키마는 처음 부를 때 만들어 다시 씁니다. 타입은 types.ts·api.ts의 인터페이스가 기준입니다(`Schema<인터페이스>`).
 */
import * as z from 'zod/mini';
import { DELIVERY_ISSUES, DELIVERY_STAGES } from './deliveries';
import type { Delivery } from './delivery-types';
import type { ExportFile } from './export-types';
import type { GoodsReturn } from './return-types';
import { RETURN_REASONS, RETURN_STAGES } from './returns';
import type { Schema } from './schemas';
import { BOX_SIZES } from './shipping';
import type { DepotStock, Transfer } from './transfer-types';
import { WAREHOUSES } from './transfers';
import type { PackJob, Trip } from './shipping-types';
import type {
  Activity,
  Allocation,
  CountLine,
  CountTask,
  HistoryEntry,
  Location,
  Movement,
  ShipmentOrder,
  Sku,
  StockLevel,
  User,
} from './types';

// 스키마는 처음 부를 때 한 번만 만들어 다시 씁니다(요청마다 새로 만들지 않게).
function once<T>(make: () => Schema<T>): () => Schema<T> {
  let schema: Schema<T> | undefined;
  return () => (schema ??= make());
}

const nullableString = () => z.nullable(z.string());
const versioned = () => ({ version: z.number(), updatedAt: z.string(), updatedBy: z.string() });
const zone = () => z.enum(['A', 'B', 'C', 'D', 'E', 'F']);
const category = () =>
  z.enum([
    'electronics',
    'packaging',
    'tools',
    'household',
    'food',
    'apparel',
    'chilled',
    'frozen',
    'beauty',
    'pet',
  ]);
const shape = () => z.enum(['box', 'bottle', 'can', 'pouch', 'tube', 'roll']);

// ---------- 업무 서버 저장 문서 ----------

export const userSchema = once<User>(() =>
  z.object({
    id: z.string(),
    name: z.string(),
    role: z.enum(['manager', 'operator']),
    team: z.string(),
  }),
);

export const locationSchema = once<Location>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    zone: zone(),
    aisle: z.number(),
    rack: z.number(),
    level: z.number(),
  }),
);

export const skuSchema = once<Sku>(() =>
  z.object({
    ...versioned(),
    id: z.string(),
    code: z.string(),
    barcode: z.string(),
    name: z.string(),
    category: category(),
    unit: z.string(),
    unitCost: z.number(),
    safetyStock: z.number(),
    weight: z.number(),
    dimensions: z.tuple([z.number(), z.number(), z.number()]),
    shape: shape(),
    hue: z.number(),
    description: z.string(),
  }),
);

export const stockLevelSchema = once<StockLevel>(() =>
  z.object({
    ...versioned(),
    id: z.string(),
    skuId: z.string(),
    locationId: z.string(),
    onHand: z.number(),
    reserved: z.number(),
  }),
);

export const movementSchema = once<Movement>(() =>
  z.object({
    id: z.string(),
    type: z.enum(['receipt', 'shipment', 'transfer', 'adjustment', 'count']),
    skuId: z.string(),
    fromLocationId: nullableString(),
    toLocationId: nullableString(),
    qty: z.number(),
    delta: z.number(),
    reason: z.string(),
    ref: nullableString(),
    at: z.string(),
    by: z.string(),
  }),
);

const countTaskShape = () => ({
  ...versioned(),
  id: z.string(),
  code: z.string(),
  title: z.string(),
  zone: zone(),
  assigneeId: z.string(),
  status: z.enum(['open', 'in_progress', 'submitted', 'approved', 'cancelled']),
  blind: z.boolean(),
  dueAt: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  submittedAt: nullableString(),
  approvedAt: nullableString(),
});

export const countTaskSchema = once<CountTask>(() => z.object(countTaskShape()));

const countLineShape = () => ({
  ...versioned(),
  id: z.string(),
  taskId: z.string(),
  skuId: z.string(),
  locationId: z.string(),
  stockId: z.string(),
  expectedQty: z.number(),
  snapshotVersion: z.number(),
  snapshotAt: z.string(),
  countedQty: z.nullable(z.number()),
  countedAt: nullableString(),
  countedBy: nullableString(),
  status: z.enum(['pending', 'counted', 'recount']),
  note: z.string(),
});

export const countLineSchema = once<CountLine>(() => z.object(countLineShape()));

const allocationShape = () => ({
  id: z.string(),
  stockId: z.string(),
  locationId: z.string(),
  qty: z.number(),
  pickedQty: z.nullable(z.number()),
  pickedBy: nullableString(),
  pickedAt: nullableString(),
  note: z.string(),
});

const allocationSchema = once<Allocation>(() => z.object(allocationShape()));

const orderShape = () => ({
  ...versioned(),
  id: z.string(),
  code: z.string(),
  customer: z.string(),
  status: z.enum(['reserved', 'picking', 'picked', 'shipped', 'cancelled']),
  assigneeId: z.string(),
  dueAt: z.string(),
  createdAt: z.string(),
  createdBy: z.string(),
  shippedAt: nullableString(),
  deliveryId: z.optional(z.nullable(z.string())),
});

export const shipmentOrderSchema = once<ShipmentOrder>(() =>
  z.object({
    ...orderShape(),
    lines: z.array(
      z.object({
        id: z.string(),
        skuId: z.string(),
        qty: z.number(),
        allocations: z.array(allocationSchema()),
      }),
    ),
  }),
);

export const returnSchema = once<GoodsReturn>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    sender: z.string(),
    skuId: z.string(),
    qty: z.number(),
    reason: z.enum(RETURN_REASONS),
    stage: z.enum(RETURN_STAGES),
    place: z.string(),
    expectedAt: z.string(),
    arrivedAt: z.nullable(z.string()),
    restocked: z.number(),
    quarantined: z.number(),
    discarded: z.number(),
    locationId: z.nullable(z.string()),
    note: z.string(),
    inspectedAt: z.nullable(z.string()),
    inspectedBy: z.nullable(z.string()),
    createdAt: z.string(),
    createdBy: z.string(),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const packSchema = once<PackJob>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    deliveryId: z.string(),
    orderId: z.nullable(z.string()),
    boxes: z.array(
      z.object({
        no: z.number(),
        lines: z.array(z.object({ skuId: z.string(), qty: z.number() })),
        size: z.enum(BOX_SIZES),
        weightKg: z.number(),
        closedAt: z.nullable(z.string()),
        closedBy: z.nullable(z.string()),
      }),
    ),
    createdAt: z.string(),
    createdBy: z.string(),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const exportSchema = once<ExportFile>(() =>
  z.object({
    id: z.string(),
    deliveryId: z.string(),
    goods: z.array(
      z.object({
        name: z.string(),
        hs: z.string(),
        origin: z.string(),
        qty: z.number(),
        unitPrice: z.number(),
      }),
    ),
    docs: z.object({
      invoice: z.nullable(z.string()),
      packing: z.nullable(z.string()),
      origin: z.nullable(z.string()),
    }),
    declarationNo: z.nullable(z.string()),
    declaredAt: z.nullable(z.string()),
    acceptedAt: z.nullable(z.string()),
    log: z.array(z.object({ text: z.string(), at: z.string(), by: z.string() })),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const transferSchema = once<Transfer>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    from: z.enum(WAREHOUSES),
    to: z.enum(WAREHOUSES),
    lines: z.array(
      z.object({ skuId: z.string(), qty: z.number(), received: z.nullable(z.number()) }),
    ),
    eta: z.string(),
    receivedAt: z.nullable(z.string()),
    receivedBy: z.nullable(z.string()),
    note: z.string(),
    createdAt: z.string(),
    createdBy: z.string(),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const depotStockSchema = once<DepotStock>(() =>
  z.object({
    id: z.string(),
    depot: z.enum(['rotterdam', 'losangeles', 'singapore']),
    skuId: z.string(),
    onHand: z.number(),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const tripSchema = once<Trip>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    bound: z.string(),
    vehicle: z.string(),
    dock: z.number(),
    departAt: z.string(),
    loads: z.array(z.object({ deliveryId: z.string(), loaded: z.array(z.number()) })),
    departedAt: z.nullable(z.string()),
    createdAt: z.string(),
    createdBy: z.string(),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

const deliveryStage = () => z.enum(DELIVERY_STAGES);
const deliveryIssue = () => z.nullable(z.enum(DELIVERY_ISSUES));

export const deliverySchema = once<Delivery>(() =>
  z.object({
    id: z.string(),
    code: z.string(),
    recipient: z.string(),
    carrier: z.string(),
    destination: z.string(),
    via: z.array(z.string()),
    stage: deliveryStage(),
    issue: deliveryIssue(),
    hop: z.number(),
    contents: z.string(),
    boxes: z.number(),
    weightKg: z.number(),
    eta: z.string(),
    firstEta: z.string(),
    createdAt: z.string(),
    createdBy: z.string(),
    events: z.array(
      z.object({
        stage: deliveryStage(),
        issue: deliveryIssue(),
        place: z.string(),
        note: z.string(),
        at: z.string(),
        by: z.string(),
      }),
    ),
    version: z.number(),
    updatedAt: z.string(),
    updatedBy: z.string(),
  }),
);

export const historyEntrySchema = once<HistoryEntry>(() =>
  z.object({
    id: z.string(),
    kind: z.enum(['sku', 'stock', 'countLine']),
    docId: z.string(),
    skuId: z.string(),
    version: z.number(),
    at: z.string(),
    by: z.string(),
    reason: z.string(),
    locationCode: nullableString(),
    changes: z.array(
      z.object({
        field: z.string(),
        label: z.string(),
        before: z.nullable(z.union([z.string(), z.number()])),
        after: z.nullable(z.union([z.string(), z.number()])),
      }),
    ),
    blocked: z.boolean(),
  }),
);

export const activitySchema = once<Activity>(() =>
  z.object({
    id: z.string(),
    kind: z.enum([
      'movement',
      'sku.updated',
      'count.created',
      'count.started',
      'count.line',
      'count.recount',
      'count.submitted',
      'count.approved',
      'count.cancelled',
      'order.created',
      'order.picked',
      'order.shipped',
      'order.cancelled',
      'delivery.created',
      'delivery.updated',
      'delivery.deleted',
      'delivery.packed',
      'delivery.trip',
      'delivery.departed',
      'delivery.export',
      'transfer.sent',
      'transfer.received',
      'return.created',
      'return.arrived',
      'return.inspected',
      'return.deleted',
      'stock.low',
      'stock.out',
      'conflict',
    ]),
    message: z.string(),
    at: z.string(),
    by: z.string(),
    target: nullableString(),
  }),
);

/** 어느 저장소든 문서 ID만 확인하고 나머지 칸은 그대로 둡니다(변경 이력의 이전 값 비교용). */
export const anyDocSchema = once<{ id: string } & Record<string, unknown>>(() =>
  z.looseObject({ id: z.string() }),
);

// ---------- 업무 서버 내부 문서 ----------

/** 멱등 기록(같은 Idempotency-Key로 다시 온 쓰기에 처음 응답을 돌려줌). 업무 서버의 IdempotencyRecord와 같은 모양 */
export interface StoredIdempotency {
  id: string;
  status: number;
  body: unknown;
  etag?: number;
  at: string;
}

export const idempotencySchema = once<StoredIdempotency>(() =>
  z.object({
    id: z.string(),
    status: z.number(),
    body: z.unknown(),
    etag: z.optional(z.number()),
    at: z.string(),
  }),
);

/** 시드 표시 문서(meta). 시드 버전과 넣은 시각을 남깁니다. */
export const seedMetaSchema = once<{ id: string; version?: number }>(() =>
  z.looseObject({ id: z.string(), version: z.optional(z.number()) }),
);
