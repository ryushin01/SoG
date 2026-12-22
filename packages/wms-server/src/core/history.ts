/** 변경 이력: 남길 필드, 이전·이후 비교, 버전 충돌로 막힌 시도 */
import type { HistoryChange, HistoryEntry, HistoryKind, User } from '@sog/domain';
import { row } from './http';

/** 변경 이력에 남길 필드와 화면 이름 */
export const TRACKED: Record<HistoryKind, Record<string, string>> = {
  sku: { name: '품목명', safetyStock: '안전 재고', unitCost: '단가', description: '설명' },
  stock: { onHand: '보유', reserved: '출고 지시' },
  countLine: { countedQty: '센 수량', note: '메모', status: '상태' },
};

/** 변경 이력을 남기는 저장소와 이력 종류 */
export const STORE_KIND: Partial<Record<string, HistoryKind>> = {
  skus: 'sku',
  stocks: 'stock',
  countLines: 'countLine',
};

/** 이력에 남길 값. 추적하는 칸은 글자나 숫자이고, 그 밖(없음 등)은 null로 남깁니다. */
function cell(value: unknown): string | number | null {
  return typeof value === 'string' || typeof value === 'number' ? value : null;
}

/** 키로 값을 꺼낼 수 있는 객체인지(요청 본문·충돌 응답처럼 unknown으로 오는 값을 좁힘) */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** 충돌 응답(품목 상세)의 재고 목록에서 고친 재고 하나를 찾아 이력에 필요한 칸만 꺼냅니다. */
function stockIn(
  current: Record<string, unknown>,
  id: string,
): { id: string; skuId: string; onHand: number; locationCode: string } | null {
  const stocks = current['stocks'];
  if (!Array.isArray(stocks)) return null;
  for (const stock of stocks) {
    if (!isRecord(stock) || stock['id'] !== id) continue;
    const location = stock['location'];
    const { skuId, onHand } = stock;
    if (typeof skuId !== 'string' || typeof onHand !== 'number') return null;
    if (!isRecord(location) || typeof location['code'] !== 'string') return null;
    return { id, skuId, onHand, locationCode: location['code'] };
  }
  return null;
}

export function diff(
  kind: HistoryKind,
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
): HistoryChange[] {
  return Object.entries(TRACKED[kind])
    .filter(([field]) => (before?.[field] ?? null) !== (after[field] ?? null))
    .map(([field, label]) => ({
      field,
      label,
      before: cell(before?.[field]),
      after: cell(after[field]),
    }));
}

/** 412로 막힌 시도를 이력으로 남깁니다. 품목 정보 수정과 재고 조정만 시도한 값을 알 수 있습니다. */
export function blockedHistory(
  newId: (prefix: string) => string,
  path: string,
  body: unknown,
  current: unknown,
  sentVersion: string | null,
  user: User,
  at: string,
): { id: string } | null {
  const version = Number((sentVersion ?? '').replaceAll('"', ''));
  const attempt: Record<string, unknown> = isRecord(body) ? body : {};
  const skuMatch = /^\/api\/skus\/([^/]+)$/.exec(path);
  const latest = isRecord(current) ? current['sku'] : undefined;
  if (skuMatch && isRecord(latest)) {
    const changes = diff('sku', latest, { ...latest, ...attempt });
    if (changes.length === 0) return null;
    return row<HistoryEntry>({
      id: newId('hi'),
      kind: 'sku',
      docId: skuMatch[1]!,
      skuId: skuMatch[1]!,
      version,
      at,
      by: user.id,
      reason: `${user.name}님의 수정이 버전 충돌로 막혔습니다.`,
      locationCode: null,
      changes,
      blocked: true,
    });
  }
  const stockMatch = /^\/api\/stocks\/([^/]+)\/adjust$/.exec(path);
  if (stockMatch?.[1] && isRecord(current)) {
    const stock = stockIn(current, stockMatch[1]);
    const onHand = attempt['onHand'];
    if (!stock || typeof onHand !== 'number') return null;
    return row<HistoryEntry>({
      id: newId('hi'),
      kind: 'stock',
      docId: stock.id,
      skuId: stock.skuId,
      version,
      at,
      by: user.id,
      reason: `${user.name}님의 재고 조정이 버전 충돌로 막혔습니다.`,
      locationCode: stock.locationCode,
      changes: [
        {
          field: 'onHand',
          label: '보유',
          before: stock.onHand,
          after: onHand,
        },
      ],
      blocked: true,
    });
  }
  return null;
}
