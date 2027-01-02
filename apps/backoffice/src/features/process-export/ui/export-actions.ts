import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { ExportDocKind, ExportView } from '@sog/domain';
import { EXPORT_DOC_LABEL, EXPORT_DOCS } from '@sog/domain/exports';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { StatePill, Toaster } from '@/shared/ui';
import { ExportApi } from '@/entities/export-file';

const NOTE: Record<ExportDocKind, string> = {
  invoice: '품목·단가·금액',
  packing: '상자마다 담은 것과 무게',
  origin: '모든 품목의 원산지를 적어야 함',
};

/** 서류 세 장의 상태. 이름을 누르면 미리 보고, 아직 없는 서류는 여기서 만듭니다. */
@Component({
  selector: 'sog-export-actions',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatePill],
  template: `
    <ul class="docs">
      @for (doc of docs(); track doc.kind) {
        <li class="doc">
          <button
            type="button"
            class="doc__name"
            [attr.aria-pressed]="shown() === doc.kind"
            (click)="show.emit(doc.kind)"
          >
            <strong>{{ doc.label }}</strong>
            <span class="muted">{{ doc.note }}</span>
          </button>
          @if (doc.at) {
            <sog-state-pill group="done" label="준비됨" />
          } @else if (editable()) {
            <button
              type="button"
              class="btn btn--small"
              [attr.aria-label]="doc.label + (held() ? ' 다시 내기' : ' 만들기')"
              [disabled]="lock.pending() || busy()"
              (click)="make(doc.kind)"
            >
              {{ held() ? '다시 내기' : '만들기' }}
            </button>
          } @else {
            <sog-state-pill group="ready" label="없음" />
          }
        </li>
      }
    </ul>
  `,
  styles: `
    .docs {
      margin: 0 0 2rem;
      padding: 0;
      list-style: none;
    }
    .doc {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      border-block-end: 1px solid var(--line);
    }
    .doc__name {
      display: grid;
      flex: 1;
      padding: 0.75rem 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .doc__name:hover strong {
      text-decoration: underline;
    }
    .doc__name span {
      font-size: 0.875rem;
    }
  `,
})
export class ExportActions {
  readonly file = input.required<ExportView>();
  readonly shown = input.required<ExportDocKind>();
  /** 최신 내용을 받는 중이면 옛 버전으로 누르지 않게 막습니다. */
  readonly busy = input(false);
  readonly show = output<ExportDocKind>();
  readonly changed = output<void>();
  private readonly api = inject(ExportApi);
  private readonly toaster = inject(Toaster);
  protected readonly lock = new SubmitLock();

  protected readonly held = computed(() => this.file().state === 'held');
  protected readonly editable = computed(() => this.held() || this.file().state === 'preparing');
  protected readonly docs = computed(() =>
    EXPORT_DOCS.map((kind) => ({
      kind,
      label: EXPORT_DOC_LABEL[kind],
      note: NOTE[kind],
      at: this.file().docs[kind],
    })),
  );

  protected make(kind: ExportDocKind): void {
    void this.lock.run(async () => {
      const { deliveryId, version } = this.file();
      try {
        await this.api.makeDoc(deliveryId, version, kind);
        this.toaster.show(`${EXPORT_DOC_LABEL[kind]}을(를) 만들었습니다.`, 'success');
        this.show.emit(kind);
      } catch (error) {
        const apiError = toApiError(error);
        this.toaster.show(
          isVersionConflict(apiError)
            ? '그사이 다른 사람이 서류를 고쳤습니다. 최신 내용을 확인해 주세요.'
            : apiError.message,
          'error',
        );
      }
      this.changed.emit();
    });
  }
}
