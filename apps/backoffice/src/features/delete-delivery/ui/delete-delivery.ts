import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import type { Delivery } from '@sog/domain';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { Dialog, Toaster } from '@/shared/ui';
import { DeliveryApi } from '@/entities/delivery';

/** 배송 삭제. 되돌릴 수 없으므로 한 번 더 묻고, 누가 지웠는지는 활동 기록에 남습니다. */
@Component({
  selector: 'sog-delete-delivery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog],
  template: `
    <button type="button" class="btn btn--danger" (click)="open.set(true)">삭제</button>
    <sog-dialog [(open)]="open" heading="배송 삭제">
      <div class="stack">
        <p>
          {{ delivery().recipient }}(으)로 가는 배송 {{ delivery().code }}을(를) 지웁니다. 지나온
          길도 함께 사라지고 되돌릴 수 없습니다.
        </p>
        @if (error(); as message) {
          <p class="field__error" role="alert">{{ message }}</p>
        }
        <div class="cluster">
          <button
            type="button"
            class="btn btn--danger"
            [disabled]="lock.pending()"
            (click)="remove()"
          >
            {{ lock.pending() ? '지우는 중…' : '지우기' }}
          </button>
          <button type="button" class="btn" (click)="open.set(false)">그대로 두기</button>
        </div>
      </div>
    </sog-dialog>
  `,
})
export class DeleteDelivery {
  readonly delivery = input.required<Delivery>();
  readonly deleted = output<void>();
  readonly conflicted = output<void>();
  private readonly api = inject(DeliveryApi);
  private readonly toaster = inject(Toaster);
  protected readonly lock = new SubmitLock();
  protected readonly open = signal(false);
  protected readonly error = signal<string | null>(null);

  protected remove(): void {
    void this.lock.run(async () => {
      this.error.set(null);
      const { code, id, version } = this.delivery();
      try {
        await this.api.remove(id, version);
        this.open.set(false);
        this.toaster.show(`${code}을(를) 지웠습니다.`, 'success');
        this.deleted.emit();
      } catch (error) {
        const apiError = toApiError(error);
        this.error.set(
          isVersionConflict(apiError)
            ? '그사이 다른 사람이 이 배송을 고쳤습니다. 최신 내용을 확인한 뒤 다시 지워 주세요.'
            : apiError.message,
        );
        if (isVersionConflict(apiError)) this.conflicted.emit();
      }
    });
  }
}
