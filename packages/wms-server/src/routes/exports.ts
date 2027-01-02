/** 수출 서류와 통관: 목록과 지표, 서류 내용, 품목 고치기, 서류 만들기, 수출 신고 */
import type {
  Delivery,
  ExportDocKind,
  ExportFile,
  ExportList,
  ExportRow,
  ExportView,
  PackJob,
  Sku,
} from '@sog/domain';
import { cityOf } from '@sog/domain/deliveries';
import {
  byCustomsOrder,
  customsState,
  docProblem,
  EXPORT_DOC_LABEL,
  EXPORT_DOCS,
  exportGoods,
  onCustomsBoard,
} from '@sog/domain/exports';
import { exportGoodsRequestSchema } from '@sog/domain/requests';
import { isPacked } from '@sog/domain/shipping';
import { json, parseBody } from '../core/http';
import type { Mutate } from '../core/mutate';
import type { ServerScope } from '../core/scope';
import { HttpError, type Context, type MutationResult, type Route } from '../core/types';
import type { WriteOp } from '../idb';

const invalidState = (message: string) => new HttpError(409, 'INVALID_STATE', message);
/** 가상의 세관이 신고를 받아들이는 데 걸리는 시간 */
const ACCEPT_MS = 10 * 60_000;
const DAY = 86_400_000;
const KST = 9 * 3_600_000;
const dayOf = (time: number) => Math.floor((time + KST) / DAY);
const readyCount = (file: ExportFile) => EXPORT_DOCS.filter((kind) => file.docs[kind]).length;

