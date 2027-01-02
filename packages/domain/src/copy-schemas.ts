/**
 * 현장 앱 기기 사본 스키마(zod/mini). 받은 작업·출고 지시 화면 데이터를 기기(IndexedDB)에 남겼다가 오프라인에서
 * 다시 쓸 때 확인합니다. 업무 서버용 저장 문서 스키마(`store-schemas.ts`)와 파일을 나눠, 현장 앱이 쓰지 않는
 * zod 기능(tuple·union 등)이 앱 묶음에 들어가지 않게 합니다. 앱은 `import('@sog/domain/copies')`로만 받습니다.
 */
import * as z from 'zod/mini';
import type {
  AllocationView,
  CountLineView,
  CountTaskDetail,
  CountTaskSummary,
  OrderDetail,
  OrderLineView,
  OrderSummary,
} from './api';
import type { Schema } from './schemas';
import { BOX_SIZES } from './shipping';
import type { PackView, TripView } from './shipping-types';

// 스키마는 처음 부를 때 한 번만 만들어 다시 씁니다.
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
const user = () =>
  z.object({
    id: z.string(),
    name: z.string(),
    role: z.enum(['manager', 'operator']),
    team: z.string(),
  });
const location = () =>
  z.object({
    id: z.string(),
    code: z.string(),
    zone: zone(),
    aisle: z.number(),
    rack: z.number(),
    level: z.number(),
  });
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

const skuBrief = () => ({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  barcode: z.string(),
  unit: z.string(),
  shape: shape(),
  hue: z.number(),
  category: category(),
});

const countLineViewSchema = once<CountLineView>(() =>
  z.object({
    ...countLineShape(),
    sku: z.object({ ...skuBrief(), unitCost: z.number() }),
    location: location(),
    movedSinceSnapshot: z.number(),
    movedSinceCount: z.number(),
  }),
);

const countTaskSummarySchema = once<CountTaskSummary>(() =>
  z.object({
    ...countTaskShape(),
    assignee: user(),
    lineCount: z.number(),
    countedCount: z.number(),
    recountCount: z.number(),
    varianceCount: z.number(),
  }),
);

export const countTaskListSchema = once<CountTaskSummary[]>(() =>
  z.array(countTaskSummarySchema()),
);

export const countTaskDetailSchema = once<CountTaskDetail>(() =>
  z.object({ task: countTaskSummarySchema(), lines: z.array(countLineViewSchema()) }),
);

const orderSummarySchema = once<OrderSummary>(() =>
  z.object({
    ...orderShape(),
    assignee: user(),
    lineCount: z.number(),
    units: z.number(),
    pickedUnits: z.number(),
    pickedAllocations: z.number(),
    allocationCount: z.number(),
  }),
);

export const orderListSchema = once<OrderSummary[]>(() => z.array(orderSummarySchema()));

const allocationViewSchema = once<AllocationView>(() =>
  z.object({ ...allocationShape(), location: location() }),
);

const orderLineViewSchema = once<OrderLineView>(() =>
  z.object({
    id: z.string(),
    qty: z.number(),
    sku: z.object(skuBrief()),
    allocations: z.array(allocationViewSchema()),
  }),
);

export const orderDetailSchema = once<OrderDetail>(() =>
  z.object({
    order: orderSummarySchema(),
    lines: z.array(orderLineViewSchema()),
    route: z.array(
      z.object({
        ...allocationShape(),
        location: location(),
        lineId: z.string(),
        sku: z.object(skuBrief()),
      }),
    ),
  }),
);

export const packListSchema = once<PackView[]>(() =>
  z.array(
    z.object({
      ...versioned(),
      id: z.string(),
      code: z.string(),
      deliveryId: z.string(),
      orderId: nullableString(),
      recipient: z.string(),
      deliveryCode: z.string(),
      destination: z.string(),
      boxes: z.array(
        z.object({
          no: z.number(),
          lines: z.array(
            z.object({
              sku: z.object({
                id: z.string(),
                code: z.string(),
                barcode: z.string(),
                name: z.string(),
                unit: z.string(),
                weight: z.number(),
              }),
              qty: z.number(),
            }),
          ),
          size: z.enum(BOX_SIZES),
          weightKg: z.number(),
          closedAt: nullableString(),
          closedBy: nullableString(),
        }),
      ),
      createdAt: z.string(),
      createdBy: z.string(),
    }),
  ),
);

export const tripListSchema = once<TripView[]>(() =>
  z.array(
    z.object({
      ...versioned(),
      id: z.string(),
      code: z.string(),
      bound: z.string(),
      vehicle: z.string(),
      dock: z.number(),
      departAt: z.string(),
      loads: z.array(
        z.object({
          deliveryId: z.string(),
          code: z.string(),
          recipient: z.string(),
          boxes: z.number(),
          loaded: z.array(z.number()),
        }),
      ),
      departedAt: nullableString(),
      createdAt: z.string(),
      createdBy: z.string(),
    }),
  ),
);

/** 닫기 전 상자에 지금까지 담은 수량(품목마다) */
export const packedSchema = once<Record<string, number>>(() => z.record(z.string(), z.number()));

/** 현장 앱 기기 사본 한 건(받은 데이터와 받은 시각). 데이터는 키마다 위 스키마로 따로 확인합니다. */
export const cacheEntrySchema = once<{ data: unknown; savedAt: string }>(() =>
  z.object({ data: z.unknown(), savedAt: z.string() }),
);
