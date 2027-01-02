import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { PackView, Trip, TripView } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch, LocalCopies, type LocalCopy } from '@/shared/api';

const copies = () => import('@sog/domain/copies');
const openKey = (packId: string, no: number) => `packing:${packId}:${no}`;

/**
 * 포장과 운송편. 받은 목록은 기기에 남겨 음영 지역에서도 보이고, 상자 닫기와 싣기는
 * 보낼함을 거쳐 보냅니다(features/queue-box). 담는 중인 수량은 이 기기에만 있습니다.
 */
@Injectable({ providedIn: 'root' })
export class ShippingApi {
  private readonly http = inject(HttpClient);
  private readonly copies = inject(LocalCopies);

  packs(): Promise<LocalCopy<PackView[]>> {
    return this.copies.networkFirst(
      'packs',
      () => firstValueFrom(this.http.get<{ items: PackView[] }>('/api/packs')).then((r) => r.items),
      () => copies().then((m) => m.packListSchema()),
    );
  }

  /** 아직 떠나지 않은 운송편 */
  trips(): Promise<LocalCopy<TripView[]>> {
    return this.copies.networkFirst(
      'trips',
      () =>
        firstValueFrom(this.http.get<{ items: TripView[] }>('/api/trips')).then((r) =>
          r.items.filter((trip) => !trip.departedAt),
        ),
      () => copies().then((m) => m.tripListSchema()),
    );
  }

  async packed(packId: string, no: number): Promise<Record<string, number>> {
    const saved = await this.copies.read(openKey(packId, no), () =>
      copies().then((m) => m.packedSchema()),
    );
    return saved?.data ?? {};
  }

  setPacked(packId: string, no: number, counts: Record<string, number>): Promise<void> {
    return this.copies.write(openKey(packId, no), counts);
  }

  clearPacked(packId: string, no: number): Promise<void> {
    return this.copies.drop(openKey(packId, no));
  }

  depart(trip: TripView): Promise<Trip> {
    return firstValueFrom(
      this.http.post<Trip>(`/api/trips/${trip.id}/depart`, {}, { headers: ifMatch(trip.version) }),
    );
  }
}
