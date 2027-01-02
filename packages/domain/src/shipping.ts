/** 포장과 상차 규칙. 상자 나누기, 무게, 상자 송장 읽기, 실은 수를 정합니다. */
import type { BoxSize, PackBox, PackLine, PackView, TripView } from './shipping-types';
import type { Sku } from './types';

interface SizeInfo {
  label: string;
  /** 가로×세로×높이(mm) */
  mm: readonly [number, number, number];
  /** 빈 상자와 완충재의 무게(kg) */
  tareKg: number;
}

export const BOX_SIZES = ['small', 'medium', 'large'] as const satisfies readonly BoxSize[];
export const BOX_SIZE: Record<BoxSize, SizeInfo> = {
  small: { label: '소형', mm: [300, 200, 150], tareKg: 0.2 },
  medium: { label: '중형', mm: [400, 300, 250], tareKg: 0.4 },
  large: { label: '대형', mm: [600, 500, 450], tareKg: 0.9 },
};

export const sizeText = (size: BoxSize) => `${BOX_SIZE[size].label} ${BOX_SIZE[size].mm.join('×')}`;

/** 상자 하나에 담는 물건의 무게 한도(kg). 한 사람이 들 수 있게 정합니다. */
const MAX_KG = 20;
/** 완충재가 들어갈 자리를 남기고 쓰는 부피 비율 */
const FILL = 0.85;

const volume = ([a, b, c]: readonly [number, number, number]) => a * b * c;
const room = (size: BoxSize) => volume(BOX_SIZE[size].mm) * FILL;

type Measured = Pick<Sku, 'id' | 'weight' | 'dimensions'>;

/** 물건을 차례대로 담아 부피나 무게가 넘치면 다음 상자로 넘깁니다. 상자는 담은 만큼 가장 작은 것을 고릅니다. */
export function planBoxes(
  lines: readonly PackLine[],
  skuOf: (id: string) => Measured | undefined,
): PackBox[] {
  const boxes: { lines: PackLine[]; volume: number; grams: number }[] = [];
  for (const { skuId, qty } of lines) {
    const sku = skuOf(skuId);
    const each = { volume: sku ? volume(sku.dimensions) : 0, grams: sku?.weight ?? 0 };
    for (let i = 0; i < qty; i++) {
      let box = boxes.at(-1);
      // 한 개가 상자보다 커도 혼자서는 담습니다.
      if (
        !box ||
        box.volume + each.volume > room('large') ||
        box.grams + each.grams > MAX_KG * 1000
      ) {
        box = { lines: [], volume: 0, grams: 0 };
        boxes.push(box);
      }
      const line = box.lines.find((item) => item.skuId === skuId);
      if (line) line.qty++;
      else box.lines.push({ skuId, qty: 1 });
      box.volume += each.volume;
      box.grams += each.grams;
    }
  }
  return boxes.map((box, index) => ({
    no: index + 1,
    lines: box.lines,
    size: BOX_SIZES.find((size) => box.volume <= room(size)) ?? 'large',
    weightKg: 0,
    closedAt: null,
    closedBy: null,
  }));
}

/** 담은 물건과 상자의 무게(kg, 소수 첫째 자리) */
export function packedKg(
  lines: readonly { sku: Pick<Sku, 'weight'>; qty: number }[],
  size: BoxSize,
): number {
  const grams = lines.reduce((sum, line) => sum + line.sku.weight * line.qty, 0);
  return Math.round(grams / 100 + BOX_SIZE[size].tareKg * 10) / 10;
}

export const isPacked = (pack: { boxes: readonly { closedAt: string | null }[] }) =>
  pack.boxes.every((box) => box.closedAt !== null);

/** 물건 바코드나 품목 코드로 상자의 줄을 찾습니다. */
export function findLine(box: PackView['boxes'][number], scanned: string) {
  const code = scanned.trim().toUpperCase();
  return box.lines.find(({ sku }) => sku.barcode === code || sku.code.toUpperCase() === code);
}

/** 상자마다 붙이는 송장의 글자. 바코드에도 그대로 넣습니다. */
export const boxLabel = (code: string, no: number) => `${code}/${no}`;

export function parseBoxLabel(text: string): { code: string; no: number } | null {
  const match = /^(SH-\d{4}-\d{4})\s*\/\s*(\d{1,4})$/.exec(text.trim().toUpperCase());
  return match ? { code: match[1]!, no: Number(match[2]) } : null;
}

export const tripTitle = (trip: { bound: string; vehicle: string }) =>
  `${trip.bound}행 ${trip.vehicle}`;

/** 실은 상자와 실을 상자. 상자 수가 줄었으면 없어진 번호는 세지 않습니다. */
export function tripProgress(trip: Pick<TripView, 'loads'>): { loaded: number; total: number } {
  const count = (load: TripView['loads'][number]) =>
    load.loaded.filter((no) => no <= load.boxes).length;
  return {
    loaded: trip.loads.reduce((sum, load) => sum + count(load), 0),
    total: trip.loads.reduce((sum, load) => sum + load.boxes, 0),
  };
}

export type ScanResult =
  { ok: true; deliveryId: string; no: number } | { ok: false; message: string; label: string };

/** 찍은 송장이 이 운송편에 실을 상자인지 봅니다. 다른 편의 상자면 어느 문으로 옮길지 알려 줍니다. */
export function checkBox(text: string, trip: TripView, others: readonly TripView[]): ScanResult {
  const box = parseBoxLabel(text);
  const fail = (message: string): ScanResult => ({ ok: false, message, label: text.trim() });
  if (!box) return fail('상자 송장이 아닙니다. 송장의 바코드를 찍어 주세요.');
  const label = `${box.code} / ${box.no}`;
  const load = trip.loads.find((item) => item.code === box.code);
  if (!load) {
    const other = others.find((item) => item.loads.some(({ code }) => code === box.code));
    return {
      ok: false,
      label,
      message: other
        ? `이 상자는 ${other.bound}행입니다. ${other.dock}번 상차문으로 옮기세요.`
        : '이 운송편에 실을 상자가 아닙니다.',
    };
  }
  if (box.no < 1 || box.no > load.boxes)
    return { ok: false, label, message: `이 배송은 상자가 ${load.boxes}개입니다.` };
  if (load.loaded.includes(box.no)) return { ok: false, label, message: '이미 실은 상자입니다.' };
  return { ok: true, deliveryId: load.deliveryId, no: box.no };
}
