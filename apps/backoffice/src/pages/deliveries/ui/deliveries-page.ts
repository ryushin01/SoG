import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { type Delivery, type DeliveryGroup, type DeliveryList, entriesOf } from '@sog/domain';
import {
  cityOf,
  DELIVERY_GROUP_LABEL,
  deliveryGroup,
  deliveryLabel,
  deliveryPlace,
  isClosed,
  lateBy,
  lateText,
} from '@sog/domain/deliveries';
import { WmsHost } from '@/shared/api';
import { DateTimePipe, downloadCsv, NumPipe, today } from '@/shared/lib';
import { Dialog, GROUP_COLOR, PageHeader, StateMessage } from '@/shared/ui';
import { DeliveryBadge, GLOBE_COLOR } from '@/entities/delivery';
import { DeliveryForm } from '@/features/edit-delivery';
import { DeliveryGlobe } from '@/widgets/delivery-globe';
import { DeliveryMap } from '@/widgets/delivery-map';

/** 지도 화면에서 먼저 보여 줄 묶음 */
const ATTENTION: readonly DeliveryGroup[] = ['late', 'stopped', 'back'];

const isDomestic = (delivery: Delivery) => cityOf(delivery.destination)?.domestic === true;

@Component({
  selector: 'sog-deliveries-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DateTimePipe,
    NumPipe,
    Dialog,
    PageHeader,
    StateMessage,
    DeliveryBadge,
    DeliveryForm,
    DeliveryGlobe,
    DeliveryMap,
  ],
  templateUrl: './deliveries-page.html',
  styleUrl: './deliveries-page.css',
})
export class DeliveriesPage {
  private readonly router = inject(Router);
  /** 주소의 ?view=list면 목록, ?view=globe면 지구본(3D)으로 봅니다. */
  readonly view = input<string>();
  protected readonly asList = computed(() => this.view() === 'list');
  /** 이 기기에서 지구본을 그릴 수 없으면 2D로 되돌립니다. */
  protected readonly noGlobe = signal(false);
  protected readonly asGlobe = computed(() => this.view() === 'globe' && !this.noGlobe());
  protected readonly createOpen = signal(false);
  protected readonly filter = signal<DeliveryGroup | 'all'>('all');

  protected readonly list = httpResource<DeliveryList>(() => '/api/deliveries');
  protected readonly data = linkedSignal<DeliveryList | undefined, DeliveryList | undefined>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  /** 위치를 어림할 때의 지금. 자료를 새로 받을 때마다 다시 정합니다. */
  protected readonly now = linkedSignal({ source: this.data, computation: () => new Date() });

  protected readonly groups = computed(() =>
    entriesOf(DELIVERY_GROUP_LABEL).map(([id, label]) => ({
      id,
      label,
      color: (this.asGlobe() ? GLOBE_COLOR : GROUP_COLOR)[id],
      count: this.data()?.summary.groups[id] ?? 0,
    })),
  );
  // 지도에는 끝난 지 오래된 배송을 빼, 지금 움직이는 길이 묻히지 않게 합니다.
  private readonly onMap = computed(() =>
    (this.data()?.items ?? []).filter(
      (item) =>
        !isClosed(item) || this.now().getTime() - Date.parse(item.updatedAt) < 2 * 86_400_000,
    ),
  );
  protected readonly world = computed(() => this.onMap().filter((item) => !isDomestic(item)));
  protected readonly korea = computed(() => this.onMap().filter(isDomestic));
  protected readonly rows = computed(() => {
    const items = this.data()?.items ?? [];
    if (!this.asList()) return items.filter((item) => ATTENTION.includes(deliveryGroup(item)));
    const filter = this.filter();
    return filter === 'all' ? items : items.filter((item) => deliveryGroup(item) === filter);
  });

  constructor() {
    inject(WmsHost).onChange(['*', 'deliveries'], () => this.list.reload());
  }

  protected created(delivery: Delivery): void {
    this.createOpen.set(false);
    void this.router.navigate(['/deliveries', delivery.id]);
  }

  protected show(id: string): void {
    void this.router.navigate(['/deliveries', id]);
  }

  protected readonly place = deliveryPlace;
  protected readonly lateText = lateText;

  protected late(delivery: Delivery): string {
    const ms = deliveryGroup(delivery) === 'late' ? lateBy(delivery) : 0;
    return ms > 0 ? `${lateText(ms)} 늦음` : '';
  }

  protected route(delivery: Delivery): string {
    return [...delivery.via, delivery.destination].map((id) => cityOf(id)?.name ?? id).join(' → ');
  }

  protected days(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : `${value.toFixed(1)}일`;
  }

  protected exportCsv(): void {
    downloadCsv(
      `sog-deliveries-${today()}.csv`,
      ['송장', '받는 곳', '운송사', '상태', '지금 위치', '경로', '상자', '무게(kg)', '도착 예정'],
      this.rows().map((item) => [
        item.code,
        item.recipient,
        item.carrier,
        deliveryLabel(item),
        deliveryPlace(item),
        this.route(item),
        item.boxes,
        item.weightKg,
        item.eta,
      ]),
    );
  }
}
