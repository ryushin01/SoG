import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreateReturnRequest, GoodsReturn, InspectReturnRequest } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch } from '@/shared/api';

@Injectable({ providedIn: 'root' })
export class ReturnApi {
  private readonly http = inject(HttpClient);

  create(request: CreateReturnRequest, key: string): Promise<GoodsReturn> {
    return firstValueFrom(
      this.http.post<GoodsReturn>('/api/returns', request, { headers: { 'Idempotency-Key': key } }),
    );
  }

  arrive(id: string, version: number): Promise<GoodsReturn> {
    return firstValueFrom(
      this.http.post<GoodsReturn>(`/api/returns/${id}/arrive`, {}, { headers: ifMatch(version) }),
    );
  }

  inspect(id: string, version: number, request: InspectReturnRequest): Promise<GoodsReturn> {
    return firstValueFrom(
      this.http.post<GoodsReturn>(`/api/returns/${id}/inspect`, request, {
        headers: ifMatch(version),
      }),
    );
  }

  remove(id: string, version: number): Promise<unknown> {
    return firstValueFrom(this.http.delete(`/api/returns/${id}`, { headers: ifMatch(version) }));
  }
}
