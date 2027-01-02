import { inject, Injectable } from '@angular/core';
import type { BoxSize, PackView, TripView } from '@sog/domain';
import { Outbox } from '@/entities/outbox';
import { ShippingApi } from '@/entities/shipping';

/** 보낼함에서 상자를 가리키는 이름. 같은 상자의 기록은 하나만 둡니다. */
export const boxKey = (ownerId: string, no: number, deliveryId = '') =>
  `${ownerId}:${deliveryId}:${no}`;

/** 상자 닫기와 싣기. 기기의 보낼함에 먼저 적어, 연결이 끊겨도 이어서 일할 수 있습니다. */
@Injectable({ providedIn: 'root' })
export class BoxQueue {
  private readonly api = inject(ShippingApi);
  private readonly outbox = inject(Outbox);

  async closeBox(pack: PackView, no: number, size: BoxSize, weightKg: number): Promise<void> {
    await this.outbox.enqueue({
      taskId: pack.id,
      lineId: boxKey(pack.id, no),
      skuName: `${pack.recipient} 상자 ${no} 닫기`,
      locationCode: pack.code,
      baseVersion: 0,
      countedQty: 0,
      note: '',
      request: {
        method: 'POST',
        url: `/api/packs/${pack.id}/boxes/${no}/close`,
        body: { size, weightKg },
      },
    });
    await this.api.clearPacked(pack.id, no);
  }

  async loadBox(trip: TripView, deliveryId: string, label: string, no: number): Promise<void> {
    await this.outbox.enqueue({
      taskId: trip.id,
      lineId: boxKey(trip.id, no, deliveryId),
      skuName: `${trip.bound}행에 ${label} 싣기`,
      locationCode: trip.code,
      baseVersion: 0,
      countedQty: 0,
      note: '',
      request: {
        method: 'PUT',
        url: `/api/trips/${trip.id}/loads/${deliveryId}/${no}`,
        body: {},
      },
    });
  }

  /** 보낼함에 있거나 막 보낸 상자인지. 거절된 기록은 하지 않은 것으로 봅니다. */
  queued(key: string): boolean {
    const item = this.outbox.forLine(key);
    return item?.state === 'pending' || item?.state === 'sending';
  }

  /** 거절된 기록의 까닭 */
  refusal(ownerId: string): string | null {
    return (
      this.outbox
        .forTask(ownerId)
        .find((item) => item.state === 'conflict' || item.state === 'failed')?.message ?? null
    );
  }
}
