import { httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import {
  form,
  FormField,
  max,
  maxLength,
  min,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import type { GoodsReturn, Page, ReturnReason, SkuSummary } from '@sog/domain';
import { RETURN_REASON_LABEL, RETURN_REASONS } from '@sog/domain/returns';
import { idempotencyKey, SubmitLock, toApiError } from '@/shared/api';
import { FieldErrors, Toaster } from '@/shared/ui';
import { ReturnApi } from '@/entities/goods-return';
import { skuOptionsRequest } from '@/entities/sku';

const KST = 9 * 3_600_000;
/** 들어올 날은 사흘 뒤(한국 날짜)로 채워 둡니다. */
const inThreeDays = () => new Date(Date.now() + KST + 3 * 86_400_000).toISOString().slice(0, 10);

/** 반품 등록. 물건이 아직 돌아오는 중일 때 미리 적어 두고, 들어오면 입고를 확인합니다. */
@Component({
  selector: 'sog-create-return-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, FieldErrors],
  templateUrl: './create-return-form.html',
  styleUrl: './create-return-form.css',
})
export class CreateReturnForm {
  readonly created = output<GoodsReturn>();
  private readonly api = inject(ReturnApi);
  private readonly toaster = inject(Toaster);
  private readonly key = idempotencyKey();
  protected readonly lock = new SubmitLock({ keepLockedOnSuccess: true });
  protected readonly serverError = signal<string | null>(null);
  protected readonly skus = httpResource<Page<SkuSummary>>(() => skuOptionsRequest());
  protected readonly reasons = RETURN_REASONS.map((id) => ({ id, label: RETURN_REASON_LABEL[id] }));

  protected readonly model = signal<{
    sender: string;
    skuId: string;
    qty: number;
    reason: ReturnReason | '';
    place: string;
    expectedAt: string;
  }>({ sender: '', skuId: '', qty: 1, reason: '', place: '', expectedAt: inThreeDays() });
  protected readonly form = form(this.model, (path) => {
    required(path.sender, { message: '보낸 곳을 입력해 주세요.' });
    maxLength(path.sender, 40, { message: '보낸 곳은 40자 이내로 입력해 주세요.' });
    required(path.skuId, { message: '품목을 선택해 주세요.' });
    min(path.qty, 1, { message: '수량은 1 이상이어야 합니다.' });
    max(path.qty, 1_000_000, { message: '수량이 너무 큽니다.' });
    validate(path.reason, ({ value }) =>
      value() ? undefined : { kind: 'required', message: '까닭을 선택해 주세요.' },
    );
    required(path.place, { message: '지금 위치를 입력해 주세요.' });
    maxLength(path.place, 40, { message: '지금 위치는 40자 이내로 입력해 주세요.' });
    required(path.expectedAt, { message: '들어올 날을 입력해 주세요.' });
  });

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.lock.run(async () => {
      let ok = false;
      await submit(this.form, async () => {
        this.serverError.set(null);
        const { reason, ...value } = this.model();
        if (!reason) return undefined;
        try {
          const made = await this.api.create(
            {
              ...value,
              reason,
              qty: Number(value.qty),
              expectedAt: `${value.expectedAt}T18:00:00+09:00`,
            },
            this.key,
          );
          ok = true;
          this.toaster.show(`${made.code}을(를) 등록했습니다.`, 'success');
          this.created.emit(made);
        } catch (error) {
          this.serverError.set(toApiError(error).message);
        }
        return undefined;
      });
      if (!ok) this.lock.release();
    });
  }
}
