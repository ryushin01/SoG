import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { GoodsReturn } from '@sog/domain';
import { returnGroup, returnLabel } from '@sog/domain/returns';
import { StatePill } from '@/shared/ui';

/** 반품 상태 */
@Component({
  selector: 'sog-return-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatePill],
  template: `<sog-state-pill [group]="group()" [label]="label()" />`,
})
export class ReturnBadge {
  readonly item = input.required<GoodsReturn>();
  protected readonly label = computed(() => returnLabel(this.item()));
  protected readonly group = computed(() => returnGroup(this.item()));
}
