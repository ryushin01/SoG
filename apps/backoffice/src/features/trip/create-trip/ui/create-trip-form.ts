import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { form, FormField, maxLength, min, required, submit } from '@angular/forms/signals';
import type { DeliveryList, PackView, Trip, TripView } from '@sog/domain';
import { cityOf } from '@sog/domain/deliveries';
import { tripTitle } from '@sog/domain/shipping';
import { idempotencyKey, SubmitLock, toApiError } from '@/shared/api';
import { FieldErrors, Toaster } from '@/shared/ui';
import { TripApi } from '@/entities/trip';

const KST = 9 * 3_600_000;
/** 출발은 두 시간 뒤 정각(한국 시간)으로 채워 둡니다. */
const inTwoHours = () =>
  `${new Date(Date.now() + KST + 2 * 3_600_000).toISOString().slice(0, 13)}:00`;

/** 운송편 만들기. 포장을 마치고 아직 다른 편에 없는 배송만 고를 수 있습니다. */
@Component({
  selector: 'sog-create-trip-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormField, FieldErrors],
  templateUrl: './create-trip-form.html',
  styleUrl: './create-trip-form.css',
})
export class CreateTripForm {
  readonly created = output<Trip>();
  private readonly api = inject(TripApi);
  private readonly toaster = inject(Toaster);
  private readonly key = idempotencyKey();
  protected readonly lock = new SubmitLock({ keepLockedOnSuccess: true });
  protected readonly serverError = signal<string | null>(null);

  private readonly deliveries = httpResource<DeliveryList>(() => '/api/deliveries');
  private readonly trips = httpResource<{ items: TripView[] }>(() => '/api/trips');
  private readonly packing = httpResource<{ items: PackView[] }>(() => '/api/packs');
  protected readonly options = computed(() => {
    if (!this.deliveries.hasValue() || !this.trips.hasValue() || !this.packing.hasValue())
      return undefined;
    const busy = new Set([
      ...this.packing.value().items.map((pack) => pack.deliveryId),
      ...this.trips
        .value()
        .items.filter((trip) => !trip.departedAt)
        .flatMap((trip) => trip.loads.map((load) => load.deliveryId)),
    ]);
    return this.deliveries
      .value()
      .items.filter((item) => item.stage === 'ready' && !busy.has(item.id))
      .map((item) => ({ ...item, city: cityOf(item.destination)?.name ?? item.destination }));
  });
  protected readonly picked = signal<ReadonlySet<string>>(new Set());
  protected readonly pickError = signal(false);

  protected readonly model = signal({ bound: '', vehicle: '', dock: 1, departAt: inTwoHours() });
  protected readonly form = form(this.model, (path) => {
    required(path.bound, { message: '가는 곳을 입력해 주세요.' });
    maxLength(path.bound, 20, { message: '가는 곳은 20자 이내로 입력해 주세요.' });
    required(path.vehicle, { message: '차량을 입력해 주세요.' });
    maxLength(path.vehicle, 20, { message: '차량은 20자 이내로 입력해 주세요.' });
    min(path.dock, 1, { message: '상차문은 1 이상이어야 합니다.' });
    required(path.departAt, { message: '출발 시각을 입력해 주세요.' });
  });

  protected toggle(id: string): void {
    this.pickError.set(false);
    this.picked.update((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.pickError.set(this.picked().size === 0);
    void this.lock.run(async () => {
      let ok = false;
      await submit(this.form, async () => {
        if (this.pickError()) return undefined;
        this.serverError.set(null);
        const value = this.model();
        try {
          const trip = await this.api.create(
            {
              ...value,
              dock: Number(value.dock),
              departAt: `${value.departAt}:00+09:00`,
              deliveryIds: [...this.picked()],
            },
            this.key,
          );
          ok = true;
          this.toaster.show(`${tripTitle(trip)}을(를) 만들었습니다.`, 'success');
          this.created.emit(trip);
        } catch (error) {
          this.serverError.set(toApiError(error).message);
        }
        return undefined;
      });
      if (!ok) this.lock.release();
    });
  }
}
