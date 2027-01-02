import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { Delivery } from '@sog/domain';
import { deliveryGroup, deliveryLabel } from '@sog/domain/deliveries';
import { StatePill } from '@/shared/ui';

/** 배송 상태 */
@Component({
  selector: 'sog-delivery-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatePill],
  template: `<sog-state-pill [group]="group()" [label]="label()" />`,
})
export class DeliveryBadge {
  readonly delivery = input.required<Pick<Delivery, 'stage' | 'issue'>>();
  protected readonly label = computed(() => deliveryLabel(this.delivery()));
  protected readonly group = computed(() => deliveryGroup(this.delivery()));
}
