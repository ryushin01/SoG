/**
 * 버전 충돌(412) 응답의 최신 자원 스키마(zod/mini). 품목 수정·재고 조정 폼(지연 조각)만 쓰므로
 * 첫 화면 묶음에 들어가는 schemas.ts와 파일을 나눠, 앱 첫 화면 크기에 들어가지 않게 합니다.
 */
import * as z from 'zod/mini';
import type { Schema } from './schemas';
import type { Sku, StockLevel } from './types';

function versioned() {
  return { version: z.number(), updatedAt: z.string(), updatedBy: z.string() };
}

function sku(): Schema<Sku> {
  return z.object({
    ...versioned(),
    id: z.string(),
    code: z.string(),
    barcode: z.string(),
    name: z.string(),
    category: z.enum([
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
    ]),
    unit: z.string(),
    unitCost: z.number(),
    safetyStock: z.number(),
    weight: z.number(),
    dimensions: z.tuple([z.number(), z.number(), z.number()]),
    shape: z.enum(['box', 'bottle', 'can', 'pouch', 'tube', 'roll']),
    hue: z.number(),
    description: z.string(),
  });
}

function stockLevel(): Schema<StockLevel> {
  return z.object({
    ...versioned(),
    id: z.string(),
    skuId: z.string(),
    locationId: z.string(),
    onHand: z.number(),
    reserved: z.number(),
  });
}

let skuConflict: Schema<{ sku: Sku; stocks: StockLevel[] }> | undefined;
/**
 * 품목 수정·재고 조정이 버전 충돌(412)일 때 서버가 돌려주는 최신 품목 상세(`ApiError.current`) 중 폼이 쓰는 부분.
 * 오류 본문은 외부 입력이라 모양을 확인한 뒤 씁니다(다른 칸은 버림).
 */
export function skuConflictSchema(): Schema<{ sku: Sku; stocks: StockLevel[] }> {
  return (skuConflict ??= z.object({ sku: sku(), stocks: z.array(stockLevel()) }));
}
