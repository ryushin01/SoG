/**
 * 데모 배송. 서울에서 세계 주요 도시와 국내 도시로 나가는 배송을 적어 둡니다(거래처·운송사는 지어낸 이름).
 * 다른 시드의 난수 차례를 건드리지 않도록 난수 없이 표로 둡니다. 시각은 초기화한 때를 기준으로 한 시간(h)입니다.
 */
import type { Delivery, DeliveryEvent, DeliveryIssue, DeliveryStage } from '@sog/domain';
import { type CityId, deliveryPlace } from '@sog/domain/deliveries';

interface Row {
  to: CityId;
  via?: CityId[];
  recipient: string;
  carrier: string;
  contents: string;
  boxes: number;
  kg: number;
  /** 등록한 때(몇 시간 전) */
  made: number;
  /** 지나온 단계와 그때(몇 시간 전), 메모 */
  log: [stage: DeliveryStage, ago: number, note?: string][];
  /** 도착 예정(몇 시간 뒤, 지났으면 음수)과 처음 예정보다 늦어진 시간 */
  eta: number;
  late?: number;
  issue?: DeliveryIssue;
  note?: string;
}

const AIR = '푸른하늘항공';
const AIR2 = '온누리항공';
const POLAR = '북극성항공';
const SEA = '한결해운';
const ROAD = '새벽길택배';

