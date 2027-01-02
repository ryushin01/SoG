import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  max,
  maxLength,
  min,
  required,
  submit,
} from '@angular/forms/signals';
import type { TransferRow } from '@sog/domain';
import { TRANSFER_GROUP, TRANSFER_LABEL, WAREHOUSE_LABEL } from '@sog/domain/transfers';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { DateTimePipe, NumPipe } from '@/shared/lib';
import { FieldErrors, StatePill, Toaster } from '@/shared/ui';
import { LocationDirectory } from '@/entities/location';
import { TransferApi } from '@/entities/transfer';

/** 이동 한 건의 내용과 받기. 품목마다 받은 수량을 확인하면 받는 창고의 재고에 더합니다. */
@Component({
  selector: 'sog-receive-transfer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, DateTimePipe, NumPipe, FieldErrors, StatePill],
  templateUrl: './receive-transfer.html',
  styleUrl: './receive-transfer.css',
})
export class ReceiveTransfer {
  readonly transfer = input.required<TransferRow>();
  /** 저장했거나 그사이 바뀌어 목록을 다시 받아야 할 때 */
  readonly changed = output<void>();
  readonly finished = output<void>();
  private readonly api = inject(TransferApi);
  private readonly toaster = inject(Toaster);
  protected readonly directory = inject(LocationDirectory);
  protected readonly lock = new SubmitLock();
  protected readonly serverError = signal<string | null>(null);

  protected readonly warehouse = WAREHOUSE_LABEL;
  protected readonly label = computed(() => TRANSFER_LABEL[this.transfer().state]);
  protected readonly group = computed(() => TRANSFER_GROUP[this.transfer().state]);
  protected readonly home = computed(() => this.transfer().to === 'pyeongtaek');

  // 모두 받는 일이 가장 많아 보낸 수량으로 채워 둡니다.
  protected readonly model = linkedSignal({
    source: () => this.transfer().id,
    computation: () => ({
      lines: this.transfer().lines.map(({ skuId, qty }) => ({ skuId, qty, received: qty })),
      locationId: '',
      note: '',
    }),
  });
  protected readonly form = form(this.model, (path) => {
    applyEach(path.lines, (line) => {
      min(line.received, 0, { message: '0 이상이어야 합니다.' });
      max(line.received, ({ valueOf }) => valueOf(line.qty), {
        message: '보낸 수량보다 많습니다.',
      });
    });
    required(path.locationId, {
      message: '넣을 로케이션을 선택해 주세요.',
      when: () => this.home(),
    });
    maxLength(path.note, 120, { message: '메모는 120자 이내로 입력해 주세요.' });
  });
  protected readonly gap = computed(() =>
    this.model().lines.reduce((sum, line) => sum + line.qty - Number(line.received), 0),
  );

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.lock.run(async () => {
      await submit(this.form, async () => {
        this.serverError.set(null);
        const { id, version, code } = this.transfer();
        const value = this.model();
        try {
          await this.api.receive(id, version, {
            lines: value.lines.map((line) => ({
              skuId: line.skuId,
              received: Number(line.received),
            })),
            locationId: this.home() ? value.locationId : null,
            note: value.note,
          });
          this.toaster.show(`${code}을(를) 받았습니다.`, 'success');
          this.finished.emit();
        } catch (error) {
          const apiError = toApiError(error);
          this.serverError.set(
            isVersionConflict(apiError)
              ? '그사이 다른 사람이 이 이동을 받았습니다. 최신 내용을 확인해 주세요.'
              : apiError.message,
          );
        }
        this.changed.emit();
        return undefined;
      });
    });
  }
}
