import { DOCUMENT } from '@angular/common';
import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import type { ExportDocKind, ExportView } from '@sog/domain';
import { EXPORT_DOC_LABEL, EXPORT_DOCS } from '@sog/domain/exports';
import { SubmitLock, toApiError, WmsHost } from '@/shared/api';
import { DateTimePipe } from '@/shared/lib';
import { Dialog, PageHeader, StateMessage, Toaster } from '@/shared/ui';
import { CustomsBadge, ExportApi } from '@/entities/export-file';
import { UserNamePipe } from '@/entities/user';
import { ExportGoodsForm } from '@/features/edit-export-goods';
import { ExportActions } from '@/features/process-export';
import { ExportPaper } from '@/widgets/export-paper';

/** 수출 서류: 미리보기, 서류 만들기, 품목 정보 고치기, 수출 신고. 인쇄하면 서류 세 장만 나옵니다. */
@Component({
  selector: 'sog-export-docs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    DateTimePipe,
    Dialog,
    PageHeader,
    StateMessage,
    CustomsBadge,
    UserNamePipe,
    ExportGoodsForm,
    ExportActions,
    ExportPaper,
  ],
  templateUrl: './export-docs-page.html',
  styleUrl: './export-docs-page.css',
})
export class ExportDocsPage {
  readonly deliveryId = input.required<string>();
  private readonly api = inject(ExportApi);
  private readonly toaster = inject(Toaster);
  protected readonly kinds = EXPORT_DOCS;
  protected readonly label = EXPORT_DOC_LABEL;
  protected readonly shown = signal<ExportDocKind>('invoice');
  protected readonly editOpen = signal(false);
  protected readonly lock = new SubmitLock();

  protected readonly detail = httpResource<ExportView>(
    () => `/api/exports/${encodeURIComponent(this.deliveryId())}`,
  );
  protected readonly data = linkedSignal<ExportView | undefined, ExportView | undefined>({
    source: () => (this.detail.hasValue() ? this.detail.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly log = computed(() => [...(this.data()?.log ?? [])].reverse());
  protected readonly canEdit = computed(() =>
    ['preparing', 'held'].includes(this.data()?.state ?? ''),
  );
  /** 신고할 수 없는 까닭. 단추 옆에 적어 무엇이 모자란지 알려 줍니다. */
  protected readonly blocked = computed(() => {
    const file = this.data();
    if (!file || file.state !== 'preparing') return '';
    if (file.packing) return '포장을 마치면 서류를 만들 수 있습니다.';
    const missing = EXPORT_DOCS.filter((kind) => !file.docs[kind]);
    return missing.length
      ? `${missing.map((kind) => EXPORT_DOC_LABEL[kind]).join(', ')}을(를) 만들면 신고할 수 있습니다.`
      : '';
  });

  constructor() {
    const title = inject(Title);
    effect(() => {
      const file = this.data();
      if (file) title.setTitle(`${file.code} 수출 서류 · SoG 백오피스`);
    });
    inject(WmsHost).onChange(['*', 'exports', 'deliveries', 'packs'], () => this.detail.reload());
    // 인쇄할 때 메뉴·머리글을 감추는 표시. 이 화면을 떠나면 지웁니다.
    const body = inject(DOCUMENT).body;
    body.classList.add('print-labels', 'print-paper');
    inject(DestroyRef).onDestroy(() => body.classList.remove('print-labels', 'print-paper'));
  }

  protected declare(file: ExportView): void {
    void this.lock.run(async () => {
      try {
        const next = await this.api.declare(file.deliveryId, file.version);
        this.toaster.show(`수출을 신고했습니다. 신고 번호 ${next.declarationNo}`, 'success');
      } catch (error) {
        this.toaster.show(toApiError(error).message, 'error');
      }
      this.detail.reload();
    });
  }

  protected print(): void {
    window.print();
  }
}