const ROWS: Row[] = [
  {
    to: 'rotterdam',
    via: ['dubai'],
    recipient: '네덜란드 유통 허브',
    carrier: AIR,
    contents: '산업용 USB-C 케이블 1m 외 3종',
    boxes: 48,
    kg: 612,
    made: 64,
    log: [
      ['collected', 50],
      ['in_transit', 45, 'PH 318편'],
      ['hub_arrived', 34, '환적을 기다립니다.'],
      ['hub_departed', 13, '연결편이 바뀌었습니다.'],
    ],
    eta: 18,
    late: 19,
    issue: 'delayed',
    note: '연결편이 바뀌어 늦어집니다.',
  },
  {
    to: 'newyork',
    via: ['losangeles'],
    recipient: '뉴욕 공구점',
    carrier: AIR,
    contents: '전동 드릴 비트 세트',
    boxes: 9,
    kg: 74,
    made: 96,
    log: [
      ['collected', 84],
      ['in_transit', 78],
      ['hub_arrived', 52],
      ['hub_departed', 20],
    ],
    eta: 51,
    late: 51,
    issue: 'delayed',
    note: '폭설로 내륙 편이 밀렸습니다.',
  },
  {
    to: 'busan',
    recipient: '부산 공구 상사',
    carrier: ROAD,
    contents: '절연 장갑 L',
    boxes: 3,
    kg: 18,
    made: 20,
    log: [
      ['collected', 9],
      ['in_transit', 6],
    ],
    eta: 3,
    late: 2,
    issue: 'delayed',
    note: '고속도로가 막힙니다.',
  },
  {
    to: 'london',
    recipient: '런던 편집 매장',
    carrier: AIR2,
    contents: '작업복 상의 L',
    boxes: 12,
    kg: 96,
    made: 90,
    log: [
      ['collected', 76],
      ['in_transit', 70],
      ['arrived', 40],
      ['customs', 36],
    ],
    eta: 30,
    late: 24,
    issue: 'customs_hold',
    note: '원산지 증명을 다시 내야 합니다.',
  },
  {
    to: 'mumbai',
    recipient: '뭄바이 전기 상사',
    carrier: SEA,
    contents: 'DIN 레일 단자대 10P',
    boxes: 20,
    kg: 240,
    made: 260,
    log: [
      ['collected', 250],
      ['in_transit', 240],
      ['arrived', 30],
      ['customs', 26],
      ['cleared', 10],
    ],
    eta: 20,
    issue: 'damaged',
    note: '상자 두 개가 눌려 확인합니다.',
  },
  {
    to: 'mexicocity',
    recipient: '멕시코시티 대리점',
    carrier: SEA,
    contents: '실리콘 실런트 투명',
    boxes: 4,
    kg: 52,
    made: 420,
    log: [
      ['collected', 410],
      ['in_transit', 400],
      ['arrived', 120],
      ['customs', 110],
      ['cleared', 90],
      ['out_for_delivery', 80],
      ['returning', 60, '받는 쪽에서 거절했습니다.'],
    ],
    eta: 168,
  },
  {
    to: 'singapore',
    via: ['hongkong'],
    recipient: '싱가포르 도매',
    carrier: SEA,
    contents: '골판지 박스 3호',
    boxes: 120,
    kg: 860,
    made: 80,
    log: [
      ['collected', 70],
      ['in_transit', 64],
      ['hub_arrived', 8, '환적을 기다립니다.'],
    ],
    eta: 76,
  },
  {
    to: 'chicago',
    via: ['anchorage'],
    recipient: '시카고 부품 상사',
    carrier: POLAR,
    contents: '온도 센서 PT100 프로브',
    boxes: 22,
    kg: 130,
    made: 40,
    log: [
      ['collected', 30],
      ['in_transit', 24],
      ['hub_arrived', 5, '급유와 환적'],
    ],
    eta: 22,
  },
  {
    to: 'saopaulo',
    via: ['losangeles'],
    recipient: '상파울루 기계 상회',
    carrier: AIR,
    contents: '충전식 전동 드라이버',
    boxes: 16,
    kg: 148,
    made: 60,
    log: [
      ['collected', 48],
      ['in_transit', 42],
      ['hub_arrived', 12],
    ],
    eta: 58,
  },
  {
    to: 'losangeles',
    recipient: '서부 물류 대행',
    carrier: AIR,
    contents: '스트레치 필름 500mm',
    boxes: 80,
    kg: 920,
    made: 52,
    log: [
      ['collected', 44],
      ['in_transit', 38],
      ['arrived', 14],
      ['customs', 10],
    ],
    eta: 10,
  },
  {
    to: 'paris',
    recipient: '파리 생활용품',
    carrier: AIR2,
    contents: '종이 완충재 롤',
    boxes: 26,
    kg: 180,
    made: 66,
    log: [
      ['collected', 54],
      ['in_transit', 46],
      ['arrived', 18],
      ['customs', 15],
    ],
    eta: 15,
  },
  {
    to: 'sydney',
    recipient: '시드니 체험관',
    carrier: SEA,
    contents: '아카시아 꿀 1kg',
    boxes: 18,
    kg: 210,
    made: 300,
    log: [
      ['collected', 290],
      ['in_transit', 280],
      ['arrived', 28],
      ['customs', 24],
      ['cleared', 4],
    ],
    eta: 26,
  },
  {
    to: 'frankfurt',
    via: ['dubai'],
    recipient: '프랑크푸르트 전시관',
    carrier: AIR,
    contents: 'LED 표시등 24V 적색',
    boxes: 6,
    kg: 31,
    made: 46,
    log: [
      ['collected', 36],
      ['in_transit', 30],
      ['hub_arrived', 18],
      ['hub_departed', 6],
    ],
    eta: 7,
  },
  {
    to: 'tokyo',
    recipient: '도쿄 물류 대행',
    carrier: SEA,
    contents: 'OPP 테이프 48mm',
    boxes: 30,
    kg: 264,
    made: 34,
    log: [
      ['collected', 26],
      ['in_transit', 16],
    ],
    eta: 12,
  },
  {
    to: 'osaka',
    recipient: '오사카 공방',
    carrier: AIR2,
    contents: '마스킹 테이프 24mm',
    boxes: 8,
    kg: 40,
    made: 20,
    log: [
      ['collected', 12],
      ['in_transit', 3],
    ],
    eta: 4,
  },
  {
    to: 'shanghai',
    recipient: '상하이 조립 공장',
    carrier: SEA,
    contents: '열수축 튜브 세트',
    boxes: 64,
    kg: 410,
    made: 44,
    log: [
      ['collected', 36],
      ['in_transit', 20],
    ],
    eta: 16,
  },
  {
    to: 'jakarta',
    recipient: '자카르타 설비',
    carrier: SEA,
    contents: '쓰레기봉투 100L 50매',
    boxes: 40,
    kg: 520,
    made: 120,
    log: [
      ['collected', 110],
      ['in_transit', 98],
    ],
    eta: 70,
  },
  {
    to: 'istanbul',
    recipient: '이스탄불 무역',
    carrier: AIR2,
    contents: '절연 장갑 L',
    boxes: 14,
    kg: 88,
    made: 24,
    log: [
      ['collected', 14],
      ['in_transit', 7],
    ],
    eta: 9,
  },
  {
    to: 'cairo',
    via: ['dubai'],
    recipient: '카이로 전기 재료',
    carrier: AIR,
    contents: '산업용 USB-C 케이블 1m',
    boxes: 10,
    kg: 62,
    made: 50,
    log: [
      ['collected', 40],
      ['in_transit', 32],
      ['hub_arrived', 20],
      ['hub_departed', 4],
    ],
    eta: 5,
  },
  {
    to: 'johannesburg',
    via: ['dubai', 'nairobi'],
    recipient: '요하네스버그 광산 설비',
    carrier: AIR,
    contents: '전동 드릴 비트 세트',
    boxes: 24,
    kg: 310,
    made: 74,
    log: [
      ['collected', 62],
      ['in_transit', 54],
      ['hub_arrived', 42, '두바이에서 환적'],
      ['hub_departed', 30],
    ],
    eta: 28,
  },
  {
    to: 'vancouver',
    recipient: '밴쿠버 창고',
    carrier: POLAR,
    contents: '스티로폼 아이스박스 10L',
    boxes: 36,
    kg: 150,
    made: 22,
    log: [
      ['collected', 11],
      ['in_transit', 5],
    ],
    eta: 8,
  },
  {
    to: 'gangneung',
    recipient: '강릉 리조트',
    carrier: ROAD,
    contents: '키친타월 6롤',
    boxes: 15,
    kg: 60,
    made: 18,
    log: [
      ['collected', 7],
      ['in_transit', 5],
      ['out_for_delivery', 1],
    ],
    eta: 2,
  },
  {
    to: 'jeju',
    recipient: '제주 설비',
    carrier: ROAD,
    contents: '주방세제 리필 1.2L',
    boxes: 12,
    kg: 168,
    made: 26,
    log: [
      ['collected', 14],
      ['in_transit', 8],
    ],
    eta: 6,
  },
  {
    to: 'madrid',
    recipient: '마드리드 문구',
    carrier: AIR2,
    contents: '마스킹 테이프 24mm',
    boxes: 11,
    kg: 58,
    made: 16,
    log: [['collected', 2]],
    eta: 46,
  },
  {
    to: 'auckland',
    recipient: '오클랜드 농장 상점',
    carrier: SEA,
    contents: '유기농 귀리 1kg',
    boxes: 28,
    kg: 300,
    made: 12,
    log: [['collected', 1]],
    eta: 410,
  },
  {
    to: 'bangkok',
    recipient: '방콕 호텔 설비',
    carrier: AIR2,
    contents: '물티슈 캡형 100매',
    boxes: 32,
    kg: 224,
    made: 5,
    log: [],
    eta: 40,
  },
  {
    to: 'dubai',
    recipient: '두바이 면세 창고',
    carrier: AIR,
    contents: '그래놀라 500g',
    boxes: 21,
    kg: 126,
    made: 3,
    log: [],
    eta: 48,
  },
  {
    to: 'gwangju',
    recipient: '광주 전기 재료',
    carrier: ROAD,
    contents: 'LED 표시등 24V 적색',
    boxes: 5,
    kg: 22,
    made: 2,
    log: [],
    eta: 22,
  },
  // 아래 셋은 지금 포장하는 배송입니다(seed-shipping.ts). 가장 늦게 등록해 앞선 번호가 바뀌지 않게 합니다.
  {
    to: 'losangeles',
    recipient: '로스앤젤레스 공구점',
    carrier: AIR,
    contents: '산업용 USB-C 케이블 1m 외 2종',
    boxes: 2,
    kg: 36,
    made: 1.5,
    log: [],
    eta: 52,
  },
  {
    to: 'busan',
    recipient: '부산 조명 상회',
    carrier: ROAD,
    contents: '온도 센서 PT100 프로브 외 1종',
    boxes: 1,
    kg: 12,
    made: 1,
    log: [],
    eta: 20,
  },
  {
    to: 'singapore',
    recipient: '싱가포르 작업복점',
    carrier: AIR2,
    contents: '절연 장갑 L 외 1종',
    boxes: 2,
    kg: 30,
    made: 0.5,
    log: [],
    eta: 44,
  },
];

