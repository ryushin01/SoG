/** 데모 포장과 운송편. 배송 시드(seed-deliveries.ts)의 출고 대기 건을 받는 곳 이름으로 찾아 잇습니다. */
import type { Delivery, PackJob, Sku, Trip } from '@sog/domain';
import { packedKg, planBoxes } from '@sog/domain/shipping';

const MINUTE = 60_000;
const ago = (minutes: number) => `@n${-Math.round(minutes * MINUTE)}`;
const WRITER = 'u-park';

/** 받는 곳, 몇 분 전에 만들었는지, 품목 코드와 수량, 이미 닫은 상자 수 */
const PACKS: [string, number, [code: string, qty: number][], number][] = [
  [
    '로스앤젤레스 공구점',
    90,
    [
      ['SOG-10201', 12],
      ['SOG-10222', 8],
      ['SOG-10229', 4],
    ],
    1,
  ],
  [
    '부산 조명 상회',
    60,
    [
      ['SOG-10264', 10],
      ['SOG-10229', 2],
    ],
    0,
  ],
  [
    '싱가포르 작업복점',
    30,
    [
      ['SOG-10383', 6],
      ['SOG-10397', 12],
    ],
    0,
  ],
];

/** 배송의 상자 수를 나눈 상자에 맞춥니다(넘겨받은 배송을 고침). */
export function seedPacks(deliveries: Delivery[], skus: Sku[]): PackJob[] {
  return PACKS.map(([recipient, minutes, goods, closed], index) => {
    const delivery = deliveries.find((item) => item.recipient === recipient)!;
    const lines = goods.map(([code, qty]) => ({
      skuId: skus.find((sku) => sku.code === code)!.id,
      qty,
    }));
    const skuOf = (id: string) => skus.find((sku) => sku.id === id)!;
    const boxes = planBoxes(lines, skuOf).map((box) =>
      box.no > closed
        ? box
        : {
            ...box,
            weightKg: packedKg(
              box.lines.map((line) => ({ sku: skuOf(line.skuId), qty: line.qty })),
              box.size,
            ),
            closedAt: ago(minutes / 2),
            closedBy: 'u-lee',
          },
    );
    delivery.boxes = boxes.length;
    return {
      id: `ob-00${index + 50}`,
      code: `OB-{ym@n${-minutes * MINUTE}}-00${index + 50}`,
      deliveryId: delivery.id,
      orderId: null,
      boxes,
      createdAt: ago(minutes),
      createdBy: WRITER,
      version: 1 + closed,
      updatedAt: ago(closed ? minutes / 2 : minutes),
      updatedBy: closed ? 'u-lee' : WRITER,
    };
  });
}

/** 가는 곳, 차량, 상차문, 몇 분 뒤 출발, 실을 배송과 실은 상자 수 */
const TRIPS: [string, string, number, number, [recipient: string, loaded: number][]][] = [
  [
    '인천',
    '11톤 트럭',
    3,
    140,
    [
      ['방콕 호텔 설비', 24],
      ['두바이 면세 창고', 7],
    ],
  ],
  ['광주', '5톤 트럭', 5, 200, [['광주 전기 재료', 0]]],
];

export function seedTrips(deliveries: Delivery[]): Trip[] {
  return TRIPS.map(([bound, vehicle, dock, minutes, loads], index) => ({
    id: `tr-000${index + 1}`,
    code: `TR-{ym@n${-100 * MINUTE}}-000${index + 1}`,
    bound,
    vehicle,
    dock,
    departAt: ago(-minutes),
    loads: loads.map(([recipient, count]) => ({
      deliveryId: deliveries.find((item) => item.recipient === recipient)!.id,
      loaded: Array.from({ length: count }, (_, i) => i + 1),
    })),
    departedAt: null,
    createdAt: ago(100),
    createdBy: WRITER,
    version: 1,
    updatedAt: ago(20),
    updatedBy: WRITER,
  }));
}
