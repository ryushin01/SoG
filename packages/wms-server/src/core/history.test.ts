import type { User } from '@sog/domain';
import { describe, expect, it } from 'vitest';
import { blockedHistory, diff } from './history';

// 버전 충돌(412)로 막힌 시도를 변경 이력으로 남기는 규칙입니다. 충돌 응답(current)은 서버가 만든 최신 품목 상세입니다.
const user: User = { id: 'u-kim', name: '김하늘', role: 'manager', team: '운영' };
const newId = (prefix: string) => `${prefix}-1`;
const at = '2026-12-23T00:00:00.000Z';
const current = {
  sku: { id: 'sku-1', name: '케이블 타이', safetyStock: 40, unitCost: 3200, description: '' },
  stocks: [
    { id: 'st-1', skuId: 'sku-1', onHand: 12, location: { id: 'loc-1', code: 'A-01-01-1' } },
  ],
};

describe('막힌 시도 이력', () => {
  it('품목 수정이 막히면 최신 값과 다른 칸만 시도한 값으로 남긴다', () => {
    const entry = blockedHistory(
      newId,
      '/api/skus/sku-1',
      { safetyStock: 25 },
      current,
      '"3"',
      user,
      at,
    );
    expect(entry).toMatchObject({
      kind: 'sku',
      docId: 'sku-1',
      version: 3,
      blocked: true,
      changes: [{ field: 'safetyStock', before: 40, after: 25 }],
    });
  });

  it('재고 조정이 막히면 그 재고의 보유 수량과 위치를 남긴다', () => {
    const entry = blockedHistory(
      newId,
      '/api/stocks/st-1/adjust',
      { onHand: 9 },
      current,
      '"5"',
      user,
      at,
    );
    expect(entry).toMatchObject({
      kind: 'stock',
      docId: 'st-1',
      skuId: 'sku-1',
      locationCode: 'A-01-01-1',
      changes: [{ field: 'onHand', before: 12, after: 9 }],
    });
  });

  it('시도한 값이 없거나 응답 모양이 다르면 남기지 않는다', () => {
    expect(
      blockedHistory(newId, '/api/skus/sku-1', { safetyStock: 40 }, current, '"3"', user, at),
    ).toBeNull();
    expect(
      blockedHistory(newId, '/api/stocks/st-1/adjust', { onHand: '9' }, current, '"5"', user, at),
    ).toBeNull();
    expect(
      blockedHistory(newId, '/api/stocks/st-9/adjust', { onHand: 9 }, current, '"5"', user, at),
    ).toBeNull();
    expect(
      blockedHistory(
        newId,
        '/api/stocks/st-1/adjust',
        { onHand: 9 },
        { stocks: [{ id: 'st-1' }] },
        '"5"',
        user,
        at,
      ),
    ).toBeNull();
    expect(blockedHistory(newId, '/api/stocks/st-1/adjust', null, 'x', '"5"', user, at)).toBeNull();
    expect(blockedHistory(newId, '/api/orders/o-1', {}, current, '"5"', user, at)).toBeNull();
  });

  it('글자·숫자가 아닌 값은 빈 값(null)으로 비교한다', () => {
    expect(diff('sku', { safetyStock: 40 }, { safetyStock: true })).toEqual([
      expect.objectContaining({ field: 'safetyStock', before: 40, after: null }),
    ]);
  });
});