/** 도착한 배송: 도시, 받는 곳, 운송사, 물건, 상자, 무게, 등록(시간 전), 도착(시간 전), 늦은 시간 */
const DONE: [CityId, string, string, string, number, number, number, number, number][] = [
  ['hanoi', '하노이 조립 공장', AIR2, 'DIN 레일 단자대 10P', 64, 480, 90, 4, 0],
  ['gwangju', '광주 조명 가게', ROAD, 'LED 표시등 24V 적색', 4, 16, 30, 3, 0],
  ['tokyo', '도쿄 잡화점', AIR2, '종이컵 1000개', 18, 72, 80, 26, 0],
  ['hongkong', '홍콩 무역', AIR, '온도 센서 PT100 프로브', 12, 60, 130, 50, 0],
  ['losangeles', '로스앤젤레스 식품점', AIR, '컵라면 6입', 90, 540, 190, 74, 6],
  ['busan', '부산 선박 부품', ROAD, '실리콘 실런트 투명', 7, 84, 110, 82, 0],
  ['frankfurt', '프랑크푸르트 공구점', AIR, '충전식 전동 드라이버', 20, 190, 240, 120, 0],
  ['singapore', '싱가포르 카페', AIR2, '아카시아 꿀 1kg', 16, 176, 230, 140, 0],
  ['jeju', '제주 카페', ROAD, '종이컵 1000개', 9, 36, 190, 150, 0],
  ['london', '런던 사무용품', AIR2, 'OPP 테이프 48mm', 25, 200, 330, 190, 0],
  ['newyork', '뉴욕 사무소', AIR, '산업용 USB-C 케이블 1m', 14, 70, 360, 220, 0],
  ['shanghai', '상하이 포장', SEA, '골판지 박스 3호', 100, 720, 400, 290, 0],
  ['gangneung', '강릉 학교', ROAD, '물티슈 캡형 100매', 10, 70, 340, 312, 0],
  ['sydney', '시드니 공방', AIR2, '마스킹 테이프 24mm', 13, 60, 520, 380, 0],
];

