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
