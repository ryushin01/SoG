/**
 * 요청 본문 스키마(zod/mini). 업무 서버가 본문을 확인하고, 맞지 않으면 400과 첫 문구로 답합니다(`parseBody`).
 * 문구는 화면이 보여 주는 서버 오류 문구와 같습니다. 앱 첫 화면 묶음에 들어가지 않도록 `@sog/domain/requests`로만
 * 가져옵니다(도메인 index에서 내보내지 않음). 스키마는 처음 부를 때 만들고, 타입은 api.ts의 인터페이스가 기준입니다.
 */
import * as z from 'zod/mini';
import type {
  AdjustRequest,
  CreateCountRequest,
  CreateOrderRequest,
  LiveHere,
  LiveRequest,
  LoginRequest,
  MovementRequest,
  PickRequest,
  PresenceLeaveRequest,
  SkuPatch,
  SubmitCountLineRequest,
} from './api';
import { cityOf, DELIVERY_ISSUES, DELIVERY_STAGES } from './deliveries';
import type { CreateDeliveryRequest, DeliveryPatch } from './delivery-types';
import type { ExportGoodsRequest } from './export-types';
import type { CreateReturnRequest, InspectReturnRequest } from './return-types';
import { RETURN_REASONS } from './returns';
import type { Schema } from './schemas';
import { BOX_SIZES } from './shipping';
import type { CloseBoxRequest, CreateTripRequest } from './shipping-types';
import type { CreateTransferRequest, ReceiveTransferRequest } from './transfer-types';
import { WAREHOUSES } from './transfers';
import type { ZoneCode } from './types';

/** 수량·금액 같은 정수 입력의 상한 */
export const MAX_INT_INPUT = 1_000_000;

/** 구역 코드(기준 정보의 구역과 같은 목록) */
export const ZONE_CODES = ['A', 'B', 'C', 'D', 'E', 'F'] as const satisfies readonly ZoneCode[];

/** 정수 입력. 0을 허용하지 않으면 1 이상입니다. */
export function intInput(label: string, allowZero = false) {
  const message = `${label}은(는) ${allowZero ? '0 이상' : '1 이상'}의 정수여야 합니다.`;
  return z
    .int({ error: message })
    .check(
      z.gte(allowZero ? 0 : 1, { error: message }),
      z.lte(MAX_INT_INPUT, { error: `${label}이(가) 너무 큽니다.` }),
    );
}

/** 글자 입력. 앞뒤 공백을 지운 뒤 비었거나 길면 거절합니다. */
export function textInput(label: string, max: number) {
  const empty = `${label}을(를) 입력해 주세요.`;
  return z
    .string({ error: empty })
    .check(
      z.trim(),
      z.minLength(1, { error: empty }),
      z.maxLength(max, { error: `${label}은(는) ${max}자 이내로 입력해 주세요.` }),
    );
}

/** 비워도 되는 글자 입력(보내지 않으면 undefined) */
export function optionalText(label: string, max: number) {
  return z.optional(
    z
      .string({ error: `${label}은(는) 글자로 입력해 주세요.` })
      .check(
        z.trim(),
        z.maxLength(max, { error: `${label}은(는) ${max}자 이내로 입력해 주세요.` }),
      ),
  );
}

/** 목록에서 고르는 값(ID). 비었으면 안내 문구로 거절합니다. */
function choice(message: string) {
  return z.string({ error: message }).check(z.minLength(1, { error: message }));
}

/** 날짜·시각(ISO 문자열 등 Date가 읽을 수 있는 값) */
function dateInput(message: string) {
  return z
    .string({ error: message })
    .check(z.refine((value) => !Number.isNaN(Date.parse(value)), { error: message }));
}

// ---------- 요청 본문 ----------

let loginRequest: Schema<LoginRequest> | undefined;
export function loginRequestSchema(): Schema<LoginRequest> {
  return (loginRequest ??= z.object({ userId: z.string(), password: z.string() }));
}

let skuPatch: Schema<SkuPatch> | undefined;
export function skuPatchSchema(): Schema<SkuPatch> {
  return (skuPatch ??= z.object({
    name: z.optional(textInput('품목명', 60)),
    safetyStock: z.optional(intInput('안전 재고', true)),
    unitCost: z.optional(intInput('단가', true)),
    description: optionalText('설명', 500),
  }));
}

let adjustRequest: Schema<AdjustRequest> | undefined;
export function adjustRequestSchema(): Schema<AdjustRequest> {
  return (adjustRequest ??= z.object({
    onHand: intInput('수량', true),
    reason: textInput('조정 사유', 100),
  }));
}

