/** 데모 창고 이동과 해외 거점 재고. 이미 보내고 받은 수량은 지금 재고에 들어 있는 것으로 봅니다. */
import type { DepotId, DepotStock, Sku, Transfer, WarehouseId } from '@sog/domain';

const HOUR = 3_600_000;
const ago = (hours: number) => `@n${-Math.round(hours * HOUR)}`;
const WRITER = 'u-park';

interface Row {
  from: WarehouseId;
  to: WarehouseId;
  /** 품목 목록의 몇째, 보낸 수량, 받은 수량 */
  lines: [sku: number, qty: number, received?: number][];
  made: number;
  /** 도착 예정(몇 시간 뒤, 지났으면 음수) */
  due: number;
  note?: string;
}

/** 번호 차례(먼저 만든 것부터) */
const ROWS: Row[] = [
  {
    from: 'pyeongtaek',
    to: 'rotterdam',
    lines: [
      [0, 200, 200],
      [4, 120, 120],
      [9, 100, 100],
      [14, 140, 140],
      [26, 80, 80],
    ],
    made: 700,
    due: -222,
  },
  {
    from: 'pyeongtaek',
    to: 'singapore',
    lines: [
      [12, 180, 174],
      [31, 120, 120],
    ],
    made: 300,
    due: -96,
    note: '상자 하나가 젖어 여섯 개를 뺐습니다.',
  },
  {
    from: 'pyeongtaek',
    to: 'rotterdam',
    lines: [
      [0, 160],
      [3, 60],
      [6, 80],
      [7, 120],
    ],
    made: 120,
    due: -4,
  },
  {
    from: 'pyeongtaek',
    to: 'losangeles',
    lines: [
      [2, 200],
      [16, 160],
      [28, 200],
    ],
    made: 30,
    due: 92,
  },
  { from: 'singapore', to: 'pyeongtaek', lines: [[12, 260]], made: 20, due: 44 },
];

export function seedTransfers(skus: readonly Sku[]): Transfer[] {
  return ROWS.map((row, index) => {
    const done = row.lines.every((line) => line[2] !== undefined);
    const number = String(index + 4).padStart(4, '0');
    return {
      id: `tf-${number}`,
      code: `TF-{ym@${ago(row.made).slice(1)}}-${number}`,
      from: row.from,
      to: row.to,
      lines: row.lines.map(([sku, qty, received]) => ({
        skuId: skus[sku]!.id,
        qty,
        received: received ?? null,
      })),
      eta: ago(-row.due),
      receivedAt: done ? ago(-row.due - 2) : null,
      receivedBy: done ? WRITER : null,
      note: row.note ?? '',
      createdAt: ago(row.made),
      createdBy: WRITER,
      version: done ? 2 : 1,
      updatedAt: done ? ago(-row.due - 2) : ago(row.made),
      updatedBy: WRITER,
    };
  });
}

/** 거점마다 둔 품목(목록의 몇째)과 수량 */
const DEPOTS: Record<DepotId, [sku: number, onHand: number][]> = {
  rotterdam: [
    [0, 340],
    [4, 210],
    [9, 150],
    [14, 260],
    [26, 90],
  ],
  losangeles: [
    [0, 280],
    [16, 190],
    [24, 75],
    [28, 130],
  ],
  singapore: [
    [12, 420],
    [22, 160],
    [26, 110],
    [31, 240],
  ],
};

export function seedDepotStocks(skus: readonly Sku[]): DepotStock[] {
  const depots: DepotId[] = ['rotterdam', 'losangeles', 'singapore'];
  return depots.flatMap((depot) =>
    DEPOTS[depot].map(([sku, onHand]) => ({
      id: `${depot}:${skus[sku]!.id}`,
      depot,
      skuId: skus[sku]!.id,
      onHand,
      version: 1,
      updatedAt: ago(200),
      updatedBy: WRITER,
    })),
  );
}
