import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreateDeliveryRequest, Delivery, DeliveryPatch } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch } from '@/shared/api';

@Injectable({ providedIn: 'root' })
export class DeliveryApi {
  private readonly http = inject(HttpClient);

  create(request: CreateDeliveryRequest, key: string): Promise<Delivery> {
    return firstValueFrom(
      this.http.post<Delivery>('/api/deliveries', request, { headers: { 'Idempotency-Key': key } }),
    );
  }

  update(id: string, version: number, patch: DeliveryPatch): Promise<Delivery> {
    return firstValueFrom(
      this.http.patch<Delivery>(`/api/deliveries/${id}`, patch, { headers: ifMatch(version) }),
    );
  }

  remove(id: string, version: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/deliveries/${id}`, { headers: ifMatch(version) }));
  }
}
