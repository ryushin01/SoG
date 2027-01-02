/** 포장(상자 닫기)과 운송편(만들기, 상자 싣기, 출발, 지우기) */
import type { Delivery, PackJob, PackView, Trip, TripView } from '@sog/domain';
import { cityOf, deliveryPlace } from '@sog/domain/deliveries';
import { closeBoxRequestSchema, createTripRequestSchema } from '@sog/domain/requests';
import { isPacked, tripProgress, tripTitle } from '@sog/domain/shipping';
import { json, parseBody } from '../core/http';
import type { Mutate } from '../core/mutate';
import type { ServerScope } from '../core/scope';
import { HttpError, type Context, type MutationResult, type Route } from '../core/types';
import type { WriteOp } from '../idb';

const invalidState = (message: string) => new HttpError(409, 'INVALID_STATE', message);

export function shippingRoutes(scope: ServerScope, mutate: Mutate): Route[] {
  const { load, mustGet, newId, now, requireVersion, touch } = scope;

  /** 배송이 지워진 포장은 보여 주지 않습니다. */
  async function packViews(packs: PackJob[]): Promise<PackView[]> {
    const [deliveries, skus] = await Promise.all([load.deliveries(), load.skus()]);
    const skuOf = new Map(skus.map((sku) => [sku.id, sku]));
    return packs.flatMap((pack) => {
      const delivery = deliveries.find((item) => item.id === pack.deliveryId);
      if (!delivery) return [];
      const boxes = pack.boxes.map((box) => ({
        ...box,
        lines: box.lines.flatMap(({ skuId, qty }) => {
          const sku = skuOf.get(skuId);
          if (!sku) return [];
          const { id, code, barcode, name, unit, weight } = sku;
          return [{ sku: { id, code, barcode, name, unit, weight }, qty }];
        }),
      }));
      return [
        {
          ...pack,
          boxes,
          recipient: delivery.recipient,
          deliveryCode: delivery.code,
          destination: cityOf(delivery.destination)?.name ?? delivery.destination,
        },
      ];
    });
  }

  function tripView(trip: Trip, deliveries: readonly Delivery[]): TripView {
    return {
      ...trip,
      loads: trip.loads.flatMap(({ deliveryId, loaded }) => {
        const delivery = deliveries.find((item) => item.id === deliveryId);
        if (!delivery) return [];
        const { boxes, code, recipient } = delivery;
        return [{ deliveryId, code, recipient, boxes, loaded }];
      }),
    };
  }

  /**
   * 상자 닫기. 오프라인에서 여러 상자를 닫고 한꺼번에 보낼 수 있게 포장의 버전(If-Match)은 보지 않습니다.
   * 대신 상자마다 한 번만 닫을 수 있습니다.
   */
  async function closeBox(ctx: Context, id: string, no: number): Promise<MutationResult> {
    const pack = await mustGet('packs', id, '포장');
    const delivery = await mustGet('deliveries', pack.deliveryId, '배송');
    const { size, weightKg } = parseBody(closeBoxRequestSchema(), ctx.body);
    const box = pack.boxes.find((item) => item.no === no);
    if (!box) throw new HttpError(404, 'NOT_FOUND', '상자를 찾을 수 없습니다.');
    if (box.closedAt) throw invalidState(`상자 ${no}은(는) 이미 닫았습니다.`);
    const at = now().toISOString();
    const next = touch(
      {
        ...pack,
        boxes: pack.boxes.map((item) =>
          item === box ? { ...item, size, weightKg, closedAt: at, closedBy: ctx.user.id } : item,
        ),
      },
      ctx.user,
    );
    const ops: WriteOp[] = [{ store: 'packs', put: next }];
    const done = isPacked(next);
    // 다 담으면 배송의 상자 수와 무게를 실제 값으로 바꾸고 지나온 길에 남깁니다.
    if (done) {
      const kg = next.boxes.reduce((sum, item) => sum + item.weightKg, 0);
      const packed = {
        ...delivery,
        boxes: next.boxes.length,
        weightKg: Math.max(1, Math.round(kg)),
      };
      ops.push({
        store: 'deliveries',
        put: touch(
          {
            ...packed,
            events: [...delivery.events, eventOf(packed, '포장을 마쳤습니다.', at, ctx)],
          },
          ctx.user,
        ),
      });
    }
    return {
      body: next,
      etag: next.version,
      ops,
      topics: [
        'packs',
        `packs/${id}`,
        ...(done ? ['deliveries', `deliveries/${delivery.id}`, 'trips'] : []),
      ],
      activity: [
        {
          kind: 'delivery.packed',
          message: done
            ? `${ctx.user.name}님이 ${delivery.recipient}(으)로 가는 ${delivery.code}의 포장을 마쳤습니다(상자 ${next.boxes.length}개).`
            : `${ctx.user.name}님이 ${delivery.code}의 상자 ${no}을(를) 닫았습니다.`,
          target: `/deliveries/${delivery.id}`,
        },
      ],
    };
  }

  const eventOf = (delivery: Delivery, note: string, at: string, ctx: Context) => ({
    stage: delivery.stage,
    issue: delivery.issue,
    place: deliveryPlace(delivery),
    note,
    at,
    by: ctx.user.id,
  });

  async function createTrip(ctx: Context): Promise<MutationResult> {
    const { deliveryIds, ...request } = parseBody(createTripRequestSchema(), ctx.body);
    const [trips, packs] = await Promise.all([load.trips(), load.packs()]);
    const taken = new Set(
      trips
        .filter((trip) => !trip.departedAt)
        .flatMap((trip) => trip.loads.map((l) => l.deliveryId)),
    );
    const ids = [...new Set(deliveryIds)];
    for (const id of ids) {
      const delivery = await mustGet('deliveries', id, '배송');
      if (delivery.stage !== 'ready') throw invalidState(`${delivery.code}은(는) 이미 나갔습니다.`);
      if (taken.has(id)) throw invalidState(`${delivery.code}은(는) 다른 운송편에 있습니다.`);
      const pack = packs.find((item) => item.deliveryId === id);
      if (pack && !isPacked(pack)) throw invalidState(`${delivery.code}은(는) 아직 포장 중입니다.`);
    }
    const at = now().toISOString();
    const last = Math.max(0, ...trips.map((trip) => Number(trip.code.slice(-4)) || 0));
    const id = newId('tr');
    const trip: Trip = {
      ...request,
      id,
      code: `TR-${at.slice(2, 4)}${at.slice(5, 7)}-${String(last + 1).padStart(4, '0')}`,
      departAt: new Date(request.departAt).toISOString(),
      loads: ids.map((deliveryId) => ({ deliveryId, loaded: [] })),
      departedAt: null,
      createdAt: at,
      createdBy: ctx.user.id,
      version: 1,
      updatedAt: at,
      updatedBy: ctx.user.id,
    };
    return {
      status: 201,
      body: trip,
      etag: trip.version,
      ops: [{ store: 'trips', put: trip }],
      topics: ['trips', `trips/${id}`],
      activity: [
        {
          kind: 'delivery.trip',
          message: `${ctx.user.name}님이 ${tripTitle(trip)}(${trip.dock}번 상차문)에 배송 ${ids.length}건을 배정했습니다.`,
          target: '/deliveries/trips',
        },
      ],
    };
  }

  /** 상자 하나 싣기. 상자마다 따로 보내므로 버전을 보지 않고, 이미 실은 상자면 그대로 답합니다. */
  async function loadBox(
    ctx: Context,
    id: string,
    deliveryId: string,
    no: number,
  ): Promise<MutationResult> {
    const trip = await mustGet('trips', id, '운송편');
    const delivery = await mustGet('deliveries', deliveryId, '배송');
    const load$ = trip.loads.find((item) => item.deliveryId === deliveryId);
    if (!load$) throw invalidState(`${delivery.code}은(는) 이 운송편에 없습니다.`);
    if (trip.departedAt) throw invalidState('이미 출발한 운송편입니다.');
    if (!Number.isInteger(no) || no < 1 || no > delivery.boxes)
      throw new HttpError(400, 'VALIDATION', `이 배송은 상자가 ${delivery.boxes}개입니다.`);
    if (load$.loaded.includes(no))
      return { body: trip, etag: trip.version, ops: [], topics: [], activity: [] };
    const next = touch(
      {
        ...trip,
        loads: trip.loads.map((item) =>
          item === load$ ? { ...item, loaded: [...item.loaded, no].sort((a, b) => a - b) } : item,
        ),
      },
      ctx.user,
    );
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'trips', put: next }],
      topics: ['trips', `trips/${id}`],
      // 상자마다 남기면 활동 기록이 상차로 가득 차서, 출발할 때 한 번만 남깁니다.
      activity: [],
    };
  }

  async function depart(ctx: Context, id: string): Promise<MutationResult> {
    const trip = await mustGet('trips', id, '운송편');
    const deliveries = await load.deliveries();
    await requireVersion(ctx, trip, () => Promise.resolve(tripView(trip, deliveries)));
    if (trip.departedAt) throw invalidState('이미 출발한 운송편입니다.');
    const view = tripView(trip, deliveries);
    const { loaded, total } = tripProgress(view);
    if (total === 0) throw invalidState('실을 상자가 없습니다.');
    if (loaded < total) throw invalidState(`아직 상자 ${total - loaded}개를 싣지 않았습니다.`);
    const at = now().toISOString();
    const next = touch({ ...trip, departedAt: at }, ctx.user);
    const ops: WriteOp[] = [{ store: 'trips', put: next }];
    const note = `${tripTitle(trip)}에 실려 출발`;
    for (const { deliveryId } of view.loads) {
      const delivery = deliveries.find((item) => item.id === deliveryId)!;
      // 그사이 관리자가 상태를 바꾼 배송(취소 등)은 그대로 둡니다.
      if (delivery.stage !== 'ready') continue;
      const moved = { ...delivery, stage: 'collected' as const };
      ops.push({
        store: 'deliveries',
        put: touch(
          { ...moved, events: [...delivery.events, eventOf(moved, note, at, ctx)] },
          ctx.user,
        ),
      });
    }
    return {
      body: next,
      etag: next.version,
      ops,
      topics: [
        'trips',
        `trips/${id}`,
        'deliveries',
        ...view.loads.map((item) => `deliveries/${item.deliveryId}`),
      ],
      activity: [
        {
          kind: 'delivery.departed',
          message: `${ctx.user.name}님이 상자 ${total}개를 실은 ${tripTitle(trip)}을(를) 출발시켰습니다.`,
          target: '/deliveries/trips',
        },
      ],
    };
  }

  async function removeTrip(ctx: Context, id: string): Promise<MutationResult> {
    const trip = await mustGet('trips', id, '운송편');
    await requireVersion(ctx, trip, () => Promise.resolve(trip));
    if (trip.departedAt) throw invalidState('출발한 운송편은 지울 수 없습니다.');
    return {
      status: 204,
      body: null,
      ops: [{ store: 'trips', delete: id }],
      topics: ['trips', `trips/${id}`],
      activity: [
        {
          kind: 'delivery.trip',
          message: `${ctx.user.name}님이 ${tripTitle(trip)}의 배정을 지웠습니다.`,
          target: '/deliveries/trips',
        },
      ],
    };
  }

  return [
    [
      'GET',
      '/api/packs',
      async (ctx) => {
        const deliveryId = ctx.query.get('deliveryId');
        // 배송을 지정하지 않으면 아직 다 담지 않은 포장만, 먼저 만든 것부터 줍니다.
        const packs = (await load.packs())
          .filter((pack) => (deliveryId ? pack.deliveryId === deliveryId : !isPacked(pack)))
          .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        return json(200, { items: await packViews(packs) });
      },
    ],
    [
      'POST',
      '/api/packs/:id/boxes/:no/close',
      (ctx, { id, no }) => mutate(ctx, `pack:${id}:${no}`, () => closeBox(ctx, id!, Number(no))),
    ],
    [
      'GET',
      '/api/trips',
      async () => {
        const [trips, deliveries] = await Promise.all([load.trips(), load.deliveries()]);
        // 떠날 편을 출발 차례로 앞에, 떠난 편을 최근부터 뒤에 둡니다.
        const open = trips.filter((trip) => !trip.departedAt);
        const gone = trips.filter((trip) => trip.departedAt);
        open.sort((a, b) => a.departAt.localeCompare(b.departAt));
        gone.sort((a, b) => b.departedAt!.localeCompare(a.departedAt!));
        return json(200, { items: [...open, ...gone].map((trip) => tripView(trip, deliveries)) });
      },
    ],
    ['POST', '/api/trips', (ctx) => mutate(ctx, 'trips', () => createTrip(ctx))],
    [
      'PUT',
      '/api/trips/:id/loads/:deliveryId/:no',
      (ctx, { id, deliveryId, no }) =>
        mutate(ctx, `load:${id}:${deliveryId}:${no}`, () =>
          loadBox(ctx, id!, deliveryId!, Number(no)),
        ),
    ],
    [
      'POST',
      '/api/trips/:id/depart',
      (ctx, { id }) => mutate(ctx, `depart:${id}`, () => depart(ctx, id!)),
    ],
    [
      'DELETE',
      '/api/trips/:id',
      (ctx, { id }) => mutate(ctx, `trip-delete:${id}`, () => removeTrip(ctx, id!)),
    ],
  ];
}
