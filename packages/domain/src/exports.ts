/** 수출 서류와 통관 규칙. 서류 이름, 통관 상태, 서류에 적을 품목 채우기를 정합니다. */
import type { Delivery } from './delivery-types';
import type {
  CustomsState,
  ExportDocKind,
  ExportFile,
  ExportGoods,
  ExportRow,
} from './export-types';
import type { PackJob } from './shipping-types';
import type { Sku, SkuCategory } from './types';

export const EXPORT_DOCS = [
  'invoice',
  'packing',
  'origin',
] as const satisfies readonly ExportDocKind[];

export const EXPORT_DOC_LABEL: Record<ExportDocKind, string> = {
  invoice: '상업 송장',
  packing: '포장 명세서',
  origin: '원산지 증명',
};

export const CUSTOMS_LABEL: Record<CustomsState, string> = {
  preparing: '서류 준비',
  declared: '신고 중',
  exported: '수출 수리',
  customs: '도착국 통관 중',
  held: '통관 보류',
  cleared: '통관 완료',
  closed: '끝남',
};

/** 분류마다 대표로 쓰는 품목 분류 번호. 데모라 실제 신고에는 쓰지 않습니다. */
const HS: Record<SkuCategory, string> = {
  electronics: '8536.50',
  packaging: '4819.10',
  tools: '8205.59',
  household: '3924.90',
  food: '1904.10',
  apparel: '6216.00',
  chilled: '0406.90',
  frozen: '2005.20',
  beauty: '3304.99',
  pet: '2309.10',
};

/** 포장이 있으면 담을 것으로, 없으면 배송의 보내는 물건으로 품목을 채웁니다. */
export function exportGoods(
  delivery: Pick<Delivery, 'contents' | 'boxes'>,
  pack: Pick<PackJob, 'boxes'> | undefined,
  skus: readonly Sku[],
): ExportGoods[] {
  const line = (sku: Sku, qty: number): ExportGoods => ({
    name: sku.name,
    hs: HS[sku.category],
    origin: '대한민국',
    qty,
    unitPrice: sku.unitCost,
  });
  if (pack) {
    const total = new Map<string, number>();
    for (const { skuId, qty } of pack.boxes.flatMap((box) => box.lines))
      total.set(skuId, (total.get(skuId) ?? 0) + qty);
    return [...total].flatMap(([id, qty]) => {
      const sku = skus.find((item) => item.id === id);
      return sku ? [line(sku, qty)] : [];
    });
  }
  const name = delivery.contents.split(' 외 ')[0]!;
  const sku = skus.find((item) => item.name === name);
  // 품목을 찾지 못하면 상자 수만 채우고 나머지는 사람이 적게 비워 둡니다.
  return sku
    ? [line(sku, delivery.boxes)]
    : [{ name: delivery.contents, hs: '', origin: '', qty: delivery.boxes, unitPrice: 0 }];
}

const BEFORE = ['ready', 'collected', 'in_transit', 'hub_arrived', 'hub_departed', 'arrived'];

export function customsState(
  delivery: Pick<Delivery, 'stage' | 'issue'>,
  file: Pick<ExportFile, 'declaredAt' | 'acceptedAt'> | undefined,
  now: Date,
): CustomsState {
  if (delivery.issue === 'customs_hold') return 'held';
  if (delivery.stage === 'customs') return 'customs';
  if (delivery.stage === 'cleared') return 'cleared';
  if (!BEFORE.includes(delivery.stage)) return 'closed';
  if (!file?.declaredAt) return 'preparing';
  return file.acceptedAt && Date.parse(file.acceptedAt) <= now.getTime() ? 'exported' : 'declared';
}

/** 통관 화면에 둘 차례. 수리된 뒤 가는 중이거나 끝난 것은 할 일이 없어 빼 둡니다. */
const ORDER: Partial<Record<CustomsState, number>> = {
  preparing: 0,
  declared: 1,
  held: 2,
  customs: 3,
  cleared: 4,
};
export const onCustomsBoard = (state: CustomsState) => ORDER[state] !== undefined;

export function byCustomsOrder(a: ExportRow, b: ExportRow): number {
  const order = (ORDER[a.state] ?? 9) - (ORDER[b.state] ?? 9);
  return order || b.code.localeCompare(a.code);
}

export const exportTotal = (goods: readonly ExportGoods[]) =>
  goods.reduce((sum, item) => sum + item.qty * item.unitPrice, 0);

/** 서류를 만들기 전에 채워야 하는 칸이 비었으면 까닭을 돌려줍니다. */
export function docProblem(kind: ExportDocKind, goods: readonly ExportGoods[]): string | null {
  if (kind === 'invoice' && goods.some((item) => item.unitPrice <= 0))
    return '단가가 없는 품목이 있습니다.';
  if (kind !== 'packing' && goods.some((item) => !item.hs || !item.origin))
    return '품목 분류나 원산지가 없는 품목이 있습니다.';
  return null;
}
