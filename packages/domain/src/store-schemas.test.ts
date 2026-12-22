import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import type { Schema } from './schemas';
import {
  activitySchema,
  anyDocSchema,
  countLineSchema,
  countTaskSchema,
  historyEntrySchema,
  idempotencySchema,
  locationSchema,
  movementSchema,
  seedMetaSchema,
  shipmentOrderSchema,
  skuSchema,
  stockLevelSchema,
  userSchema,
} from './store-schemas';
import {
  cacheEntrySchema,
  countTaskDetailSchema,
  countTaskListSchema,
  orderDetailSchema,
  orderListSchema,
} from './copy-schemas';

// 실제 데모 시드(업무 서버가 처음 넣는 문서)를 저장 문서 스키마로 모두 읽어 봅니다.
const seedFile = resolve(import.meta.dirname, '../../wms-server/seed/demo-seed.json');
const seed = z
  .object({ stores: z.record(z.string(), z.array(z.unknown())) })
  .parse(JSON.parse(readFileSync(seedFile, 'utf8'))).stores;

const SCHEMAS: Record<string, () => Schema<unknown>> = {
  users: userSchema,
  locations: locationSchema,
  skus: skuSchema,
  stocks: stockLevelSchema,
  movements: movementSchema,
  counts: countTaskSchema,
  countLines: countLineSchema,
  orders: shipmentOrderSchema,
  history: historyEntrySchema,
  activity: activitySchema,
};

/** 스키마로 확인한 값(맞지 않으면 테스트 실패) */
function parsed<T>(schema: Schema<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new Error(result.error.issues[0]?.message);
  return result.data;
}

describe('저장 문서 스키마', () => {
  it('데모 시드의 모든 저장소 문서를 읽는다', () => {
    for (const [store, schema] of Object.entries(SCHEMAS)) {
      const docs = seed[store] ?? [];
      expect(docs.length, store).toBeGreaterThan(0);
      for (const doc of docs) expect(schema().safeParse(doc).success, store).toBe(true);
    }
  });

  it('모양이 다른 문서(칸 누락·타입 다름·모르는 값)는 거절한다', () => {
    const sku = seed['skus']?.[0];
    expect(skuSchema().safeParse({ ...Object(sku), safetyStock: '40' }).success).toBe(false);
    expect(locationSchema().safeParse({ id: 'loc-1' }).success).toBe(false);
    expect(
      activitySchema().safeParse({ ...Object(seed['activity']?.[0]), kind: 'x' }).success,
    ).toBe(false);
  });

  it('업무 서버 내부 문서(멱등 기록·시드 표시·변경 비교용 문서)를 읽는다', () => {
    expect(
      parsed(idempotencySchema(), { id: 'k', status: 201, body: { ok: 1 }, at: 'now' }),
    ).toEqual({
      id: 'k',
      status: 201,
      body: { ok: 1 },
      at: 'now',
    });
    expect(parsed(seedMetaSchema(), { id: 'seed', version: 6, at: 'x' })).toMatchObject({
      version: 6,
    });
    // 변경 비교용 문서는 ID 말고 다른 칸도 그대로 남깁니다.
    expect(parsed(anyDocSchema(), { id: 'a', onHand: 3 })).toEqual({ id: 'a', onHand: 3 });
    expect(anyDocSchema().safeParse({ onHand: 3 }).success).toBe(false);
  });

  it('현장 앱 기기 사본(작업 목록·상세, 출고 목록·상세)을 읽고, 옛 형식은 거절한다', () => {
    const user = parsed(userSchema(), seed['users']?.[0]);
    const location = parsed(locationSchema(), seed['locations']?.[0]);
    const sku = parsed(skuSchema(), seed['skus']?.[0]);
    const task = parsed(countTaskSchema(), seed['counts']?.[0]);
    const line = parsed(countLineSchema(), seed['countLines']?.[0]);
    const order = parsed(shipmentOrderSchema(), seed['orders']?.[0]);
    const summary = {
      ...task,
      assignee: user,
      lineCount: 1,
      countedCount: 0,
      recountCount: 0,
      varianceCount: 0,
    };
    const brief = {
      id: sku.id,
      code: sku.code,
      name: sku.name,
      barcode: sku.barcode,
      unit: sku.unit,
      shape: sku.shape,
      hue: sku.hue,
      category: sku.category,
    };
    expect(parsed(countTaskListSchema(), [summary])).toHaveLength(1);
    const detail = {
      task: summary,
      lines: [
        {
          ...line,
          sku: { ...brief, unitCost: sku.unitCost },
          location,
          movedSinceSnapshot: 0,
          movedSinceCount: 0,
        },
      ],
    };
    expect(parsed(countTaskDetailSchema(), detail).lines).toHaveLength(1);
    expect(countTaskDetailSchema().safeParse({ task: summary }).success).toBe(false);

    const { lines, ...orderFields } = order;
    const orderSummary = {
      ...orderFields,
      assignee: user,
      lineCount: lines.length,
      units: 1,
      pickedUnits: 0,
      pickedAllocations: 0,
      allocationCount: 1,
    };
    expect(parsed(orderListSchema(), [orderSummary])).toHaveLength(1);
    const allocation = { ...lines[0]!.allocations[0]!, location };
    const orderDetail = {
      order: orderSummary,
      lines: [{ id: 'l', qty: 1, sku: brief, allocations: [allocation] }],
      route: [{ ...allocation, lineId: 'l', sku: brief }],
    };
    expect(parsed(orderDetailSchema(), orderDetail).route).toHaveLength(1);

    expect(parsed(cacheEntrySchema(), { data: [summary], savedAt: 'now' }).savedAt).toBe('now');
    expect(cacheEntrySchema().safeParse({ data: [] }).success).toBe(false);
  });
});
