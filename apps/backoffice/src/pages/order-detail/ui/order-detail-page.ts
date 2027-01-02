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
import type { Delivery, OrderDetail } from '@sog/domain';
import { Presence, WmsHost } from '@/shared/api';
import { AgoPipe, DateTimePipe, NumPipe } from '@/shared/lib';
import { Dialog, PageHeader, StateMessage } from '@/shared/ui';
import { CountProgress } from '@/entities/count';
import { OrderStatusBadge } from '@/entities/order';
import { UserNamePipe } from '@/entities/user';
import { DeliveryForm } from '@/features/edit-delivery';
import { PresenceNotice } from '@/features/show-presence';
import { OrderActions } from '@/features/ship-order';

@Component({
  selector: 'sog-order-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AgoPipe,
    DateTimePipe,
    NumPipe,
    Dialog,
    PageHeader,
    DeliveryForm,
    StateMessage,
    CountProgress,
    OrderStatusBadge,
    UserNamePipe,
    PresenceNotice,
    OrderActions,
  ],
  templateUrl: './order-detail-page.html',
  styleUrl: './order-detail-page.css',
})
export class OrderDetailPage {
  readonly orderId = input.required<string>();
  private readonly router = inject(Router);
  protected readonly deliveryOpen = signal(false);
  protected readonly detail = httpResource<OrderDetail>(
    () => `/api/orders/${encodeURIComponent(this.orderId())}`,
  );
  protected readonly data = linkedSignal<OrderDetail | undefined, OrderDetail | undefined>({
    source: () => (this.detail.hasValue() ? this.detail.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  /** 집은 물건을 배송의 보내는 물건으로 적습니다. 예: 산업용 USB-C 케이블 1m 외 2종 */
  protected readonly forDelivery = computed(() => {
    const data = this.data();
    if (data?.order.status !== 'shipped' || data.order.deliveryId) return undefined;
    const names = [...new Set(data.route.filter((a) => a.pickedQty).map((a) => a.sku.name))];
    if (names.length === 0) return undefined;
    const contents = names.length > 1 ? `${names[0]} 외 ${names.length - 1}종` : names[0]!;
    return { id: data.order.id, customer: data.order.customer, contents };
  });

  protected registered(delivery: Delivery): void {
    this.deliveryOpen.set(false);
    void this.router.navigate(['/deliveries', delivery.id]);
  }

  constructor() {
    inject(Presence).track(() => `orders/${this.orderId()}`);
    const title = inject(Title);
    effect(() => {
      const order = this.data()?.order;
      if (order) title.setTitle(`${order.code} ${order.customer} · 출고 지시 · SoG 백오피스`);
    });
    inject(WmsHost).onChange(['*', 'orders'], (event) => {
      if (event.topics.includes('*') || event.topics.includes(`orders/${this.orderId()}`))
        this.detail.reload();
    });
  }
}
