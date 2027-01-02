/**
 * 데모 반품. 배송처럼 다른 시드의 난수 차례를 건드리지 않도록 표로 둡니다. 시각은 초기화한 때를 기준으로 한 시간(h)입니다.
 * 이미 끝난 반품의 재입고 수량은 처음 재고에 들어 있는 것으로 봅니다.
 */
import type { GoodsReturn, ReturnReason, Sku, StockLevel } from '@sog/domain';

interface Row {
  sender: string;
  /** 품목 목록의 몇째 */
  sku: number;
  qty: number;
  reason: ReturnReason;
  made: number;
  /** 들어올 예정(몇 시간 뒤, 지났으면 음수) */
  due: number;
  place?: string;
  /** 창고에 들어온 때(몇 시간 전) */
  arrived?: number;
  /** 검수한 때(몇 시간 전)와 재입고·격리·폐기 수량 */
  checked?: [ago: number, restocked: number, quarantined: number, discarded: number];
  note?: string;
}

const coming = (
  sender: string,
  sku: number,
  qty: number,
  reason: ReturnReason,
  made: number,
  due: number,
  place: string,
): Row => ({ sender, sku, qty, reason, made, due, place });
const waiting = (
  sender: string,
  sku: number,
  qty: number,
  reason: ReturnReason,
  made: number,
  arrived: number,
): Row => ({ sender, sku, qty, reason, made, due: -arrived, arrived });
const done = (
  sender: string,
  sku: number,
  qty: number,
  reason: ReturnReason,
  made: number,
  checked: Row['checked'],
  note = '',
): Row => ({
  sender,
  sku,
  qty,
  reason,
  made,
  due: -checked![0] - 5,
  arrived: checked![0] + 5,
  checked,
  note,
});

const ROWS: Row[] = [
  coming('멕시코시티 대리점', 3, 4, 'refused', 52, 168, '태평양 항해'),
  coming('부산 공구 상사', 11, 1, 'order_cancelled', 20, 4, '대전 물류소'),
  coming('제주 생활 마트', 26, 8, 'changed_mind', 30, 27, '제주항'),
  waiting('광주 전기 재료', 1, 6, 'changed_mind', 40, 3),
  waiting('강릉 커피 공방', 18, 12, 'wrong_item', 66, 21),
  waiting('오사카 사무용품', 8, 5, 'crushed', 150, 30),
  waiting('홍콩 생활 잡화', 22, 10, 'changed_mind', 170, 47),
  done('도쿄 물류 대행', 6, 2, 'crushed', 190, [44, 0, 2, 0], '모서리가 눌려 격리했습니다.'),
  done('제주 설비', 12, 3, 'wrong_item', 130, [70, 3, 0, 0]),
  done('하노이 조립 공장', 2, 12, 'defective', 260, [94, 9, 0, 3], '3개는 전원이 켜지지 않습니다.'),
  done('싱가포르 유통', 15, 20, 'changed_mind', 400, [190, 18, 2, 0]),
  done('파리 편집 매장', 30, 6, 'changed_mind', 620, [330, 6, 0, 0]),
  done(
    '시드니 도매상',
    9,
    14,
    'defective',
    700,
    [420, 5, 3, 6],
    '배터리가 부푼 것은 폐기했습니다.',
  ),
  done('뉴욕 공구점', 13, 9, 'refused', 760, [510, 9, 0, 0]),
];

const HOUR = 3_600_000;
const ago = (hours: number) => `@n${-Math.round(hours * HOUR)}`;
const WRITER = 'u-park';

export function seedReturns(skus: readonly Sku[], stocks: readonly StockLevel[]): GoodsReturn[] {
  // 먼저 등록한 반품이 앞 번호를 받습니다.
  const order = [...ROWS].sort((a, b) => b.made - a.made);
  return ROWS.map((row) => {
    const number = String(order.indexOf(row) + 1).padStart(4, '0');
    const sku = skus[row.sku % skus.length]!;
    const [checkedAgo, restocked = 0, quarantined = 0, discarded = 0] = row.checked ?? [];
    const last = checkedAgo ?? row.arrived ?? row.made;
    return {
      id: `rt-${number}`,
      code: `RT-{ym@n${-row.made * HOUR}}-${number}`,
      sender: row.sender,
      skuId: sku.id,
      qty: row.qty,
      reason: row.reason,
      stage: row.checked ? 'done' : row.arrived === undefined ? 'coming' : 'waiting',
      place: row.place ?? '평택 1센터',
      expectedAt: ago(-row.due),
      arrivedAt: row.arrived === undefined ? null : ago(row.arrived),
      restocked,
      quarantined,
      discarded,
      locationId: restocked
        ? (stocks.find((stock) => stock.skuId === sku.id)?.locationId ?? null)
        : null,
      note: row.note ?? '',
      inspectedAt: checkedAgo === undefined ? null : ago(checkedAgo),
      inspectedBy: checkedAgo === undefined ? null : WRITER,
      createdAt: ago(row.made),
      createdBy: WRITER,
      version: row.checked ? 3 : row.arrived === undefined ? 1 : 2,
      updatedAt: ago(last),
      updatedBy: WRITER,
    };
  });
}
