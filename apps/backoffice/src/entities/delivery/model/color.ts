import type { DeliveryGroup } from '@sog/domain';

/** 상태 묶음의 색(2027-01-01 대표 확인). 밝은 바탕에서 선 대비 3:1 이상이고, 늘 상태 이름과 함께 씁니다. */
export const GROUP_COLOR: Record<DeliveryGroup, string> = {
  ready: '#77838a',
  moving: '#2680ec',
  hub: '#5f37d6',
  customs: '#c18202',
  done: '#006d2d',
  late: '#ca1540',
  stopped: '#7d2c6d',
  back: '#262933',
};

/** 어두운 지구본 위의 상태 색. 같은 색상을 빛나게 밝혔고, 가장 어두운 반송은 흰색으로 둡니다. */
export const GLOBE_COLOR: Record<DeliveryGroup, string> = {
  ready: '#8ba3b0',
  moving: '#4da6ff',
  hub: '#a184ff',
  customs: '#ffc24d',
  done: '#35d07f',
  late: '#ff4f74',
  stopped: '#e678d8',
  back: '#f2f5f8',
};