export function exportRoutes(scope: ServerScope, mutate: Mutate): Route[] {
  const { db, load, mustGet, now, requireVersion, touch } = scope;
  const topics = (id: string) => ['exports', `exports/${id}`];

  /** 아직 저장하지 않은 서류는 포장과 배송 내용으로 채운 초안(버전 0)입니다. */
  function draft(delivery: Delivery, pack: PackJob | undefined, skus: readonly Sku[]): ExportFile {
    return {
      id: `ex-${delivery.id}`,
      deliveryId: delivery.id,
      goods: exportGoods(delivery, pack, skus),
      docs: { invoice: null, packing: null, origin: null },
      declarationNo: null,
      declaredAt: null,
      acceptedAt: null,
      log: [],
      version: 0,
      updatedAt: delivery.updatedAt,
      updatedBy: delivery.updatedBy,
    };
  }

  async function open(id: string) {
    const delivery = await mustGet('deliveries', id, '배송');
    if (cityOf(delivery.destination)?.domestic)
      throw invalidState('국내 배송에는 수출 서류가 없습니다.');
    const [saved, packs, skus] = await Promise.all([
      db.get('exports', `ex-${id}`),
      load.packs(),
      load.skus(),
    ]);
    const pack = packs.find((item) => item.deliveryId === id);
    return { delivery, pack, skus, file: saved ?? draft(delivery, pack, skus) };
  }

  async function view(id: string): Promise<ExportView> {
    const { delivery, file, pack, skus } = await open(id);
    const skuOf = new Map(skus.map((sku) => [sku.id, sku]));
    return {
      ...file,
      code: delivery.code,
      recipient: delivery.recipient,
      city: cityOf(delivery.destination)?.name ?? delivery.destination,
      state: customsState(delivery, file, now()),
      boxCount: delivery.boxes,
      weightKg: delivery.weightKg,
      packing: pack !== undefined && !isPacked(pack),
      boxes: (pack?.boxes ?? []).map((box) => ({
        ...box,
        lines: box.lines.flatMap(({ skuId, qty }) => {
          const sku = skuOf.get(skuId);
          if (!sku) return [];
          const { id: key, code, barcode, name, unit, weight } = sku;
          return [{ sku: { id: key, code, barcode, name, unit, weight }, qty }];
        }),
      })),
    };
  }

  function saved(
    ctx: Context,
    delivery: Delivery,
    file: ExportFile,
    text: string,
    extra: { ops?: WriteOp[]; topics?: string[] } = {},
  ): MutationResult {
    const entry = { text, at: now().toISOString(), by: ctx.user.id };
    const next = touch({ ...file, log: [...file.log, entry] }, ctx.user);
    return {
      body: next,
      etag: next.version,
      ops: [{ store: 'exports', put: next }, ...(extra.ops ?? [])],
      topics: [...topics(delivery.id), ...(extra.topics ?? [])],
      activity: [
        {
          kind: 'delivery.export',
          message: `${ctx.user.name}님 · ${delivery.recipient} ${delivery.code}: ${text}`,
          target: `/deliveries/${delivery.id}/export`,
        },
      ],
    };
  }

  async function editable(ctx: Context, id: string) {
    const opened = await open(id);
    await requireVersion(ctx, opened.file, () => view(id));
    return { ...opened, state: customsState(opened.delivery, opened.file, now()) };
  }

  async function editGoods(ctx: Context, id: string): Promise<MutationResult> {
    const { delivery, file, state } = await editable(ctx, id);
    const { goods } = parseBody(exportGoodsRequestSchema(), ctx.body);
    if (state !== 'preparing' && state !== 'held')
      throw invalidState('신고한 뒤에는 품목 정보를 고칠 수 없습니다.');
    // 내용이 바뀌었으므로 이미 만든 서류는 다시 만들게 합니다.
    const docs = { invoice: null, packing: null, origin: null };
    return saved(ctx, delivery, { ...file, goods, docs }, '품목 정보를 고쳤습니다.');
  }

  async function makeDoc(ctx: Context, id: string, kind: ExportDocKind): Promise<MutationResult> {
    const { delivery, file, pack, state } = await editable(ctx, id);
    if (state !== 'preparing' && state !== 'held')
      throw invalidState('신고한 뒤에는 서류를 다시 만들 수 없습니다.');
    if (pack && !isPacked(pack))
      throw invalidState('포장을 마치면 실제 수량과 무게로 서류를 만들 수 있습니다.');
    const problem = docProblem(kind, file.goods);
    if (problem) throw new HttpError(400, 'VALIDATION', problem);
    const at = now().toISOString();
    const next = { ...file, docs: { ...file.docs, [kind]: at } };
    const label = EXPORT_DOC_LABEL[kind];
    // 통관이 보류된 배송은 모자란 서류를 다시 내면 통관이 이어집니다.
    if (state === 'held' && readyCount(next) === EXPORT_DOCS.length) {
      const moved = { ...delivery, issue: null };
      const event = {
        stage: moved.stage,
        issue: null,
        place: delivery.events.at(-1)?.place ?? '',
        note: `${label}을 다시 내 통관을 이어 갑니다.`,
        at,
        by: ctx.user.id,
      };
      const put = touch({ ...moved, events: [...delivery.events, event] }, ctx.user);
      return saved(ctx, delivery, next, `${label}을 다시 냈습니다.`, {
        ops: [{ store: 'deliveries', put }],
        topics: ['deliveries', `deliveries/${id}`],
      });
    }
    return saved(ctx, delivery, next, `${label} 준비를 마쳤습니다.`);
  }

  async function declare(ctx: Context, id: string): Promise<MutationResult> {
    const { delivery, file, state } = await editable(ctx, id);
    if (state !== 'preparing') throw invalidState('이미 신고한 배송입니다.');
    const missing = EXPORT_DOCS.filter((kind) => !file.docs[kind]);
    if (missing.length > 0)
      throw invalidState(
        `${missing.map((kind) => EXPORT_DOC_LABEL[kind]).join(', ')}이(가) 아직 없습니다.`,
      );
    const at = now();
    const year = at.toISOString().slice(2, 4);
    const used = (await load.exports()).map((item) => Number(item.declarationNo?.slice(-6)) || 0);
    const declarationNo = `EX-${year}-${String(Math.max(0, ...used) + 1).padStart(6, '0')}`;
    return saved(
      ctx,
      delivery,
      {
        ...file,
        declarationNo,
        declaredAt: at.toISOString(),
        acceptedAt: new Date(at.getTime() + ACCEPT_MS).toISOString(),
      },
      `수출을 신고했습니다(${declarationNo}).`,
    );
  }

  async function list(): Promise<ExportList> {
    const [deliveries, files, packs, skus, trips] = await Promise.all([
      load.deliveries(),
      load.exports(),
      load.packs(),
      load.skus(),
      load.trips(),
    ]);
    const at = now();
    const leaving = new Set(
      trips
        .filter((t) => !t.departedAt && dayOf(Date.parse(t.departAt)) === dayOf(at.getTime()))
        .flatMap((trip) => trip.loads.map((item) => item.deliveryId)),
    );
    const all = deliveries
      .filter((delivery) => cityOf(delivery.destination)?.domestic !== true)
      .map((delivery) => {
        const file =
          files.find((item) => item.deliveryId === delivery.id) ??
          draft(
            delivery,
            packs.find((item) => item.deliveryId === delivery.id),
            skus,
          );
        const row: ExportRow = {
          deliveryId: delivery.id,
          code: delivery.code,
          recipient: delivery.recipient,
          city: cityOf(delivery.destination)?.name ?? delivery.destination,
          state: customsState(delivery, file, at),
          ready: readyCount(file),
          missing: EXPORT_DOCS.find((kind) => !file.docs[kind]) ?? null,
          declarationNo: file.declarationNo,
        };
        const since = delivery.events.findLast((event) => event.stage === 'customs')?.at;
        return { row, since };
      });
    const of = (state: ExportRow['state']) => all.filter(({ row }) => row.state === state);
    const took = files.flatMap((file) =>
      file.declaredAt && file.acceptedAt
        ? [Date.parse(file.acceptedAt) - Date.parse(file.declaredAt)]
        : [],
    );
    return {
      items: all
        .map(({ row }) => row)
        .filter((row) => onCustomsBoard(row.state))
        .sort(byCustomsOrder),
      summary: {
        preparing: of('preparing').length,
        leavingToday: of('preparing').filter(({ row }) => leaving.has(row.deliveryId)).length,
        declared: of('declared').length,
        acceptMs: took.length ? took.reduce((a, b) => a + b, 0) / took.length : null,
        customs: of('customs').length,
        oldestMs: Math.max(
          0,
          ...of('customs').map(({ since }) => (since ? at.getTime() - Date.parse(since) : 0)),
        ),
        held: of('held').length,
        heldName: of('held')[0]?.row.recipient ?? null,
      },
    };
  }

  return [
    ['GET', '/api/exports', async () => json(200, await list())],
    [
      'GET',
      '/api/exports/:id',
      async (_ctx, { id }) => {
        const body = await view(id!);
        return json(200, body, body.version);
      },
    ],
    [
      'PUT',
      '/api/exports/:id/goods',
      (ctx, { id }) => mutate(ctx, `export-goods:${id}`, () => editGoods(ctx, id!)),
    ],
    [
      'POST',
      '/api/exports/:id/docs/:kind',
      (ctx, { id, kind }) => {
        const doc = EXPORT_DOCS.find((item) => item === kind);
        if (!doc) throw new HttpError(404, 'NOT_FOUND', '없는 서류입니다.');
        return mutate(ctx, `export-doc:${id}:${doc}`, () => makeDoc(ctx, id!, doc));
      },
    ],
    [
      'POST',
      '/api/exports/:id/declare',
      (ctx, { id }) => mutate(ctx, `export-declare:${id}`, () => declare(ctx, id!)),
    ],
  ];
}
