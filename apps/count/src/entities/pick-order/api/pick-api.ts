import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { OrderDetail, OrderSummary, PickRequest, ShipmentOrder } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch, LocalCopies, type LocalCopy } from '@/shared/api';

/**
 * 출고 지시(피킹). 받은 목록과 동선은 기기에 남겨 창고 음영 지역에서도 볼 수 있게 합니다.
 * 집음 확인은 재고 예약과 바로 맞물려 연결된 상태에서만 저장합니다(오프라인 보낼함에 넣지 않음).
 */
@Injectable({ providedIn: 'root' })
export class PickApi {
  private readonly http = inject(HttpClient);
  private readonly copies = inject(LocalCopies);

  async list(assigneeId: string): Promise<LocalCopy<OrderSummary[]>> {
    const result = await this.copies.networkFirst(
      `picks:${assigneeId}`,
      () =>
        firstValueFrom(
          this.http.get<{ items: OrderSummary[] }>('/api/orders', {
            params: { assigneeId, status: 'reserved,picking,picked' },
          }),
        ).then((page) => page.items),
      () => stores().then((m) => m.orderListSchema()),
    );
    if (!result.fromCache) void this.prefetch(result.data);
    return result;
  }

  detail(id: string): Promise<LocalCopy<OrderDetail>> {
    return this.copies.networkFirst(
      `pick:${id}`,
      () => firstValueFrom(this.http.get<OrderDetail>(`/api/orders/${encodeURIComponent(id)}`)),
      () => stores().then((m) => m.orderDetailSchema()),
    );
  }

  pick(
    orderId: string,
    allocationId: string,
    version: number,
    body: PickRequest,
    key: string,
  ): Promise<ShipmentOrder> {
    return firstValueFrom(
      this.http.put<ShipmentOrder>(`/api/orders/${orderId}/allocations/${allocationId}`, body, {
        headers: { ...ifMatch(version), 'Idempotency-Key': key },
      }),
    );
  }

  /** 아직 집을 것이 남은 출고 지시의 동선을 미리 받아, 음영 지역에서 처음 여는 지시도 보이게 합니다. */
  private async prefetch(orders: OrderSummary[]): Promise<void> {
    for (const order of orders.filter((o) => o.status === 'reserved' || o.status === 'picking')) {
      await this.detail(order.id).catch(() => undefined);
    }
  }
}

// 사본 스키마는 기기 사본을 읽을 때만 받고(첫 화면 묶음에 넣지 않음), 한 번 받은 것을 다시 씁니다.
let copies: Promise<typeof import('@sog/domain/copies')> | undefined;
const stores = () => (copies ??= import('@sog/domain/copies'));
