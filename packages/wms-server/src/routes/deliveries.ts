/** 배송: 목록·상세, 등록, 수정(단계·문제 바꾸기 포함), 삭제, 로그인 없이 보는 도시별 건수 */
import type {
  Delivery,
  DeliveryList,
  DeliveryPatch,
  PackJob,
  PublicDeliveries,
  ShipmentOrder,
} from '@sog/domain';
import {
  byUrgency,
  cityOf,
  deliveryGroup,
  deliveryLabel,
  deliveryPlace,
  OVERSEAS_STAGES,
  summarizeDeliveries,
} from '@sog/domain/deliveries';
import { planBoxes } from '@sog/domain/shipping';
import { createDeliveryRequestSchema, deliveryPatchSchema } from '@sog/domain/requests';
import type { WriteOp } from '../idb';
import { json, parseBody } from '../core/http';
import type { Mutate } from '../core/mutate';
import type { ServerScope } from '../core/scope';
import { HttpError, type Context, type MutationResult, type Route } from '../core/types';

const invalid = (message: string) => new HttpError(400, 'VALIDATION', message);

/** 칸 하나로는 알 수 없는 규칙(경로와 단계가 서로 맞는지)을 확인합니다. */
function checkRoute(delivery: Delivery): void {
  const { destination, hop, issue, stage, via } = delivery;
  if (via.includes(destination)) throw invalid('경유지와 도착지가 같습니다.');
  if (new Set(via).size !== via.length) throw invalid('같은 경유지가 두 번 들어 있습니다.');
  if (hop > via.length) throw invalid('닿은 경유지가 경유지 수보다 많습니다.');
  if ((stage === 'hub_arrived' || stage === 'hub_departed') && hop === 0)
    throw invalid('경유지 단계로 바꾸려면 경유지가 있어야 합니다.');
  if (
    cityOf(destination)?.domestic &&
    (OVERSEAS_STAGES.includes(stage) || issue === 'customs_hold')
  )
    throw invalid('국내 배송에는 통관이 없습니다.');
}

/** 단계에 맞는, 닿은 경유지 수. 고르지 않았으면 경로에서 정합니다. */
function hopFor(delivery: Delivery, asked: number | undefined): number {
  const { hop, stage, via } = delivery;
  if (stage === 'ready' || stage === 'collected' || stage === 'in_transit') return 0;
  if (stage === 'hub_arrived' || stage === 'hub_departed')
    return asked ?? Math.min(Math.max(1, hop), via.length);
  // 반송·취소는 어디까지 갔다가 바뀌었는지 남겨 둡니다.
  if (stage === 'returning' || stage === 'returned' || stage === 'cancelled')
    return Math.min(hop, via.length);
  return via.length;
}