let movementRequest: Schema<MovementRequest> | undefined;
export function movementRequestSchema(): Schema<MovementRequest> {
  if (movementRequest) return movementRequest;
  const skuId = choice('품목을 선택해 주세요.');
  const location = choice('로케이션을 선택해 주세요.');
  const qty = intInput('수량');
  const reason = textInput('사유', 100);
  return (movementRequest = z.discriminatedUnion(
    'type',
    [
      z.object({
        type: z.literal('receipt'),
        skuId,
        toLocationId: location,
        qty,
        reason,
        ref: optionalText('참조 번호', 40),
      }),
      z.object({
        type: z.literal('shipment'),
        skuId,
        fromLocationId: location,
        qty,
        reason,
        ref: optionalText('참조 번호', 40),
      }),
      z.object({
        type: z.literal('transfer'),
        skuId,
        fromLocationId: location,
        toLocationId: location,
        qty,
        reason,
      }),
    ],
    { error: '이동 유형을 선택해 주세요.' },
  ));
}

let createCountRequest: Schema<CreateCountRequest> | undefined;
/** 키 순서는 서버가 확인하던 순서(작업 이름 → 구역 → 담당자 → 마감)라 첫 문구가 같습니다. */
export function createCountRequestSchema(): Schema<CreateCountRequest> {
  const outside = '고른 구역 안의 로케이션만 실사할 수 있습니다.';
  return (createCountRequest ??= z.object({
    title: textInput('작업 이름', 60),
    zone: z.enum(ZONE_CODES, { error: '구역을 선택해 주세요.' }),
    assigneeId: choice('담당 작업자를 선택해 주세요.'),
    dueAt: dateInput('마감일을 입력해 주세요.'),
    locationIds: z.optional(z.array(z.string({ error: outside }), { error: outside })),
    blind: z._default(z.boolean({ error: '블라인드 실사 여부를 골라 주세요.' }), false),
  }));
}

let submitCountLineRequest: Schema<SubmitCountLineRequest> | undefined;
export function submitCountLineRequestSchema(): Schema<SubmitCountLineRequest> {
  return (submitCountLineRequest ??= z.object({
    countedQty: intInput('센 수량', true),
    note: optionalText('메모', 120),
  }));
}

let createOrderRequest: Schema<CreateOrderRequest> | undefined;
/** 줄마다의 수량은 품목 이름을 넣은 문구로 서버가 따로 확인합니다(예: "OPP 테이프 48mm 수량은…"). */
export function createOrderRequestSchema(): Schema<CreateOrderRequest> {
  return (createOrderRequest ??= z.object({
    customer: textInput('고객사', 40),
    assigneeId: choice('피킹 작업자를 선택해 주세요.'),
    dueAt: dateInput('출고 마감을 입력해 주세요.'),
    lines: z
      .array(
        z.object({
          skuId: choice('품목을 선택해 주세요.'),
          qty: z.number({ error: '수량을 입력해 주세요.' }),
        }),
        { error: '품목을 하나 이상 넣어 주세요.' },
      )
      .check(
        z.minLength(1, { error: '품목을 하나 이상 넣어 주세요.' }),
        z.maxLength(20, { error: '품목은 20개까지 넣을 수 있습니다.' }),
      ),
  }));
}

let pickRequest: Schema<PickRequest> | undefined;
export function pickRequestSchema(): Schema<PickRequest> {
  return (pickRequest ??= z.object({
    pickedQty: intInput('집은 수량', true),
    note: optionalText('메모', 100),
  }));
}

const city = (message: string) =>
  z.string({ error: message }).check(z.refine((id) => cityOf(id) !== null, { error: message }));

/** 등록과 수정이 함께 쓰는 배송 칸 */
const deliveryFields = () => ({
  recipient: textInput('받는 곳', 40),
  carrier: textInput('운송사', 30),
  destination: city('도착 도시를 선택해 주세요.'),
  via: z
    .array(city('경유지를 다시 선택해 주세요.'), { error: '경유지를 다시 선택해 주세요.' })
    .check(z.maxLength(2, { error: '경유지는 두 곳까지 넣을 수 있습니다.' })),
  contents: textInput('보내는 물건', 80),
  boxes: intInput('상자 수'),
  weightKg: intInput('무게'),
  eta: dateInput('도착 예정을 입력해 주세요.'),
});

