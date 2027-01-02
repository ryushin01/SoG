/**
 * 데모 데이터 불러오기. 데이터는 생성 스크립트(`pnpm --filter @sog/wms-server seed`, Faker 고정 seed)가
 * `packages/wms-server/seed/demo-seed.json`으로 미리 만들어 두고, 여기서는 시각만 초기화 시점에 맞춥니다.
 * Faker는 생성 스크립트·테스트에서만 쓰고 브라우저 묶음에는 넣지 않습니다(브라우저는 시드 파일을 받아 씀).
 */
import type { User, Zone } from '@sog/domain';
import { check } from '@sog/domain';
import { type SeedRow, type SeedStore, seedTemplateSchema } from '@sog/domain/requests';

export const ZONES: Zone[] = [
  { code: 'A', name: 'A 상온 랙', condition: '상온 15~25℃' },
  { code: 'B', name: 'B 냉장', condition: '냉장 2~8℃' },
  { code: 'C', name: 'C 대형 팔레트', condition: '상온, 지게차 구역' },
  { code: 'D', name: 'D 출고 대기', condition: '상온, 출고 검수' },
  { code: 'E', name: 'E 냉동', condition: '냉동 영하 18℃ 이하' },
  { code: 'F', name: 'F 소형 피킹', condition: '상온, 자주 나가는 소형품 선반' },
];

/** 관리자는 백오피스, 작업자는 현장 앱으로 로그인합니다. 입출고 기록은 관리자만 남깁니다(서버 권한과 같음). */
export const USERS: User[] = [
  { id: 'u-kim', name: '김하늘', role: 'manager', team: '재고관리팀' },
  { id: 'u-park', name: '박도윤', role: 'manager', team: '센터장' },
  { id: 'u-seo', name: '서예린', role: 'manager', team: '입고관리팀' },
  { id: 'u-lee', name: '이서준', role: 'operator', team: '실사 1조' },
  { id: 'u-choi', name: '최민아', role: 'operator', team: '실사 1조' },
  { id: 'u-jung', name: '정우진', role: 'operator', team: '실사 2조' },
  { id: 'u-han', name: '한지우', role: 'operator', team: '실사 2조' },
  { id: 'u-yoon', name: '윤서연', role: 'operator', team: '출고 1조' },
  { id: 'u-kang', name: '강민재', role: 'operator', team: '출고 1조' },
];

export type SeedRows = Record<SeedStore, SeedRow[]>;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KST = 9 * HOUR;
const TIME = /^@([nd])(-?\d+)$/;
const MONTH = /\{(ym?)(?:@([nd])(-?\d+))?\}/g;

/**
 * 시드 파일을 저장소에 넣을 문서로 바꿉니다. 시각 표시는 지금(`@n`)이나 오늘 0시(한국 시간, `@d`) 기준으로,
 * `{ym}`은 지금의 연월(YYMM), `{ym@…}`은 그 시각의 연월, `{y@…}`은 연도 두 자리로 바꿉니다(실사·출고 지시·발주 번호).
 */
export function materializeSeed(template: unknown, now: Date): SeedRows {
  const checked = check(seedTemplateSchema(), template);
  if (!checked.ok) throw new Error(`데모 시드 파일이 올바르지 않습니다: ${checked.message}`);
  const today = Math.floor((now.getTime() + KST) / DAY) * DAY - KST;
  const at = (base: string, ms: string) => (base === 'n' ? now.getTime() : today) + Number(ms);
  const month = (ms: number) => {
    const kst = new Date(ms + KST);
    return `${String(kst.getUTCFullYear()).slice(2)}${String(kst.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  const text = (value: string) => {
    const time = TIME.exec(value);
    if (time) return new Date(at(time[1]!, time[2]!)).toISOString();
    return value.replace(MONTH, (_, unit: string, base?: string, ms?: string) => {
      const yymm = month(base && ms ? at(base, ms) : now.getTime());
      return unit === 'y' ? yymm.slice(0, 2) : yymm;
    });
  };
  const convert = (value: unknown): unknown => {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(convert);
    if (value && typeof value === 'object') return fields(Object.entries(value));
    return value;
  };
  const fields = (entries: [string, unknown][]): Record<string, unknown> =>
    Object.fromEntries(entries.map(([key, value]) => [key, convert(value)]));
  const stores = checked.value.stores;
  const rows = (store: SeedStore) =>
    stores[store].map((row) => ({ ...fields(Object.entries(row)), id: row.id }));
  return {
    users: rows('users'),
    locations: rows('locations'),
    skus: rows('skus'),
    stocks: rows('stocks'),
    movements: rows('movements'),
    counts: rows('counts'),
    countLines: rows('countLines'),
    orders: rows('orders'),
    deliveries: rows('deliveries'),
    returns: rows('returns'),
    packs: rows('packs'),
    transfers: rows('transfers'),
    depotStocks: rows('depotStocks'),
    exports: rows('exports'),
    trips: rows('trips'),
    history: rows('history'),
    activity: rows('activity'),
  };
}

/** 브라우저 안 데모 서버의 기본 시드: 앱과 같은 곳에 둔 `demo-seed.json`을 받습니다. */
export async function fetchDemoSeed(): Promise<unknown> {
  if (typeof document === 'undefined') {
    throw new Error(
      '브라우저 밖에서는 seed 옵션(@sog/wms-server/demo-seed의 loadDemoSeed)을 넘겨 주세요.',
    );
  }
  const response = await fetch(new URL('demo-seed.json', document.baseURI));
  if (!response.ok) throw new Error(`데모 시드를 받지 못했습니다(HTTP ${response.status}).`);
  return response.json();
}

let defaultSeed: () => Promise<unknown> = fetchDemoSeed;

/** seed 옵션 없이 연 서버가 쓸 시드 불러오기를 바꿉니다(브라우저 밖에서 도는 앱 컴포넌트 테스트). */
export function setDefaultSeedLoader(loader: () => Promise<unknown>): void {
  defaultSeed = loader;
}

export const loadDefaultSeed = (): Promise<unknown> => defaultSeed();
