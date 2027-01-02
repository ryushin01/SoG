import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import {
  applyEach,
  form,
  FormField,
  max,
  min,
  required,
  submit,
  validate,
} from '@angular/forms/signals';
import type { Transfer, WarehouseId, WarehouseItem } from '@sog/domain';
import { WAREHOUSE_LABEL, WAREHOUSES } from '@sog/domain/transfers';
import { idempotencyKey, SubmitLock, toApiError } from '@/shared/api';
import { FieldErrors, Toaster } from '@/shared/ui';
import { TransferApi } from '@/entities/transfer';

const KST = 9 * 3_600_000;
const MAX_LINES = 10;
/** 도착 예정은 나흘 뒤(한국 날짜)로 채워 둡니다. */
const inFourDays = () => new Date(Date.now() + KST + 4 * 86_400_000).toISOString().slice(0, 10);

/** 이동 만들기. 저장하면 바로 보낸 것으로 보고 나가는 창고의 재고에서 뺍니다. */
@Component({
  selector: 'sog-create-transfer-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, FieldErrors],
  templateUrl: './create-transfer-form.html',
  styleUrl: './create-transfer-form.css',
})
export class CreateTransferForm {
  readonly created = output<Transfer>();
  private readonly api = inject(TransferApi);
  private readonly toaster = inject(Toaster);
  private readonly key = idempotencyKey();
  protected readonly lock = new SubmitLock({ keepLockedOnSuccess: true });
  protected readonly serverError = signal<string | null>(null);
  protected readonly warehouses = WAREHOUSES.map((id) => ({ id, label: WAREHOUSE_LABEL[id] }));
  protected readonly maxLines = MAX_LINES;

  protected readonly model = signal<{
    from: WarehouseId;
    to: WarehouseId;
    eta: string;
    lines: { skuId: string; qty: number }[];
  }>({
    from: 'pyeongtaek',
    to: 'rotterdam',
    eta: inFourDays(),
    lines: [{ skuId: '', qty: 1 }],
  });
  private readonly from = computed(() => this.model().from);
  protected readonly stock = httpResource<{ items: WarehouseItem[] }>(
    () => `/api/warehouses/${this.from()}/items`,
  );
  protected readonly items = computed(() =>
    this.stock.hasValue() ? this.stock.value().items : [],
  );

  protected readonly form = form(this.model, (path) => {
    validate(path.to, ({ value, valueOf }) =>
      value() === valueOf(path.from)
        ? { kind: 'same', message: '보내는 창고와 다른 곳을 골라 주세요.' }
        : undefined,
    );
    required(path.eta, { message: '도착 예정을 입력해 주세요.' });
    applyEach(path.lines, (line) => {
      required(line.skuId, { message: '품목을 선택해 주세요.' });
      min(line.qty, 1, { message: '수량은 1 이상이어야 합니다.' });
      max(line.qty, ({ valueOf }) => this.freeOf(valueOf(line.skuId)) ?? 1_000_000, {
        message: '보내는 창고에 있는 것보다 많습니다.',
      });
    });
  });

  protected freeOf(skuId: string): number | undefined {
    return this.items().find((item) => item.skuId === skuId)?.free;
  }

  protected taken(skuId: string, index: number): boolean {
    return this.model().lines.some((line, i) => i !== index && line.skuId === skuId);
  }

  protected add(): void {
    this.model.update((value) => ({ ...value, lines: [...value.lines, { skuId: '', qty: 1 }] }));
  }

  protected remove(index: number): void {
    this.model.update((value) => ({ ...value, lines: value.lines.filter((_, i) => i !== index) }));
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void this.lock.run(async () => {
      let ok = false;
      await submit(this.form, async () => {
        this.serverError.set(null);
        const value = this.model();
        try {
          const made = await this.api.create(
            {
              ...value,
              eta: `${value.eta}T18:00:00+09:00`,
              lines: value.lines.map((line) => ({ ...line, qty: Number(line.qty) })),
            },
            this.key,
          );
          ok = true;
          this.toaster.show(`${made.code}을(를) 보냈습니다.`, 'success');
          this.created.emit(made);
        } catch (error) {
          this.serverError.set(toApiError(error).message);
          // 그사이 재고가 바뀌었을 수 있으니 새로 받습니다.
          this.stock.reload();
        }
        return undefined;
      });
      if (!ok) this.lock.release();
    });
  }
}
