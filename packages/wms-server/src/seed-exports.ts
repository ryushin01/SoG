/** 데모 수출 서류. 해외로 나간 배송은 신고가 끝난 것으로, 출고 대기 배송은 준비하는 중으로 둡니다. */
import type { Delivery, ExportFile, PackJob, Sku } from '@sog/domain';
import { cityOf } from '@sog/domain/deliveries';
import { exportGoods } from '@sog/domain/exports';

const MINUTE = 60_000;
const WRITER = 'u-park';
/** 시드의 시각 표시(`@n-…`)에서 분을 뺍니다. */
const before = (mark: string, minutes: number) =>
  `@n${Math.round(Number(mark.slice(2)) - minutes * MINUTE)}`;

export function seedExports(
  deliveries: readonly Delivery[],
  packs: readonly PackJob[],
  skus: readonly Sku[],
): ExportFile[] {
  const abroad = deliveries
    .filter((item) => cityOf(item.destination)?.domestic !== true)
    .sort((a, b) => a.id.localeCompare(b.id));
  return abroad.flatMap((delivery, index) => {
    const pack = packs.find((item) => item.deliveryId === delivery.id);
    const left = delivery.events.find((event) => event.stage === 'collected')?.at;
    const bangkok = delivery.recipient === '방콕 호텔 설비';
    // 아직 손대지 않은 배송(포장 중이거나 막 등록함)은 서류가 없습니다.
    if (!left && !bangkok) return [];
    const declaredAt = bangkok ? '@n-240000' : before(left!, 300 + (index % 5) * 20);
    const acceptedAt = bangkok ? '@n10800000' : before(left!, 120 + (index % 3) * 15);
    const made = bangkok ? '@n-1800000' : before(left!, 400);
    const docs = { invoice: made, packing: made, origin: made };
    return [
      {
        id: `ex-${delivery.id}`,
        deliveryId: delivery.id,
        goods: exportGoods(delivery, pack, skus),
        // 통관이 보류된 배송은 원산지 증명을 다시 내야 합니다.
        docs: delivery.issue === 'customs_hold' ? { ...docs, origin: null } : docs,
        declarationNo: `EX-{y@${declaredAt.slice(1)}}-${String(3700 + index * 17).padStart(6, '0')}`,
        declaredAt,
        acceptedAt,
        log: [
          { text: '서류를 모두 갖췄습니다.', at: made, by: WRITER },
          { text: '수출을 신고했습니다.', at: declaredAt, by: WRITER },
        ],
        version: 2,
        updatedAt: declaredAt,
        updatedBy: WRITER,
      },
    ];
  });
}
