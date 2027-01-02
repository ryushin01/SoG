/** 창고 사이 이동: 목록과 지표, 보낼 수 있는 품목, 만들기(바로 보냄), 받기 */
import {
  allocate,
  available,
  type DepotId,
  type DepotStock,
  type Movement,
  type StockLevel,
  type Transfer,
  type TransferRow,
  type WarehouseId,
  type WarehouseItem,
} from '@sog/domain';
import { createTransferRequestSchema, receiveTransferRequestSchema } from '@sog/domain/requests';
import {
  byTransferOrder,
  summarizeTransfers,
  transferGap,
  transferQty,
  transferReceived,
  transferState,
  WAREHOUSE_LABEL,
  WAREHOUSES,
} from '@sog/domain/transfers';
import { json, parseBody, row } from '../core/http';
import type { Mutate } from '../core/mutate';
import type { ServerScope } from '../core/scope';
import { HttpError, type Context, type MutationResult, type Route } from '../core/types';
import type { WriteOp } from '../idb';

const invalid = (message: string) => new HttpError(400, 'VALIDATION', message);
const depotKey = (depot: DepotId, skuId: string) => `${depot}:${skuId}`;

export function transferRoutes(scope: ServerScope, mutate: Mutate): Route[] {
  const { load, mustGet, newId, now, requireVersion, touch } = scope;

  const stockTopics = (transfer: Transfer) => [
    'transfers',
    `transfers/${transfer.id}`,
    'skus',
    'dashboard',
    ...transfer.lines.map((line) => `skus/${line.skuId}`),
  ];

  async function rows(): Promise<TransferRow[]> {
    const [transfers, skus] = await Promise.all([load.transfers(), load.skus()]);
    const skuOf = new Map(skus.map((sku) => [sku.id, sku]));
    return transfers
      .map((transfer) => ({
        ...transfer,
        state: transferState(transfer, now()),
        qty: transferQty(transfer.lines),
        received: transferReceived(transfer.lines),
        lines: transfer.lines.map((line) => ({
          ...line,
          name: skuOf.get(line.skuId)?.name ?? line.skuId,
          unit: skuOf.get(line.skuId)?.unit ?? 'EA',
        })),
      }))
      .sort(byTransferOrder);
  }

  async function itemsOf(warehouse: WarehouseId): Promise<WarehouseItem[]> {
    const free = new Map<string, number>();
    const add = (skuId: string, qty: number) => free.set(skuId, (free.get(skuId) ?? 0) + qty);
    if (warehouse === 'pyeongtaek')
      for (const stock of await load.stocks())
        add(stock.skuId, Math.max(0, available(stock.onHand, stock.reserved)));
    else
      for (const stock of await load.depotStocks())
        if (stock.depot === warehouse) add(stock.skuId, stock.onHand);
    return (await load.skus())
      .filter((sku) => (free.get(sku.id) ?? 0) > 0)
      .map(({ id, name, code, unit }) => ({ skuId: id, name, code, unit, free: free.get(id)! }));
  }

  const movement = (
    ctx: Context,
    code: string,
    part: Pick<Movement, 'type' | 'skuId' | 'fromLocationId' | 'toLocationId' | 'qty' | 'reason'>,
  ): WriteOp => ({
    store: 'movements',
    put: row<Movement>({
      ...part,
      id: newId('mv'),
      delta: 0,
      ref: code,
      at: now().toISOString(),
      by: ctx.user.id,
    }),
  });

  async function create(ctx: Context): Promise<MutationResult> {
    const request = parseBody(createTransferRequestSchema(), ctx.body);
    const { from, lines, to } = request;
    if (from === to) throw invalid('보내는 창고와 받는 창고가 같습니다.');
    if (new Set(lines.map((line) => line.skuId)).size !== lines.length)
      throw invalid('같은 품목이 두 번 들어 있습니다.');
    const at = now().toISOString();
    const last = Math.max(
      0,
      ...(await load.transfers()).map((item) => Number(item.code.slice(-4)) || 0),
    );
    const code = `TF-${at.slice(2, 4)}${at.slice(5, 7)}-${String(last + 1).padStart(4, '0')}`;
    const ops: WriteOp[] = [];
    const [stocks, depots] = await Promise.all([load.stocks(), load.depotStocks()]);
    for (const { qty, skuId } of lines) {
      const sku = await mustGet('skus', skuId, '품목');
      const short = (free: number) =>
        new HttpError(
          409,
          'INSUFFICIENT_STOCK',
          `${WAREHOUSE_LABEL[from]}에 ${sku.name}이(가) 모자랍니다(가용 ${free}${sku.unit}).`,
        );
      if (from === 'pyeongtaek') {
        // 출고 지시로 묶인 수량은 빼고, 가용 재고가 많은 로케이션부터 꺼냅니다.
        const mine = stocks.filter((stock) => stock.skuId === skuId);
        const picks = allocate(mine, qty);
        if (!picks)
          throw short(
            mine.reduce((sum, s) => sum + Math.max(0, available(s.onHand, s.reserved)), 0),
          );
        for (const pick of picks)
          ops.push(
            {
              store: 'stocks',
              put: touch({ ...pick.stock, onHand: pick.stock.onHand - pick.qty }, ctx.user),
            },
            movement(ctx, code, {
              type: 'shipment',
              skuId,
              fromLocationId: pick.stock.locationId,
              toLocationId: null,
              qty: pick.qty,
              reason: `${WAREHOUSE_LABEL[to]}(으)로 이동`,
            }),
          );
      } else {
        const stock = depots.find((item) => item.id === depotKey(from, skuId));
        if (!stock || stock.onHand < qty) throw short(stock?.onHand ?? 0);
        ops.push({
          store: 'depotStocks',
          put: touch({ ...stock, onHand: stock.onHand - qty }, ctx.user),
        });
      }
    }
    const transfer: Transfer = {
      id: newId('tf'),
      code,
      from,
      to,
      lines: lines.map((line) => ({ ...line, received: null })),
      eta: new Date(request.eta).toISOString(),
      receivedAt: null,
      receivedBy: null,
      note: '',
      createdAt: at,
      createdBy: ctx.user.id,
      version: 1,
      updatedAt: at,
      updatedBy: ctx.user.id,
    };
    return {
      status: 201,
      body: transfer,
      etag: transfer.version,
      ops: [{ store: 'transfers', put: transfer }, ...ops],
      topics: stockTopics(transfer),
      activity: [
        {
          kind: 'transfer.sent',
          message: `${ctx.user.name}님이 ${WAREHOUSE_LABEL[from]}에서 ${WAREHOUSE_LABEL[to]}(으)로 ${transferQty(transfer.lines)}개를 보냈습니다(${code}).`,
          target: '/transfers',
        },
      ],
    };
  }

  async function receive(ctx: Context, id: string): Promise<MutationResult> {
    const before = await mustGet('transfers', id, '이동');
    await requireVersion(ctx, before, () => Promise.resolve(before));
    if (before.receivedAt) throw new HttpError(409, 'INVALID_STATE', '이미 받은 이동입니다.');
    const request = parseBody(receiveTransferRequestSchema(), ctx.body);
    const got = new Map(request.lines.map((line) => [line.skuId, line.received]));
    const lines = before.lines.map((line) => {
      const received = got.get(line.skuId);
      if (received === undefined) throw invalid('모든 품목의 받은 수량을 적어 주세요.');
      return { ...line, received };
    });
    const at = now().toISOString();
    const ops: WriteOp[] = [];
    const base = { version: 1, updatedAt: at, updatedBy: ctx.user.id };
    const { to } = before;
    if (to === 'pyeongtaek') {
      const location = (await load.locations()).find((item) => item.id === request.locationId);
      if (!location) throw invalid('넣을 로케이션을 골라 주세요.');
      const stocks = await load.stocks();
      for (const { received, skuId } of lines) {
        if (received === 0) continue;
        const stock = stocks.find((s) => s.skuId === skuId && s.locationId === location.id);
        const put: StockLevel = stock
          ? touch({ ...stock, onHand: stock.onHand + received }, ctx.user)
          : {
              ...base,
              id: `st-${skuId}-${location.code}`,
              skuId,
              locationId: location.id,
              onHand: received,
              reserved: 0,
            };
        ops.push(
          { store: 'stocks', put },
          movement(ctx, before.code, {
            type: 'receipt',
            skuId,
            fromLocationId: null,
            toLocationId: location.id,
            qty: received,
            reason: `${WAREHOUSE_LABEL[before.from]}에서 이동`,
          }),
        );
      }
    } else {
      const depots = await load.depotStocks();
      for (const { received, skuId } of lines) {
        if (received === 0) continue;
        const key = depotKey(to, skuId);
        const stock = depots.find((item) => item.id === key);
        const put: DepotStock = stock
          ? touch({ ...stock, onHand: stock.onHand + received }, ctx.user)
          : { ...base, id: key, depot: to, skuId, onHand: received };
        ops.push({ store: 'depotStocks', put });
      }
    }
    const next = touch<Transfer>(
      { ...before, lines, receivedAt: at, receivedBy: ctx.user.id, note: request.note ?? '' },
      ctx.user,
    );
    const gap = transferGap(next);
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'transfers', put: next }, ...ops],
      topics: stockTopics(next),
      activity: [
        {
          kind: 'transfer.received',
          message: `${ctx.user.name}님이 ${WAREHOUSE_LABEL[to]}에서 ${next.code}을(를) 받았습니다(${transferReceived(lines)}개${gap === '-' ? '' : `, ${gap}`}).`,
          target: '/transfers',
        },
      ],
    };
  }

  return [
    [
      'GET',
      '/api/transfers',
      async () => {
        const items = await rows();
        return json(200, { items, summary: summarizeTransfers(items, now()) });
      },
    ],
    [
      'GET',
      '/api/warehouses/:id/items',
      async (_ctx, { id }) => {
        const warehouse = WAREHOUSES.find((item) => item === id);
        if (!warehouse) throw new HttpError(404, 'NOT_FOUND', '창고를 찾을 수 없습니다.');
        return json(200, { items: await itemsOf(warehouse) });
      },
    ],
    ['POST', '/api/transfers', (ctx) => mutate(ctx, 'transfers', () => create(ctx))],
    [
      'POST',
      '/api/transfers/:id/receive',
      (ctx, { id }) => mutate(ctx, `transfer-receive:${id}`, () => receive(ctx, id!)),
    ],
  ];
}
