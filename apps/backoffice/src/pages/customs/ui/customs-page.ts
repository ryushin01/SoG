import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, linkedSignal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ExportList, ExportRow } from '@sog/domain';
import { lateText } from '@sog/domain/deliveries';
import { CUSTOMS_LABEL, EXPORT_DOC_LABEL, EXPORT_DOCS } from '@sog/domain/exports';
import { WmsHost } from '@/shared/api';
import { downloadCsv, today } from '@/shared/lib';
import { PageHeader, StateMessage } from '@/shared/ui';
import { CustomsBadge } from '@/entities/export-file';

/** 통관: 해외로 가는 배송의 서류와 세관 진행. 할 일이 있는 것만 보여 줍니다. */
@Component({
  selector: 'sog-customs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, PageHeader, StateMessage, CustomsBadge],
  templateUrl: './customs-page.html',
  styleUrl: './customs-page.css',
})
export class CustomsPage {
  protected readonly docCount = EXPORT_DOCS.length;
  protected readonly list = httpResource<ExportList>(() => '/api/exports');
  // 다시 받는 동안에도 앞의 목록을 보여 줍니다.
  protected readonly data = linkedSignal<ExportList | undefined, ExportList | undefined>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });

  constructor() {
    inject(WmsHost).onChange(['*', 'exports', 'deliveries', 'packs', 'trips'], () =>
      this.list.reload(),
    );
  }

  protected readonly time = lateText;

  /** 다음에 할 일. 서류 화면으로 가는 단추의 글자이고, 없으면 기다리는 까닭을 적습니다. */
  protected next(row: ExportRow): { action?: string; text?: string } {
    if (row.state === 'held')
      return {
        action: row.missing ? `${EXPORT_DOC_LABEL[row.missing]} 다시 내기` : '서류 보기',
      };
    if (row.state === 'preparing')
      return { action: row.ready === EXPORT_DOCS.length ? '수출 신고' : '서류 만들기' };
    return { text: row.state === 'declared' ? '세관 확인 대기' : '-' };
  }

  protected exportCsv(): void {
    downloadCsv(
      `sog-customs-${today()}.csv`,
      ['송장', '받는 곳', '도착 도시', '상태', '서류', '신고 번호'],
      (this.data()?.items ?? []).map((row) => [
        row.code,
        row.recipient,
        row.city,
        CUSTOMS_LABEL[row.state],
        `${row.ready}/${EXPORT_DOCS.length}`,
        row.declarationNo ?? '',
      ]),
    );
  }
}
