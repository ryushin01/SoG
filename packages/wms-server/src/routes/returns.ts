/** 반품: 목록과 지표, 등록, 창고 도착, 검수(재입고는 재고에 바로 더함), 삭제 */
import type { GoodsReturn, Movement, ReturnList, StockLevel } from '@sog/domain';
import { createReturnRequestSchema, inspectReturnRequestSchema } from '@sog/domain/requests';
import { byReturnOrder, returnOutcome, summarizeReturns } from '@sog/domain/returns';
import { json, parseBody } from '../core/http';
import type { Mutate } from '../core/mutate';
import type { ServerScope } from '../core/scope';
import { HttpError, type Context, type MutationResult, type Route } from '../core/types';
import type { WriteOp } from '../idb';

export function returnRoutes(scope: ServerScope, mutate: Mutate): Route[] {
  const { load, mustGet, newId, now, requireVersion, touch } = scope;
  const topics = (id: string) => ['returns', `returns/${id}`];

  async function create(ctx: Context): Promise<MutationResult> {
    const request = parseBody(createReturnRequestSchema(), ctx.body);
    const sku = await mustGet('skus', request.skuId, '품목');
    const at = now().toISOString();
    const yymm = at.slice(2, 4) + at.slice(5, 7);
    // 지운 반품의 번호를 다시 쓰지 않도록 건수가 아니라 가장 큰 번호 다음을 씁니다.
    const used = (await load.returns()).map((item) => Number(item.code.slice(-4)) || 0);
    const id = newId('rt');
    const made: GoodsReturn = {
      ...request,
      id,
      code: `RT-${yymm}-${String(Math.max(0, ...used) + 1).padStart(4, '0')}`,
      stage: 'coming',
      expectedAt: new Date(request.expectedAt).toISOString(),
      arrivedAt: null,
      restocked: 0,
      quarantined: 0,
      discarded: 0,
      locationId: null,
      note: '',
      inspectedAt: null,
      inspectedBy: null,
      createdAt: at,
      createdBy: ctx.user.id,
      version: 1,
      updatedAt: at,
      updatedBy: ctx.user.id,
    };
    return {
      status: 201,
      body: made,
      etag: made.version,
      ops: [{ store: 'returns', put: made }],
      topics: topics(id),
      activity: [
        {
          kind: 'return.created',
          message: `${ctx.user.name}님이 ${made.sender}의 반품 ${made.code}(${sku.name} ${made.qty}${sku.unit})을(를) 등록했습니다.`,
          target: '/returns',
        },
      ],
    };
  }

  async function arrive(ctx: Context, id: string): Promise<MutationResult> {
    const before = await mustGet('returns', id, '반품');
    await requireVersion(ctx, before, () => Promise.resolve(before));
    if (before.stage !== 'coming')
      throw new HttpError(409, 'INVALID_STATE', '이미 창고에 들어온 반품입니다.');
    const next = touch<GoodsReturn>(
      { ...before, stage: 'waiting', arrivedAt: now().toISOString() },
      ctx.user,
    );
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'returns', put: next }],
      topics: topics(id),
      activity: [
        {
          kind: 'return.arrived',
          message: `${ctx.user.name}님이 ${next.sender}의 반품 ${next.code}을(를) 받았습니다.`,
          target: '/returns',
        },
      ],
    };
  }

  async function inspect(ctx: Context, id: string): Promise<MutationResult> {
    const before = await mustGet('returns', id, '반품');
    await requireVersion(ctx, before, () => Promise.resolve(before));
    const request = parseBody(inspectReturnRequestSchema(), ctx.body);
    if (before.stage !== 'waiting')
      throw new HttpError(
        409,
        'INVALID_STATE',
        before.stage === 'done'
          ? '이미 검수를 마친 반품입니다.'
          : '아직 창고에 들어오지 않은 반품입니다.',
      );
    const { restocked, quarantined, discarded, note = '' } = request;
    if (restocked + quarantined + discarded !== before.qty)
      throw new HttpError(
        400,
        'VALIDATION',
        `재입고·격리·폐기를 더하면 ${before.qty}이(가) 되어야 합니다.`,
      );
    const sku = await mustGet('skus', before.skuId, '품목');
    const at = now().toISOString();
    const ops: WriteOp[] = [];
    let locationId: string | null = null;
    if (restocked > 0) {
      const location = (await load.locations()).find((item) => item.id === request.locationId);
      if (!location) throw new HttpError(400, 'VALIDATION', '재입고할 로케이션을 골라 주세요.');
      locationId = location.id;
      const stock = (await load.stocks()).find(
        (item) => item.skuId === sku.id && item.locationId === location.id,
      );
      const put: StockLevel = stock
        ? touch({ ...stock, onHand: stock.onHand + restocked }, ctx.user)
        : {
            id: `st-${sku.id}-${location.code}`,
            skuId: sku.id,
            locationId: location.id,
            onHand: restocked,
            reserved: 0,
            version: 1,
            updatedAt: at,
            updatedBy: ctx.user.id,
          };
      const movement: Movement = {
        id: newId('mv'),
        type: 'receipt',
        skuId: sku.id,
        fromLocationId: null,
        toLocationId: location.id,
        qty: restocked,
        delta: 0,
        reason: `반품 재입고 · ${before.sender}`,
        ref: before.code,
        at,
        by: ctx.user.id,
      };
      ops.push({ store: 'stocks', put }, { store: 'movements', put: movement });
    }
    const next = touch<GoodsReturn>(
      {
        ...before,
        stage: 'done',
        restocked,
        quarantined,
        discarded,
        locationId,
        note,
        inspectedAt: at,
        inspectedBy: ctx.user.id,
      },
      ctx.user,
    );
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'returns', put: next }, ...ops],
      topics: [
        ...topics(id),
        ...(restocked > 0 ? ['skus', `skus/${sku.id}`, 'dashboard', 'counts'] : []),
      ],
      activity: [
        {
          kind: 'return.inspected',
          message: `${ctx.user.name}님이 반품 ${next.code}(${sku.name})을(를) 검수했습니다. ${returnOutcome(next)}`,
          target: '/returns',
        },
      ],
    };
  }

  async function remove(ctx: Context, id: string): Promise<MutationResult> {
    const item = await mustGet('returns', id, '반품');
    await requireVersion(ctx, item, () => Promise.resolve(item));
    // 검수를 마친 반품은 재고에 이미 더해졌으므로 기록을 지우지 않습니다.
    if (item.stage === 'done')
      throw new HttpError(409, 'INVALID_STATE', '검수를 마친 반품은 지울 수 없습니다.');
    return {
      status: 204,
      body: null,
      ops: [{ store: 'returns', delete: id }],
      topics: topics(id),
      activity: [
        {
          kind: 'return.deleted',
          message: `${ctx.user.name}님이 ${item.sender}의 반품 ${item.code}을(를) 지웠습니다.`,
          target: null,
        },
      ],
    };
  }

  return [
    [
      'GET',
      '/api/returns',
      async () => {
        const [returns, skus, locations] = await Promise.all([
          load.returns(),
          load.skus(),
          load.locations(),
        ]);
        const skuOf = new Map(skus.map((sku) => [sku.id, sku]));
        const codeOf = new Map(locations.map((location) => [location.id, location.code]));
        const body: ReturnList = {
          items: [...returns].sort(byReturnOrder).map((item) => ({
            ...item,
            skuName: skuOf.get(item.skuId)?.name ?? item.skuId,
            unit: skuOf.get(item.skuId)?.unit ?? '개',
            locationCode: item.locationId ? (codeOf.get(item.locationId) ?? null) : null,
          })),
          summary: summarizeReturns(returns, now()),
        };
        return json(200, body);
      },
    ],
    ['POST', '/api/returns', (ctx) => mutate(ctx, 'returns', () => create(ctx))],
    [
      'POST',
      '/api/returns/:id/arrive',
      (ctx, { id }) => mutate(ctx, `return-arrive:${id}`, () => arrive(ctx, id!)),
    ],
    [
      'POST',
      '/api/returns/:id/inspect',
      (ctx, { id }) => mutate(ctx, `return-inspect:${id}`, () => inspect(ctx, id!)),
    ],
    [
      'DELETE',
      '/api/returns/:id',
      (ctx, { id }) => mutate(ctx, `return-delete:${id}`, () => remove(ctx, id!)),
    ],
  ];
}
