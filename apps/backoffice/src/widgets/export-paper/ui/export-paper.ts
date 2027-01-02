import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import type { ExportDocKind, ExportView } from '@sog/domain';
import { exportTotal } from '@sog/domain/exports';
import { sizeText } from '@sog/domain/shipping';
import { NumPipe, WonPipe } from '@/shared/lib';

const TITLE: Record<ExportDocKind, string> = {
  invoice: 'COMMERCIAL INVOICE',
  packing: 'PACKING LIST',
  origin: 'CERTIFICATE OF ORIGIN',
};

const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short' });

/** 수출 서류 한 장. 화면의 미리보기와 인쇄물이 같은 모양입니다. */
@Component({
  selector: 'sog-export-paper',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [NumPipe, WonPipe],
  templateUrl: './export-paper.html',
  styleUrl: './export-paper.css',
})
export class ExportPaper {
  readonly file = input.required<ExportView>();
  readonly kind = input.required<ExportDocKind>();
  protected readonly title = computed(() => TITLE[this.kind()]);
  protected readonly total = computed(() => exportTotal(this.file().goods));
  /** 만든 날. 아직 만들지 않은 서류는 날짜 자리를 비웁니다. */
  protected readonly date = computed(() => {
    const at = this.file().docs[this.kind()];
    return at ? date.format(new Date(at)) : '만들기 전';
  });
  protected readonly sizeText = sizeText;
}
