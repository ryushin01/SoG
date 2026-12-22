import { describe, expect, it } from 'vitest';
import {
  createOrderRequestSchema,
  intInput,
  liveRequestSchema,
  movementRequestSchema,
  optionalText,
  presenceLeaveRequestSchema,
  skuPatchSchema,
  textInput,
} from './request-schemas';
import { check, loginResponseSchema, rpcErrorDataSchema, userListSchema } from './schemas';
import { skuConflictSchema } from './conflict-schemas';

const message = (result: ReturnType<typeof check>) => (result.ok ? null : result.message);

describe('입력 스키마', () => {
  it('정수 입력은 서버가 쓰던 문구로 거절하고, 0 허용 여부와 상한을 지킨다', () => {
    const qty = intInput('수량');
    expect(check(qty, 3)).toEqual({ ok: true, value: 3 });
    for (const value of [0, 1.5, '3', null, Number.NaN]) {
      expect(message(check(qty, value))).toBe('수량은(는) 1 이상의 정수여야 합니다.');
    }
    expect(message(check(qty, 1_000_001))).toBe('수량이(가) 너무 큽니다.');
    expect(check(intInput('안전 재고', true), 0)).toEqual({ ok: true, value: 0 });
  });

  it('글자 입력은 앞뒤 공백을 지우고, 비었거나 길면 거절한다', () => {
    const reason = textInput('사유', 5);
    expect(check(reason, '  입고  ')).toEqual({ ok: true, value: '입고' });
    expect(message(check(reason, '   '))).toBe('사유을(를) 입력해 주세요.');
    expect(message(check(reason, 7))).toBe('사유을(를) 입력해 주세요.');
    expect(message(check(reason, '여섯 글자요'))).toBe('사유은(는) 5자 이내로 입력해 주세요.');
    expect(check(optionalText('메모', 5), undefined)).toEqual({ ok: true, value: undefined });
  });

  it('입출고 요청은 유형에 맞는 로케이션을 요구한다', () => {
    const receipt = { type: 'receipt', skuId: 's', toLocationId: 'l', qty: 2, reason: ' 입고 ' };
    expect(check(movementRequestSchema(), receipt)).toEqual({
      ok: true,
      value: { ...receipt, reason: '입고' },
    });
    expect(message(check(movementRequestSchema(), { ...receipt, type: 'gift' }))).toBe(
      '이동 유형을 선택해 주세요.',
    );
    expect(message(check(movementRequestSchema(), { ...receipt, toLocationId: '' }))).toBe(
      '로케이션을 선택해 주세요.',
    );
  });

  it('출고 지시는 품목 1~20줄, 품목 수정은 보낸 값만 확인한다', () => {
    const order = { customer: '새솔', assigneeId: 'u-lee', dueAt: '2026-11-21T00:00:00Z' };
    expect(message(check(createOrderRequestSchema(), { ...order, lines: [] }))).toBe(
      '품목을 하나 이상 넣어 주세요.',
    );
    const many = Array.from({ length: 21 }, (_, i) => ({ skuId: `s${i}`, qty: 1 }));
    expect(message(check(createOrderRequestSchema(), { ...order, lines: many }))).toBe(
      '품목은 20개까지 넣을 수 있습니다.',
    );
    expect(message(check(createOrderRequestSchema(), { ...order, dueAt: '어제', lines: [] }))).toBe(
      '출고 마감을 입력해 주세요.',
    );
    expect(check(skuPatchSchema(), { safetyStock: 40 })).toEqual({
      ok: true,
      value: { safetyStock: 40 },
    });
    expect(message(check(skuPatchSchema(), { name: '  ' }))).toBe('품목명을(를) 입력해 주세요.');
  });
});

describe('저장값·응답 스키마', () => {
  it('로그인 상태와 사용자 목록이 옛 형식이거나 깨졌으면 거절한다', () => {
    const user = { id: 'u-kim', name: '김하늘', role: 'manager', team: '재고관리팀' };
    expect(check(loginResponseSchema(), { token: 't', expiresAt: 1, user }).ok).toBe(true);
    expect(check(loginResponseSchema(), { token: 't', user }).ok).toBe(false);
    expect(check(loginResponseSchema(), { token: 't', expiresAt: 1, user: { id: 'u' } }).ok).toBe(
      false,
    );
    expect(check(userListSchema(), [user]).ok).toBe(true);
    expect(check(userListSchema(), [{ ...user, role: 'admin' }]).ok).toBe(false);
  });
});

