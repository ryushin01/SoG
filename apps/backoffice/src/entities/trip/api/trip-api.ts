import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreateTripRequest, Trip } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch } from '@/shared/api';

@Injectable({ providedIn: 'root' })
export class TripApi {
  private readonly http = inject(HttpClient);

  create(request: CreateTripRequest, key: string): Promise<Trip> {
    return firstValueFrom(
      this.http.post<Trip>('/api/trips', request, { headers: { 'Idempotency-Key': key } }),
    );
  }

  remove(id: string, version: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/trips/${id}`, { headers: ifMatch(version) }));
  }
}
