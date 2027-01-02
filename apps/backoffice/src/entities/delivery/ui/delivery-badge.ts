import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Delivery } from '@sog/domain';
import { deliveryGroup, deliveryLabel } from '@sog/domain/deliveries';
import { GROUP_COLOR } from '../model/color';

/** 배송 상태. 점과 테두리만 상태 색이고 글자는 늘 본문 색이라 색을 못 봐도 읽힙니다. */
@Component({
  selector: 'sog-delivery-badge',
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
export class DeliveryBadge {
  readonly delivery = input.required<Pick<Delivery, 'stage' | 'issue'>>();
  protected readonly label = computed(() => deliveryLabel(this.delivery()));
  protected readonly color = computed(() => GROUP_COLOR[deliveryGroup(this.delivery())]);
}
