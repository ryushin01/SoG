/**
 * 보낼함 기록 스키마(zod/mini). 기기에 남은 기록을 읽을 때 확인합니다.
 * 첫 화면 묶음을 늘리지 않도록 보낼함이 처음 읽을 때 `import()`로 받습니다.
 */
import type { Schema } from '@sog/domain';
import * as z from 'zod/mini';
import type { OutboxItem } from './outbox';

export function outboxItemSchema(): Schema<OutboxItem> {
  return z.object({
    id: z.string(),
    taskId: z.string(),
    lineId: z.string(),
    skuName: z.string(),
    locationCode: z.string(),
    baseVersion: z.number(),
    countedQty: z.number(),
    note: z.string(),
    createdAt: z.string(),
    state: z.enum(['pending', 'sending', 'conflict', 'failed']),
    message: z.nullable(z.string()),
    attempts: z.number(),
    request: z.optional(
      z.object({
        method: z.enum(['POST', 'PUT']),
        url: z.string(),
        body: z.record(z.string(), z.union([z.string(), z.number()])),
      }),
    ),
  });
}
