import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Router, RouterLink } from '@angular/router';
import type { Delivery, DeliveryEvent, PackView } from '@sog/domain';
import {
  cityOf,
  DELIVERY_STAGE_LABEL,
  DELIVERY_ISSUE_LABEL,
  deliveryGroup,
  deliveryPlace,
  isClosed,
  lateBy,
  lateText,
  remainingStages,
} from '@sog/domain/deliveries';
import { sizeText } from '@sog/domain/shipping';
import { Presence, WmsHost } from '@/shared/api';
import { DateTimePipe, NumPipe } from '@/shared/lib';
import { Dialog, GROUP_COLOR, PageHeader, StateMessage } from '@/shared/ui';
import { DeliveryBadge } from '@/entities/delivery';
import { UserNamePipe } from '@/entities/user';
import { DeleteDelivery } from '@/features/delete-delivery';
import { DeliveryForm } from '@/features/edit-delivery';
import { PresenceNotice } from '@/features/show-presence';
import { DeliveryMap } from '@/widgets/delivery-map';

@Component({
  selector: 'sog-delivery-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DateTimePipe,
    NumPipe,
    Dialog,
    PageHeader,
    StateMessage,
    DeliveryBadge,
    UserNamePipe,
    DeleteDelivery,
    DeliveryForm,
    PresenceNotice,
    DeliveryMap,
  ],
  templateUrl: './delivery-detail-page.html',
  styleUrl: './delivery-detail-page.css',
})
export class DeliveryDetailPage {
  private readonly router = inject(Router);
  readonly deliveryId = input.required<string>();
  protected readonly editOpen = signal(false);
  /** 내가 지운 배송이면 변경 알림이 와도 다시 받지 않습니다(404 안내가 잠깐 보이지 않게). */
  private removed = false;
  protected readonly detail = httpResource<Delivery>(
    () => `/api/deliveries/${encodeURIComponent(this.deliveryId())}`,
  );
  protected readonly data = linkedSignal<Delivery | undefined, Delivery | undefined>({
    source: () => (this.detail.hasValue() ? this.detail.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly now = linkedSignal({ source: this.data, computation: () => new Date() });
  protected readonly area = computed(() =>
    cityOf(this.data()?.destination ?? '')?.domestic ? 'korea' : 'world',
  );
  private readonly packs = httpResource<{ items: PackView[] }>(() => ({
    url: '/api/packs',
    params: { deliveryId: this.deliveryId() },
  }));
  /** 출고에서 등록한 배송만 포장이 있습니다. */
  protected readonly pack = computed(() =>
    this.packs.hasValue() ? this.packs.value().items[0] : undefined,
  );
  protected readonly sizeText = sizeText;
  /** 최근 것이 위 */
  protected readonly events = computed(() => [...(this.data()?.events ?? [])].reverse());
  protected readonly rest = computed(() => {
    const delivery = this.data();
    return delivery
      ? remainingStages(delivery).map((item) => ({
          ...item,
          label: DELIVERY_STAGE_LABEL[item.stage],
        }))
      : [];
  });
  protected readonly late = computed(() => {
    const delivery = this.data();
    const ms = delivery && !isClosed(delivery) ? lateBy(delivery) : 0;
    return ms > 0 ? `${lateText(ms)} 늦음 · ` : '';
  });

  constructor() {
    inject(Presence).track(() => `deliveries/${this.deliveryId()}`);
    const title = inject(Title);
    effect(() => {
      const delivery = this.data();
      if (delivery) title.setTitle(`${delivery.code} ${delivery.recipient} · 배송 · SoG 백오피스`);
    });
    inject(WmsHost).onChange(['*', 'deliveries', 'packs'], (event) => {
      if (this.removed) return;
      if (event.topics.includes('*') || event.topics.includes('packs')) this.packs.reload();
      if (event.topics.includes('*') || event.topics.includes(`deliveries/${this.deliveryId()}`))
        this.detail.reload();
    });
  }

  protected readonly place = deliveryPlace;

  protected color(event: DeliveryEvent): string {
    return GROUP_COLOR[deliveryGroup(event)];
  }

  protected title(event: DeliveryEvent): string {
    const stage = DELIVERY_STAGE_LABEL[event.stage];
    return event.issue ? `${stage} · ${DELIVERY_ISSUE_LABEL[event.issue]}` : stage;
  }

  protected deleted(): void {
    this.removed = true;
    void this.router.navigate(['/deliveries']);
  }
}
