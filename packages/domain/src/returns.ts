/** 반품 규칙. 상태 이름과 색 묶음, 지금 위치, 차례, 요약을 정합니다. */
import type { DeliveryGroup } from './delivery-types';
import type {
  GoodsReturn,
  ReturnReason,
  ReturnRow,
  ReturnStage,
  ReturnSummary,
} from './return-types';

export const RETURN_REASONS = [
  'changed_mind',
  'refused',
  'order_cancelled',
  'crushed',
  'wrong_item',
  'defective',
] as const satisfies readonly ReturnReason[];

export const RETURN_REASON_LABEL: Record<ReturnReason, string> = {
  changed_mind: '단순 변심',
  refused: '수취 거부',
  order_cancelled: '주문 취소',
  crushed: '운송 중 눌림',
  wrong_item: '다른 물건 도착',
  defective: '불량',
};

export const RETURN_STAGES = [
  'coming',
  'waiting',
  'done',
] as const satisfies readonly ReturnStage[];

type Outcome = Pick<GoodsReturn, 'stage' | 'restocked' | 'quarantined' | 'discarded'>;

/** 화면에 보일 상태 이름. 검수에서 다시 팔 수 없는 것만 나왔으면 파손입니다. */
export function returnLabel(item: Outcome): string {
  if (item.stage === 'coming') return '반송 중';
  if (item.stage === 'waiting') return '검수 대기';
  return item.restocked === 0 && item.quarantined > 0 ? '파손' : '반송 완료';
}

/** 배송과 같은 상태 색을 씁니다. */
export function returnGroup(item: Outcome): DeliveryGroup {
  if (item.stage === 'coming') return 'back';
  if (item.stage === 'waiting') return 'ready';
  return item.restocked === 0 && item.quarantined > 0 ? 'stopped' : 'done';
}

/** 반품 구역과 격리 구역은 네 칸이고, 반품 번호 차례로 돌아가며 씁니다. */
const bay = (code: string) => `0${(Number(code.slice(-4)) % 4) + 1}`;

/** 지금 위치 */
export function returnPlace(item: ReturnRow): string {
  if (item.stage === 'coming') return item.place;
  if (item.stage === 'waiting') return `반품 구역 R-${bay(item.code)}`;
  if (item.restocked > 0) return item.locationCode ?? '재입고';
  return item.quarantined > 0 ? `격리 구역 Q-${bay(item.code)}` : '폐기 구역';
}

/** 처리한 내용을 글로. 나눠 처리했으면 `재입고 9 · 폐기 3`, 하나로 끝났으면 `재입고 3개`나 `격리` */
export function returnOutcome(item: Outcome, unit = ''): string {
  if (item.stage !== 'done') return '-';
  const { restocked, quarantined, discarded } = item;
  if (!quarantined && !discarded) return `재입고 ${restocked}${unit}`;
  if (!restocked && !discarded) return '격리';
  if (!restocked && !quarantined) return '폐기';
  return [
    restocked ? `재입고 ${restocked}` : '',
    quarantined ? `격리 ${quarantined}` : '',
    discarded ? `폐기 ${discarded}` : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const ORDER: Record<ReturnStage, number> = { coming: 0, waiting: 1, done: 2 };

/** 돌아오는 중(새 번호부터), 검수 대기(오래 기다린 것부터), 끝난 것(최근부터) */
export function byReturnOrder(a: GoodsReturn, b: GoodsReturn): number {
  if (a.stage !== b.stage) return ORDER[a.stage] - ORDER[b.stage];
  if (a.stage === 'done') return (b.inspectedAt ?? '').localeCompare(a.inspectedAt ?? '');
  if (a.stage === 'waiting') return (a.arrivedAt ?? '').localeCompare(b.arrivedAt ?? '');
  return b.code.localeCompare(a.code);
}

const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const dayOf = (time: number) => Math.floor((time + KST) / DAY);

export function summarizeReturns(items: readonly GoodsReturn[], now: Date): ReturnSummary {
  const at = now.getTime();
  const coming = items.filter((item) => item.stage === 'coming');
  const waiting = items.filter((item) => item.stage === 'waiting');
  const recent = items.filter(
    (item) => item.inspectedAt !== null && at - Date.parse(item.inspectedAt) <= 30 * DAY,
  );
  const inspected = recent.reduce((sum, item) => sum + item.qty, 0);
  const counts = new Map<ReturnReason, number>();
  for (const { reason } of items) counts.set(reason, (counts.get(reason) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1])[0];
  return {
    coming: coming.length,
    dueToday: coming.filter((item) => dayOf(Date.parse(item.expectedAt)) === dayOf(at)).length,
    waiting: waiting.length,
    oldestMs: Math.max(0, ...waiting.map((item) => at - Date.parse(item.arrivedAt ?? ''))),
    restockRate: inspected
      ? recent.reduce((sum, item) => sum + item.restocked, 0) / inspected
      : null,
    topReason: top ? { reason: top[0], share: top[1] / items.length } : null,
  };
}
