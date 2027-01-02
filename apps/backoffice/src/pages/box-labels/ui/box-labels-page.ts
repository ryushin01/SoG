import { DOCUMENT } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { barRuns, type Delivery, type PackView } from '@sog/domain';
import { code128Modules } from '@sog/domain/code128';
import { cityOf } from '@sog/domain/deliveries';
import { boxLabel } from '@sog/domain/shipping';
import { PageHeader, StateMessage } from '@/shared/ui';

/** 바코드 앞뒤의 빈칸(모듈). Code 128은 양쪽에 10모듈이 필요합니다. */
const QUIET = 10;

/**
 * 상자 송장. 상자마다 한 장(100×70mm)이고, 바코드에는 송장 번호와 상자 번호를 넣어
 * 현장 앱의 상차 화면에서 그대로 찍습니다. 인쇄할 때는 메뉴와 머리글을 감춥니다(styles.css의 print-labels).
 */
@Component({
  selector: 'sog-box-labels-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageHeader, StateMessage],
  templateUrl: './box-labels-page.html',
  styleUrl: './box-labels-page.css',
})
export class BoxLabelsPage {
  readonly deliveryId = input.required<string>();
  protected readonly detail = httpResource<Delivery>(
    () => `/api/deliveries/${encodeURIComponent(this.deliveryId())}`,
  );
  private readonly packs = httpResource<{ items: PackView[] }>(() => ({
    url: '/api/packs',
    params: { deliveryId: this.deliveryId() },
  }));
  protected readonly delivery = computed(() =>
    this.detail.hasValue() ? this.detail.value() : undefined,
  );
  protected readonly city = computed(() => cityOf(this.delivery()?.destination ?? '')?.name ?? '');
  protected readonly labels = computed(() => {
    const delivery = this.delivery();
    if (!delivery) return [];
    const boxes = this.packs.hasValue() ? (this.packs.value().items[0]?.boxes ?? []) : [];
    return Array.from({ length: delivery.boxes }, (_, index) => {
      const no = index + 1;
      const text = boxLabel(delivery.code, no);
      const modules = code128Modules(text) ?? '';
      return {
        no,
        text,
        width: modules.length + QUIET * 2,
        bars: barRuns(modules).map(([start, width]) => ({ x: start + QUIET, width })),
        // 아직 닫지 않은 상자는 무게를 비워 둡니다.
        kg: boxes.find((box) => box.no === no && box.closedAt)?.weightKg,
      };
    });
  });

  constructor() {
    const body = inject(DOCUMENT).body;
    body.classList.add('print-labels', 'print-box');
    inject(DestroyRef).onDestroy(() => body.classList.remove('print-labels', 'print-box'));
  }

  protected print(): void {
    window.print();
  }
}
