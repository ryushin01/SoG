import type { DeliveryGroup } from '@sog/domain';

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
