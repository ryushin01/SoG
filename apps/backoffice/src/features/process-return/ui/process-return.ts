import { httpResource } from '@angular/common/http';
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
import { form, FormField, maxLength, min, required, submit } from '@angular/forms/signals';
import type { ReturnRow, SkuDetail } from '@sog/domain';
import { RETURN_REASON_LABEL, returnOutcome, returnPlace } from '@sog/domain/returns';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { DateTimePipe, NumPipe } from '@/shared/lib';
import { FieldErrors, Toaster } from '@/shared/ui';
import { ReturnApi, ReturnBadge } from '@/entities/goods-return';
import { LocationDirectory } from '@/entities/location';

/**
 * 반품 한 건의 내용과 처리. 돌아오는 중이면 입고를 확인하고, 들어온 것은 재입고·격리·폐기로 나눠 검수를 마칩니다.
 * 재입고한 수량은 서버가 고른 로케이션의 재고에 바로 더합니다.
 */
@Component({
  selector: 'sog-process-return',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, DateTimePipe, NumPipe, FieldErrors, ReturnBadge],
  templateUrl: './process-return.html',
  styleUrl: './process-return.css',
})
export class ProcessReturn {
  readonly item = input.required<ReturnRow>();
  /** 저장했거나 그사이 바뀌어 목록을 다시 받아야 할 때 */
  readonly changed = output<void>();
  /** 검수를 마쳤거나 지워 창을 닫아도 될 때 */
  readonly finished = output<void>();
  private readonly api = inject(ReturnApi);
  private readonly toaster = inject(Toaster);
  protected readonly directory = inject(LocationDirectory);
  protected readonly lock = new SubmitLock();
  protected readonly serverError = signal<string | null>(null);
  protected readonly asking = signal(false);

  protected readonly reason = computed(() => RETURN_REASON_LABEL[this.item().reason]);
  protected readonly place = computed(() => returnPlace(this.item()));
  protected readonly outcome = computed(() => returnOutcome(this.item(), this.item().unit));

  private readonly sku = httpResource<SkuDetail>(() =>
    this.item().stage === 'waiting' ? `/api/skus/${this.item().skuId}` : undefined,
  );
  private readonly stocks = computed(() => (this.sku.hasValue() ? this.sku.value().stocks : []));

  // 모두 재입고하는 일이 가장 많아 그렇게 채워 둡니다. 같은 반품의 새 버전이 와도 적던 것을 지우지 않습니다.
  protected readonly model = linkedSignal({
    source: () => this.item().id,
    computation: () => ({
      restocked: this.item().qty,
      quarantined: 0,
      discarded: 0,
      locationId: '',
      note: '',
    }),
  });
  protected readonly form = form(this.model, (path) => {
    min(path.restocked, 0, { message: '0 이상이어야 합니다.' });
    min(path.quarantined, 0, { message: '0 이상이어야 합니다.' });
    min(path.discarded, 0, { message: '0 이상이어야 합니다.' });
    required(path.locationId, {
      message: '재입고할 로케이션을 선택해 주세요.',
      when: ({ valueOf }) => Number(valueOf(path.restocked)) > 0,
    });
    maxLength(path.note, 120, { message: '메모는 120자 이내로 입력해 주세요.' });
  });

  /** 나눠 적은 수량의 합이 반품 수량과 얼마나 다른지 */
  private readonly left = computed(() => {
    const { restocked, quarantined, discarded } = this.model();
    return this.item().qty - Number(restocked) - Number(quarantined) - Number(discarded);
  });
  protected readonly balance = computed(() => {
    const left = this.left();
    if (left === 0) return '수량이 맞습니다.';
    return left > 0
      ? `${left}${this.item().unit} 남았습니다.`
      : `${-left}${this.item().unit} 많습니다.`;
  });

  /** 이미 이 품목이 있는 로케이션은 지금 수량을 함께 보여 줍니다. */
  protected holds(locationId: string): string {
    const stock = this.stocks().find((item) => item.locationId === locationId);
    return stock ? ` · 지금 ${stock.onHand}${this.item().unit}` : '';
  }

  protected arrive(): void {
    this.save(async ({ id, version, code }) => {
      await this.api.arrive(id, version);
      this.toaster.show(`${code}이(가) 들어왔습니다. 검수해 주세요.`, 'success');
    });
  }

  protected remove(): void {
    this.save(async ({ id, version, code }) => {
      await this.api.remove(id, version);
      this.toaster.show(`${code}을(를) 지웠습니다.`, 'success');
      this.finished.emit();
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    void submit(this.form, async () => {
      if (this.left() !== 0) {
        this.serverError.set(
          `재입고·격리·폐기를 더하면 ${this.item().qty}${this.item().unit}여야 합니다.`,
        );
        return undefined;
      }
      const value = this.model();
      const restocked = Number(value.restocked);
      await this.save(async ({ id, version, code }) => {
        await this.api.inspect(id, version, {
          restocked,
          quarantined: Number(value.quarantined),
          discarded: Number(value.discarded),
          locationId: restocked > 0 ? value.locationId : null,
          note: value.note,
        });
        this.toaster.show(`${code}의 검수를 마쳤습니다.`, 'success');
        this.finished.emit();
      });
      return undefined;
    });
  }

  private save(run: (item: ReturnRow) => Promise<void>): Promise<void> {
    return this.lock.run(async () => {
      this.serverError.set(null);
      try {
        await run(this.item());
        this.changed.emit();
      } catch (error) {
        const apiError = toApiError(error);
        const stale = isVersionConflict(apiError);
        this.serverError.set(
          stale
            ? '그사이 다른 사람이 이 반품을 고쳤습니다. 최신 내용을 확인한 뒤 다시 해 주세요.'
            : apiError.message,
        );
        if (stale) this.changed.emit();
      }
    });
  }
}