export function deliveryRoutes(scope: ServerScope, mutate: Mutate): Route[] {
  const { db, load, mustGet, newId, now, requireVersion, touch } = scope;

  const event = (delivery: Delivery, note: string, at: string, ctx: Context) => ({
    stage: delivery.stage,
    issue: delivery.issue,
    place: deliveryPlace(delivery),
    note,
    at,
    by: ctx.user.id,
  });

  /** 출고한 지시에서 집은 물건을 상자로 나눠 포장을 만듭니다. */
  async function packFor(order: ShipmentOrder, delivery: Delivery): Promise<PackJob> {
    if (order.status !== 'shipped')
      throw new HttpError(409, 'INVALID_STATE', '출고를 확정한 뒤에 배송을 등록할 수 있습니다.');
    if (order.deliveryId)
      throw new HttpError(409, 'INVALID_STATE', '이미 배송을 등록한 출고 지시입니다.');
    const lines = order.lines
      .map((line) => ({
        skuId: line.skuId,
        qty: line.allocations.reduce((sum, item) => sum + (item.pickedQty ?? 0), 0),
      }))
      .filter((line) => line.qty > 0);
    if (lines.length === 0)
      throw new HttpError(409, 'INVALID_STATE', '집은 물건이 없어 포장할 것이 없습니다.');
    const [skus, packs] = await Promise.all([load.skus(), load.packs()]);
    const last = Math.max(0, ...packs.map((item) => Number(item.code.slice(-4)) || 0));
    const { createdAt, createdBy, updatedAt, updatedBy } = delivery;
    return {
      id: newId('ob'),
      code: `OB-${delivery.code.slice(3, 7)}-${String(last + 1).padStart(4, '0')}`,
      deliveryId: delivery.id,
      orderId: order.id,
      boxes: planBoxes(lines, (skuId) => skus.find((sku) => sku.id === skuId)),
      createdAt,
      createdBy,
      version: 1,
      updatedAt,
      updatedBy,
    };
  }

  async function create(ctx: Context): Promise<MutationResult> {
    const { orderId, ...request } = parseBody(createDeliveryRequestSchema(), ctx.body);
    const at = now().toISOString();
    const eta = new Date(request.eta).toISOString();
    const yymm = at.slice(2, 4) + at.slice(5, 7);
    // 지운 배송의 번호를 다시 쓰지 않도록 건수가 아니라 가장 큰 번호 다음을 씁니다.
    const used = (await load.deliveries()).map((item) => Number(item.code.slice(-4)) || 0);
    const id = newId('sh');
    const draft: Delivery = {
      ...request,
      id,
      code: `SH-${yymm}-${String(Math.max(0, ...used) + 1).padStart(4, '0')}`,
      stage: 'ready',
      issue: null,
      hop: 0,
      eta,
      firstEta: eta,
      createdAt: at,
      createdBy: ctx.user.id,
      events: [],
      version: 1,
      updatedAt: at,
      updatedBy: ctx.user.id,
    };
    checkRoute(draft);
    const ops: WriteOp[] = [];
    const topics = ['deliveries', `deliveries/${id}`];
    if (orderId) {
      const order = await mustGet('orders', orderId, '출고 지시');
      const pack = await packFor(order, draft);
      draft.boxes = pack.boxes.length;
      ops.push(
        { store: 'packs', put: pack },
        { store: 'orders', put: touch({ ...order, deliveryId: id }, ctx.user) },
      );
      topics.push('packs', 'orders', `orders/${orderId}`);
    }
    const delivery: Delivery = { ...draft, events: [event(draft, '', at, ctx)] };
    return {
      status: 201,
      body: delivery,
      etag: delivery.version,
      ops: [{ store: 'deliveries', put: delivery }, ...ops],
      topics,
      activity: [
        {
          kind: 'delivery.created',
          message: `${ctx.user.name}님이 ${delivery.recipient}(${cityOf(delivery.destination)?.name})로 가는 배송 ${delivery.code}을(를) 등록했습니다.`,
          target: `/deliveries/${id}`,
        },
      ],
    };
  }

  async function update(ctx: Context, id: string): Promise<MutationResult> {
    const before = await mustGet('deliveries', id, '배송');
    await requireVersion(ctx, before, () => Promise.resolve(before));
    const { note = '', hop, ...patch }: DeliveryPatch = parseBody(deliveryPatchSchema(), ctx.body);
    const merged: Delivery = { ...before, ...patch };
    if (patch.eta) merged.eta = new Date(patch.eta).toISOString();
    merged.hop = hopFor(merged, hop);
    checkRoute(merged);
    const moved =
      merged.stage !== before.stage || merged.issue !== before.issue || merged.hop !== before.hop;
    const at = now().toISOString();
    // 단계나 문제가 바뀌었거나 메모를 적었으면 지나온 기록에 한 줄 남깁니다.
    const events = moved || note ? [...before.events, event(merged, note, at, ctx)] : before.events;
    const next = touch({ ...merged, events }, ctx.user);
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'deliveries', put: next }],
      topics: ['deliveries', `deliveries/${id}`],
      activity: [
        {
          kind: 'delivery.updated',
          message: moved
            ? `${ctx.user.name}님이 ${next.code}의 상태를 ${deliveryLabel(before)}에서 ${deliveryLabel(next)}(으)로 바꿨습니다.`
            : `${ctx.user.name}님이 ${next.code}의 내용을 고쳤습니다.`,
          target: `/deliveries/${id}`,
        },
      ],
    };
  }

  async function remove(ctx: Context, id: string): Promise<MutationResult> {
    const delivery = await mustGet('deliveries', id, '배송');
    await requireVersion(ctx, delivery, () => Promise.resolve(delivery));
    const ops: WriteOp[] = [{ store: 'deliveries', delete: id }];
    // 딸린 포장을 함께 지우고, 출고 지시에서 배송을 다시 등록할 수 있게 합니다.
    const pack = (await load.packs()).find((item) => item.deliveryId === id);
    if (pack) ops.push({ store: 'packs', delete: pack.id });
    if (await db.get('exports', `ex-${id}`)) ops.push({ store: 'exports', delete: `ex-${id}` });
    const order = pack?.orderId ? await db.get('orders', pack.orderId) : undefined;
    if (order) ops.push({ store: 'orders', put: touch({ ...order, deliveryId: null }, ctx.user) });
    return {
      status: 204,
      body: null,
      ops,
      topics: [
        'deliveries',
        `deliveries/${id}`,
        'packs',
        'exports',
        'trips',
        ...(order ? ['orders', `orders/${order.id}`] : []),
      ],
      activity: [
        {
          kind: 'delivery.deleted',
          message: `${ctx.user.name}님이 ${delivery.recipient}(${cityOf(delivery.destination)?.name})로 가는 배송 ${delivery.code}을(를) 지웠습니다.`,
          target: null,
        },
      ],
    };
  }

  return [
    [
      'GET',
      '/api/public/deliveries',
      async () => {
        const cities = new Map<string, PublicDeliveries['cities'][number]['groups']>();
        for (const delivery of await load.deliveries()) {
          const groups = cities.get(delivery.destination) ?? {};
          const group = deliveryGroup(delivery);
          groups[group] = (groups[group] ?? 0) + 1;
          cities.set(delivery.destination, groups);
        }
        const body: PublicDeliveries = {
          // 목록에서 빠진 도시는 지도에 놓을 자리가 없어 뺍니다.
          cities: [...cities].flatMap(([id, groups]) => {
            const city = cityOf(id);
            if (!city) return [];
            const { name, lat, lon } = city;
            return [{ city: id, name, lat, lon, domestic: city.domestic === true, groups }];
          }),
        };
        return json(200, body);
      },
    ],
    [
      'GET',
      '/api/deliveries',
      async () => {
        const items = (await load.deliveries()).sort(byUrgency);
        const body: DeliveryList = { items, summary: summarizeDeliveries(items, now()) };
        return json(200, body);
      },
    ],
    [
      'GET',
      '/api/deliveries/:id',
      async (_ctx, { id }) => {
        const delivery = await mustGet('deliveries', id!, '배송');
        return json(200, delivery, delivery.version);
      },
    ],
    ['POST', '/api/deliveries', (ctx) => mutate(ctx, 'deliveries', () => create(ctx))],
    [
      'PATCH',
      '/api/deliveries/:id',
      (ctx, { id }) => mutate(ctx, `delivery:${id}`, () => update(ctx, id!)),
    ],
    [
      'DELETE',
      '/api/deliveries/:id',
      (ctx, { id }) => mutate(ctx, `delivery-delete:${id}`, () => remove(ctx, id!)),
    ],
  ];
}
