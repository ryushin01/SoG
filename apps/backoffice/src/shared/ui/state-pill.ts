import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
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

/** 배송과 반품의 상태. 점과 테두리만 상태 색이고 글자는 늘 본문 색이라 색을 못 봐도 읽힙니다. */
@Component({
  selector: 'sog-state-pill',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<span class="state" [style.--c]="color()">{{ label() }}</span>`,
  styles: `
    .state {
      display: inline-flex;
      align-items: center;
      gap: 0.4375rem;
      padding: 0.1875rem 0.625rem 0.1875rem 0.5rem;
      border: 1px solid var(--c);
      border-radius: 999px;
      font-size: 0.8125rem;
      font-weight: 600;
      line-height: 1.25rem;
      white-space: nowrap;
    }
    .state::before {
      content: '';
      flex: none;
      width: 0.5625rem;
      height: 0.5625rem;
      border-radius: 50%;
      background: var(--c);
    }
  `,
})
export class StatePill {
  readonly group = input.required<DeliveryGroup>();
  readonly label = input.required<string>();
  protected readonly color = computed(() => GROUP_COLOR[this.group()]);
}