let createReturnRequest: Schema<CreateReturnRequest> | undefined;
export function createReturnRequestSchema(): Schema<CreateReturnRequest> {
  return (createReturnRequest ??= z.object({
    sender: textInput('보낸 곳', 40),
    skuId: textInput('품목', 40),
    qty: intInput('수량'),
    reason: z.enum(RETURN_REASONS, { error: '까닭을 선택해 주세요.' }),
    place: textInput('지금 위치', 40),
    expectedAt: dateInput('들어올 날을 입력해 주세요.'),
  }));
}

let inspectReturnRequest: Schema<InspectReturnRequest> | undefined;
export function inspectReturnRequestSchema(): Schema<InspectReturnRequest> {
  return (inspectReturnRequest ??= z.object({
    restocked: intInput('재입고 수량', true),
    quarantined: intInput('격리 수량', true),
    discarded: intInput('폐기 수량', true),
    locationId: z.optional(z.nullable(z.string({ error: '로케이션을 다시 선택해 주세요.' }))),
    note: optionalText('메모', 120),
  }));
}

let createDeliveryRequest: Schema<CreateDeliveryRequest> | undefined;
export function createDeliveryRequestSchema(): Schema<CreateDeliveryRequest> {
  return (createDeliveryRequest ??= z.object({
    ...deliveryFields(),
    orderId: optionalText('출고 지시', 40),
  }));
}

let exportGoodsRequest: Schema<ExportGoodsRequest> | undefined;
export function exportGoodsRequestSchema(): Schema<ExportGoodsRequest> {
  const hs = '품목 분류는 8544.42처럼 여섯 자리로 적어 주세요.';
  return (exportGoodsRequest ??= z.object({
    goods: z
      .array(
        z.object({
          name: textInput('품목', 80),
          hs: z.string({ error: hs }).check(z.regex(/^\d{4}\.\d{2}$/, { error: hs })),
          origin: textInput('원산지', 30),
          qty: intInput('수량'),
          unitPrice: intInput('단가'),
        }),
        { error: '품목을 적어 주세요.' },
      )
      .check(z.minLength(1, { error: '품목을 적어 주세요.' })),
  }));
}

let createTransferRequest: Schema<CreateTransferRequest> | undefined;
export function createTransferRequestSchema(): Schema<CreateTransferRequest> {
  return (createTransferRequest ??= z.object({
    from: z.enum(WAREHOUSES, { error: '보내는 창고를 골라 주세요.' }),
    to: z.enum(WAREHOUSES, { error: '받는 창고를 골라 주세요.' }),
    eta: dateInput('도착 예정을 입력해 주세요.'),
    lines: z
      .array(z.object({ skuId: choice('품목을 선택해 주세요.'), qty: intInput('수량') }), {
        error: '옮길 품목을 골라 주세요.',
      })
      .check(z.minLength(1, { error: '옮길 품목을 골라 주세요.' })),
  }));
}

let receiveTransferRequest: Schema<ReceiveTransferRequest> | undefined;
export function receiveTransferRequestSchema(): Schema<ReceiveTransferRequest> {
  return (receiveTransferRequest ??= z.object({
    lines: z.array(z.object({ skuId: z.string(), received: intInput('받은 수량', true) }), {
      error: '받은 수량을 적어 주세요.',
    }),
    locationId: z.optional(z.nullable(z.string({ error: '로케이션을 다시 선택해 주세요.' }))),
    note: optionalText('메모', 120),
  }));
}

let closeBoxRequest: Schema<CloseBoxRequest> | undefined;
export function closeBoxRequestSchema(): Schema<CloseBoxRequest> {
  const message = '무게는 0.1kg부터 1,000kg까지 적어 주세요.';
  return (closeBoxRequest ??= z.object({
    size: z.enum(BOX_SIZES, { error: '상자를 골라 주세요.' }),
    weightKg: z
      .number({ error: message })
      .check(z.gte(0.1, { error: message }), z.lte(1000, { error: message })),
  }));
}

let createTripRequest: Schema<CreateTripRequest> | undefined;
export function createTripRequestSchema(): Schema<CreateTripRequest> {
  return (createTripRequest ??= z.object({
    bound: textInput('가는 곳', 20),
    vehicle: textInput('차량', 20),
    dock: intInput('상차문'),
    departAt: dateInput('출발 시각을 입력해 주세요.'),
    deliveryIds: z
      .array(z.string(), { error: '실을 배송을 골라 주세요.' })
      .check(z.minLength(1, { error: '실을 배송을 골라 주세요.' })),
  }));
}

