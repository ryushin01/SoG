import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import type { TripView } from '@sog/domain';
import { tripTitle } from '@sog/domain/shipping';
import { isVersionConflict, SubmitLock, toApiError } from '@/shared/api';
import { Dialog, Toaster } from '@/shared/ui';
import { TripApi } from '@/entities/trip';

/** 운송편 배정 지우기. 배송은 그대로 남아 다른 편에 다시 배정할 수 있습니다. */
@Component({
  selector: 'sog-delete-trip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dialog],
  template: `
    <button
      type="button"
      class="btn btn--small"
      [attr.aria-label]="title(trip()) + ' 배정 지우기'"
      (click)="open.set(true)"
    >
      배정 지우기
    </button>
    <sog-dialog [(open)]="open" heading="배정 지우기">
      <div class="stack">
        <p>
          {{ title(trip()) }}의 배정을 지웁니다. 배송 {{ trip().loads.length }}건은 그대로 남아 다른
          편에 배정할 수 있습니다.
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
            지우기
          </button>
          <button type="button" class="btn" (click)="open.set(false)">그대로 두기</button>
        </div>
      </div>
    </sog-dialog>
  `,
})
export class DeleteTrip {
  readonly trip = input.required<TripView>();
  private readonly api = inject(TripApi);
  private readonly toaster = inject(Toaster);
  protected readonly lock = new SubmitLock();
  protected readonly open = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly title = tripTitle;

  protected remove(): void {
    void this.lock.run(async () => {
      this.error.set(null);
      const trip = this.trip();
      try {
        await this.api.remove(trip.id, trip.version);
        this.open.set(false);
        this.toaster.show(`${tripTitle(trip)}의 배정을 지웠습니다.`, 'success');
      } catch (error) {
        const apiError = toApiError(error);
        // 목록은 변경 알림으로 이미 새로 받으므로, 바뀐 것을 보고 다시 누르게만 합니다.
        this.error.set(
          isVersionConflict(apiError)
            ? '그사이 현장에서 상자를 실었습니다. 실은 수를 확인한 뒤 다시 눌러 주세요.'
            : apiError.message,
        );
      }
    });
  }
}