describe('실시간 반영(tRPC) 스키마', () => {
  const here = { tabId: 't1', app: '백오피스', resource: 'skus/sku-1', editing: true, detail: '' };

  it('순번이 숫자가 아니면 처음 연결(null)로, 위치가 맞지 않으면 신호 없이(null) 받는다', () => {
    expect(check(liveRequestSchema(), { after: '42', here })).toEqual({
      ok: true,
      value: { after: '42', here },
    });
    for (const after of ['1; drop table events', '1'.repeat(19), 3, undefined]) {
      expect(check(liveRequestSchema(), { after, here: null })).toEqual({
        ok: true,
        value: { after: null, here: null },
      });
    }
    for (const bad of [{ ...here, tabId: '' }, { ...here, resource: 'x'.repeat(121) }, 'here']) {
      expect(check(liveRequestSchema(), { after: null, here: bad })).toMatchObject({
        value: { here: null },
      });
    }
  });

  it('위치의 앱 이름·수정 중·설명은 맞지 않으면 기본값으로, 설명은 120자까지만 남긴다', () => {
    const result = check(liveRequestSchema(), {
      after: null,
      here: { tabId: 't1', resource: 'skus/sku-1', editing: 'yes', detail: 'ㄱ'.repeat(150) },
    });
    expect(result).toEqual({
      ok: true,
      value: {
        after: null,
        here: {
          tabId: 't1',
          resource: 'skus/sku-1',
          app: '',
          editing: false,
          detail: 'ㄱ'.repeat(120),
        },
      },
    });
  });

  it('떠나기는 탭 ID(40자까지)가 있어야 하고, 오류 data는 HTTP 상태와 이유를 읽는다', () => {
    expect(check(presenceLeaveRequestSchema(), { tabId: 't1' }).ok).toBe(true);
    expect(check(presenceLeaveRequestSchema(), { tabId: '' }).ok).toBe(false);
    expect(check(presenceLeaveRequestSchema(), { tabId: 'x'.repeat(41) }).ok).toBe(false);
    expect(
      check(rpcErrorDataSchema(), { httpStatus: 503, reason: 'DB_UNAVAILABLE', code: 'X' }),
    ).toEqual({ ok: true, value: { httpStatus: 503, reason: 'DB_UNAVAILABLE' } });
    expect(check(rpcErrorDataSchema(), undefined).ok).toBe(false);
  });
});

describe('버전 충돌 응답', () => {
  const versioned = { version: 4, updatedAt: '2026-12-23T00:00:00.000Z', updatedBy: 'u-park' };
  const sku = {
    ...versioned,
    id: 'sku-10201',
    code: 'SOG-10201',
    barcode: '8800000102010',
    name: '케이블 타이 300mm',
    category: 'tools',
    unit: '봉',
    unitCost: 3200,
    safetyStock: 40,
    weight: 120,
    dimensions: [300, 100, 20],
    shape: 'pouch',
    hue: 30,
    description: '',
  };
  const stock = {
    ...versioned,
    id: 'st-1',
    skuId: 'sku-10201',
    locationId: 'loc-1',
    onHand: 12,
    reserved: 2,
  };

  it('최신 품목과 재고를 꺼내고, 위치 같은 다른 칸은 버린다', () => {
    const result = check(skuConflictSchema(), {
      sku,
      stocks: [{ ...stock, location: { code: 'A-01-01-1' } }],
      history: [],
    });
    expect(result).toEqual({ ok: true, value: { sku, stocks: [stock] } });
  });

  it('모양이 다른 응답(칸이 없거나 타입이 다름)은 거절한다', () => {
    expect(check(skuConflictSchema(), undefined).ok).toBe(false);
    expect(check(skuConflictSchema(), { sku: { ...sku, safetyStock: '40' }, stocks: [] }).ok).toBe(
      false,
    );
    expect(check(skuConflictSchema(), { sku, stocks: [{ ...stock, onHand: null }] }).ok).toBe(
      false,
    );
  });
});