let deliveryPatch: Schema<DeliveryPatch> | undefined;
export function deliveryPatchSchema(): Schema<DeliveryPatch> {
  return (deliveryPatch ??= z.partial(
    z.object({
      ...deliveryFields(),
      stage: z.enum(DELIVERY_STAGES, { error: '단계를 선택해 주세요.' }),
      issue: z.nullable(z.enum(DELIVERY_ISSUES, { error: '문제를 다시 선택해 주세요.' })),
      hop: intInput('닿은 경유지 수', true),
      note: z
        .string({ error: '메모는 글자로 입력해 주세요.' })
        .check(z.trim(), z.maxLength(120, { error: '메모는 120자 이내로 입력해 주세요.' })),
    }),
  ));
}

// ---------- 실시간 반영(tRPC) ----------

/** 앞뒤를 그대로 둔 글자. 길이 상한을 넘으면 거절합니다. */
function boundedText(min: number, max: number) {
  return z.string().check(z.minLength(min), z.maxLength(max));
}

let liveHere: z.ZodMiniType<LiveHere, LiveHere> | undefined;
/**
 * 접속 신호에 실을 탭의 위치. 탭 ID·자원이 없거나 길면 거절하고(신호를 남기지 않음), 앱 이름·설명이 맞지 않으면
 * 빈 글자로, 수정 중 여부는 true가 아니면 false로 봅니다. 설명은 120자까지만 남깁니다.
 */
export function liveHereSchema(): z.ZodMiniType<LiveHere, LiveHere> {
  return (liveHere ??= z.object({
    tabId: boundedText(1, 40),
    resource: boundedText(1, 120),
    app: z.catch(boundedText(0, 20), ''),
    editing: z.catch(z.boolean(), false),
    detail: z.pipe(
      z.catch(boundedText(0, 200), ''),
      z.transform((value: string) => value.slice(0, 120)),
    ),
  }));
}

let liveRequest: z.ZodMiniType<LiveRequest, LiveRequest> | undefined;
/**
 * 실시간 반영 한 번의 입력. 순번이 숫자(18자리까지)가 아니면 처음 연결로(null), 위치가 맞지 않으면 신호 없이(null)
 * 처리합니다. 순번은 SQL에 매개변수로만 넘깁니다.
 */
export function liveRequestSchema(): z.ZodMiniType<LiveRequest, LiveRequest> {
  return (liveRequest ??= z.object({
    after: z.catch(z.nullable(z.string().check(z.regex(/^\d{1,18}$/))), null),
    here: z.catch(z.nullable(liveHereSchema()), null),
  }));
}

let presenceLeave: z.ZodMiniType<PresenceLeaveRequest, PresenceLeaveRequest> | undefined;
export function presenceLeaveRequestSchema(): z.ZodMiniType<
  PresenceLeaveRequest,
  PresenceLeaveRequest
> {
  return (presenceLeave ??= z.object({ tabId: boundedText(1, 40) }));
}

// ---------- 데모 시드 ----------

/** 데모 시드가 채우는 저장소(업무 서버 저장소 중 meta·idempotency를 뺀 것) */
export const SEED_STORES = [
  'users',
  'locations',
  'skus',
  'stocks',
  'movements',
  'counts',
  'countLines',
  'orders',
  'deliveries',
  'returns',
  'packs',
  'transfers',
  'depotStocks',
  'exports',
  'trips',
  'history',
  'activity',
] as const;
export type SeedStore = (typeof SEED_STORES)[number];

/** 시드 파일의 문서 한 건. 시각은 `@n…`(지금 기준 ms)·`@d…`(오늘 0시(한국 시간) 기준 ms) 표시로 둡니다. */
export interface SeedRow {
  id: string;
  [field: string]: unknown;
}

/** 생성 스크립트(Faker)가 만든 데모 시드 파일(`packages/wms-server/seed/demo-seed.json`) */
export interface SeedTemplate {
  format: 1;
  seed: number;
  stores: Record<SeedStore, SeedRow[]>;
}

let seedTemplate: Schema<SeedTemplate> | undefined;
/** 데모 시드 파일. 브라우저는 네트워크로 받으므로 외부 입력으로 보고 모양을 확인합니다. */
export function seedTemplateSchema(): Schema<SeedTemplate> {
  if (seedTemplate) return seedTemplate;
  const rows = z.array(z.looseObject({ id: z.string() }));
  return (seedTemplate = z.object({
    format: z.literal(1),
    seed: z.number(),
    stores: z.object({
      users: rows,
      locations: rows,
      skus: rows,
      stocks: rows,
      movements: rows,
      counts: rows,
      countLines: rows,
      orders: rows,
      deliveries: rows,
      returns: rows,
      packs: rows,
      transfers: rows,
      depotStocks: rows,
      exports: rows,
      trips: rows,
      history: rows,
      activity: rows,
    }),
  }));
}
