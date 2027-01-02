import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import type { ExportDocKind, ExportFile, ExportGoodsRequest } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch } from '@/shared/api';

@Injectable({ providedIn: 'root' })
export class ExportApi {
  private readonly http = inject(HttpClient);

  saveGoods(id: string, version: number, request: ExportGoodsRequest): Promise<ExportFile> {
    return firstValueFrom(
      this.http.put<ExportFile>(`/api/exports/${id}/goods`, request, { headers: ifMatch(version) }),
    );
  }

  makeDoc(id: string, version: number, kind: ExportDocKind): Promise<ExportFile> {
    return firstValueFrom(
      this.http.post<ExportFile>(
        `/api/exports/${id}/docs/${kind}`,
        {},
        { headers: ifMatch(version) },
      ),
    );
  }

  declare(id: string, version: number): Promise<ExportFile> {
    return firstValueFrom(
      this.http.post<ExportFile>(`/api/exports/${id}/declare`, {}, { headers: ifMatch(version) }),
    );
  }
}
