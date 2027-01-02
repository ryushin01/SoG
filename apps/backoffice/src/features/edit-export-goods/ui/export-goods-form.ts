import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  applyEach,
  form,
  FormField,
  maxLength,
  min,
  pattern,
  required,
  submit,
} from '@angular/forms/signals';
import type { ExportView } from '@sog/domain';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { FieldErrors, Toaster } from '@/shared/ui';
import { ExportApi } from '@/entities/export-file';

/** 서류에 적을 품목 정보. 수량은 포장이나 배송에서 오므로 분류·원산지·단가만 고칩니다. */
@Component({
  selector: 'sog-export-goods-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, FieldErrors],
  templateUrl: './export-goods-form.html',
  styleUrl: './export-goods-form.css',
})
export class ExportGoodsForm {
  readonly file = input.required<ExportView>();
  readonly saved = output<void>();
  readonly conflicted = output<void>();
  private readonly api = inject(ExportApi);
  private readonly toaster = inject(Toaster);
  protected readonly lock = new SubmitLock();
  protected readonly serverError = signal<string | null>(null);

  // 같은 배송의 새 버전이 와도 적던 글을 지우지 않습니다.
  protected readonly model = linkedSignal({
    source: () => this.file().deliveryId,
    computation: () => ({ goods: this.file().goods.map((item) => ({ ...item })) }),
  });
  protected readonly form = form(this.model, (path) => {
    applyEach(path.goods, (item) => {
      required(item.hs, { message: '품목 분류를 입력해 주세요.' });
      pattern(item.hs, /^\d{4}\.\d{2}$/, { message: '8544.42처럼 여섯 자리로 적어 주세요.' });
      required(item.origin, { message: '원산지를 입력해 주세요.' });
      maxLength(item.origin, 30, { message: '원산지는 30자 이내로 입력해 주세요.' });
      min(item.unitPrice, 1, { message: '단가는 1원 이상이어야 합니다.' });
    });
  });

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.lock.run(async () => {
      await submit(this.form, async () => {
        this.serverError.set(null);
        const { deliveryId, version } = this.file();
        try {
          await this.api.saveGoods(deliveryId, version, {
            goods: this.model().goods.map((item) => ({
              ...item,
              unitPrice: Number(item.unitPrice),
            })),
          });
          this.toaster.show('품목 정보를 고쳤습니다. 서류를 다시 만들어 주세요.', 'success');
          this.saved.emit();
        } catch (error) {
          const apiError = toApiError(error);
          const stale = isVersionConflict(apiError);
          this.serverError.set(
            stale
              ? '그사이 다른 사람이 서류를 고쳤습니다. 최신 내용을 확인한 뒤 다시 저장해 주세요.'
              : apiError.message,
          );
          if (stale) this.conflicted.emit();
        }
        return undefined;
      });
    });
  }
}
