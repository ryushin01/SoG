/** 창고 사이 이동 규칙. 창고 이름, 상태, 차례, 지표를 정합니다. */
import type { DeliveryGroup } from './delivery-types';
import type {
  Transfer,
  TransferLine,
  TransferList,
  TransferRow,
  TransferState,
  WarehouseId,
} from './transfer-types';

export const WAREHOUSES = [
  'pyeongtaek',
  'rotterdam',
  'losangeles',
  'singapore',
] as const satisfies readonly WarehouseId[];

export const WAREHOUSE_LABEL: Record<WarehouseId, string> = {
  pyeongtaek: '평택 1센터',
  rotterdam: '로테르담 거점',
  losangeles: '로스앤젤레스 거점',
  singapore: '싱가포르 거점',
};

export const TRANSFER_LABEL: Record<TransferState, string> = {
  moving: '옮기는 중',
  arrived: '도착, 확인 대기',
  received: '받음',
  short: '차이 있음',
};

/** 배송과 같은 상태 색을 씁니다. */
export const TRANSFER_GROUP: Record<TransferState, DeliveryGroup> = {
  moving: 'moving',
  arrived: 'hub',
  received: 'done',
  short: 'late',
};

const sum = (lines: readonly TransferLine[], of: (line: TransferLine) => number) =>
  lines.reduce((total, line) => total + of(line), 0);

export const transferQty = (lines: readonly TransferLine[]) => sum(lines, (line) => line.qty);
/** 받은 수량의 합. 받기 전이면 null */
export const transferReceived = (lines: readonly TransferLine[]) =>
  lines.some((line) => line.received === null) ? null : sum(lines, (line) => line.received ?? 0);

/** 합이 같아도 품목끼리 엇갈렸으면 차이가 난 것입니다. */
export function transferState(
  transfer: Pick<Transfer, 'eta' | 'receivedAt' | 'lines'>,
  now: Date,
): TransferState {
  if (transfer.receivedAt)
    return transfer.lines.every((line) => line.received === line.qty) ? 'received' : 'short';
  return Date.parse(transfer.eta) <= now.getTime() ? 'arrived' : 'moving';
}

/** 차이를 글로. 예: 6개 모자람 */
export function transferGap(transfer: Pick<Transfer, 'lines'>): string {
  const received = transferReceived(transfer.lines);
  if (received === null) return '-';
  const gap = transferQty(transfer.lines) - received;
  if (gap > 0) return `${gap}개 모자람`;
  return transfer.lines.every((line) => line.received === line.qty) ? '-' : '품목이 엇갈림';
}

const ORDER: Record<TransferState, number> = { arrived: 0, moving: 1, short: 2, received: 2 };

/** 받을 차례인 것, 곧 도착할 것, 최근에 받은 것 */
export function byTransferOrder(
  a: Pick<TransferRow, 'state' | 'eta' | 'receivedAt'>,
  b: Pick<TransferRow, 'state' | 'eta' | 'receivedAt'>,
): number {
  const order = ORDER[a.state] - ORDER[b.state];
  if (order) return order;
  return a.receivedAt && b.receivedAt
    ? b.receivedAt.localeCompare(a.receivedAt)
    : a.eta.localeCompare(b.eta);
}

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const dayOf = (time: number) => Math.floor((time + KST) / DAY);

export function summarizeTransfers(
  items: readonly TransferRow[],
  now: Date,
): TransferList['summary'] {
  const at = now.getTime();
  const open = items.filter((item) => !item.receivedAt);
  const arrived = open.filter((item) => item.state === 'arrived');
  const total = (rows: readonly TransferRow[]) => rows.reduce((n, item) => n + item.qty, 0);
  return {
    moving: open.length,
    dueToday: open.filter((item) => dayOf(Date.parse(item.eta)) === dayOf(at)).length,
    movingQty: total(open),
    fromHome: total(open.filter((item) => item.from === 'pyeongtaek')),
    arrived: arrived.length,
    arrivedAt: arrived[0] ? WAREHOUSE_LABEL[arrived[0].to] : null,
    short: items.filter(
      (item) => item.state === 'short' && at - Date.parse(item.receivedAt ?? '') <= 30 * DAY,
    ).length,
  };
}