const HOUR = 3_600_000;
const ago = (hours: number) => `@n${-Math.round(hours * HOUR)}`;
const WRITER = 'u-park';

export function seedDeliveries(): Delivery[] {
  const done: Row[] = DONE.map(([to, recipient, carrier, contents, boxes, kg, made, end, late]) => {
    const span = made - end;
    return {
      to,
      recipient,
      carrier,
      contents,
      boxes,
      kg,
      made,
      log: [
        ['collected', made - span * 0.15],
        ['in_transit', made - span * 0.25],
        ['out_for_delivery', end + span * 0.06],
        ['delivered', end, '받는 분이 서명했습니다.'],
      ],
      eta: -end,
      late,
    };
  });
  const rows = [...ROWS, ...done];
  // 먼저 등록한 배송이 앞 번호를 받습니다.
  const order = [...rows].sort((a, b) => b.made - a.made);
  return rows.map((row) => {
    const number = String(order.indexOf(row) + 1).padStart(4, '0');
    const base: Delivery = {
      id: `sh-${number}`,
      code: `SH-{ym@n${-row.made * HOUR}}-${number}`,
      recipient: row.recipient,
      carrier: row.carrier,
      destination: row.to,
      via: row.via ?? [],
      stage: 'ready',
      issue: null,
      hop: 0,
      contents: row.contents,
      boxes: row.boxes,
      weightKg: row.kg,
      eta: ago(-row.eta),
      firstEta: ago(-row.eta + (row.late ?? 0)),
      createdAt: ago(row.made),
      createdBy: WRITER,
      events: [],
      version: 1,
      updatedAt: ago(row.made),
      updatedBy: WRITER,
    };
    const events: DeliveryEvent[] = [
      {
        stage: 'ready',
        issue: null,
        place: deliveryPlace(base),
        note: '',
        at: base.createdAt,
        by: WRITER,
      },
    ];
    let state = base;
    for (const [stage, hours, note = ''] of row.log) {
      const passed = stage === 'hub_arrived' ? state.hop + 1 : state.hop;
      const ended = stage !== 'in_transit' && stage !== 'collected' && !stage.startsWith('hub_');
      state = { ...state, stage, hop: ended && stage !== 'returning' ? base.via.length : passed };
      events.push({
        stage,
        issue: null,
        place: deliveryPlace(state),
        note,
        at: ago(hours),
        by: WRITER,
      });
    }
    const last = events.at(-1)!;
    // 문제는 마지막 단계에서 생긴 것으로 적습니다.
    if (row.issue) {
      last.issue = row.issue;
      if (row.note) last.note = row.note;
    }
    return {
      ...state,
      issue: row.issue ?? null,
      events,
      version: events.length,
      updatedAt: last.at,
    };
  });
}
