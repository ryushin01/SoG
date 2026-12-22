/**
 * 버전 충돌(412) 응답의 최신 자원 스키마(zod/mini). 품목 수정·재고 조정 폼(지연 조각)만 쓰므로
 * 첫 화면 묶음에 들어가는 schemas.ts와 파일을 나눠, 앱 첫 화면 크기에 들어가지 않게 합니다.
 */
import * as z from 'zod/mini';
import type { Schema } from './schemas';
import { skuSchema, stockLevelSchema } from './store-schemas';
import type { Sku, StockLevel } from './types';

let skuConflict: Schema<{ sku: Sku; stocks: StockLevel[] }> | undefined;
/**
 * 품목 수정·재고 조정이 버전 충돌(412)일 때 서버가 돌려주는 최신 품목 상세(`ApiError.current`) 중 폼이 쓰는 부분.
 * 오류 본문은 외부 입력이라 모양을 확인한 뒤 씁니다(다른 칸은 버림).
 */
export function skuConflictSchema(): Schema<{ sku: Sku; stocks: StockLevel[] }> {
  return (skuConflict ??= z.object({ sku: skuSchema(), stocks: z.array(stockLevelSchema()) }));
}
