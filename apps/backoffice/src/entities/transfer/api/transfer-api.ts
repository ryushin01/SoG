import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { CreateTransferRequest, ReceiveTransferRequest, Transfer } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch } from '@/shared/api';

@Injectable({ providedIn: 'root' })
export class TransferApi {
  private readonly http = inject(HttpClient);

  create(request: CreateTransferRequest, key: string): Promise<Transfer> {
    return firstValueFrom(
      this.http.post<Transfer>('/api/transfers', request, { headers: { 'Idempotency-Key': key } }),
    );
  }

  receive(id: string, version: number, request: ReceiveTransferRequest): Promise<Transfer> {
    return firstValueFrom(
      this.http.post<Transfer>(`/api/transfers/${id}/receive`, request, {
        headers: ifMatch(version),
      }),
    );
  }
}
