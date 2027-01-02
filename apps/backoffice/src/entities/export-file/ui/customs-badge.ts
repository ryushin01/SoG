import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { CustomsState, DeliveryGroup } from '@sog/domain';
import { CUSTOMS_LABEL } from '@sog/domain/exports';
import { StatePill } from '@/shared/ui';

/** 배송 상태와 같은 색을 씁니다. */
const GROUP: Record<CustomsState, DeliveryGroup> = {
  preparing: 'ready',
  declared: 'moving',
  exported: 'done',
  customs: 'customs',
  held: 'late',
  cleared: 'done',
  closed: 'done',
};

/** 통관 상태 */
@Component({
  selector: 'sog-customs-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatePill],
  template: `<sog-state-pill [group]="group()" [label]="label()" />`,
})
export class CustomsBadge {
  readonly state = input.required<CustomsState>();
  protected readonly label = computed(() => CUSTOMS_LABEL[this.state()]);
  protected readonly group = computed(() => GROUP[this.state()]);
}
