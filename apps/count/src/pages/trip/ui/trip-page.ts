import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { boxLabel, checkBox, tripProgress, tripTitle } from '@sog/domain/shipping';
import { NetworkState, toApiError, WmsHost } from '@/shared/api';
import { TimePipe } from '@/shared/lib';
import { offlineNote, PullToRefresh, StateMessage } from '@/shared/ui';
import { ShippingApi } from '@/entities/shipping';
import { boxKey, BoxQueue } from '@/features/queue-box';
import { CodeField } from '@/features/scan-barcode';

type Trips = Awaited<ReturnType<ShippingApi['trips']>>['data'];

/** 상차: 상자 송장을 찍어 싣고, 모두 실으면 출발시킵니다. 다른 편의 상자는 옮길 문을 알려 줍니다. */
@Component({
  selector: 'cnt-trip-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TimePipe, CodeField, PullToRefresh, StateMessage],
  templateUrl: './trip-page.html',
  styleUrl: './trip-page.css',
})
export class TripPage {
  readonly tripId = input.required<string>();
  private readonly api = inject(ShippingApi);
  private readonly queue = inject(BoxQueue);
  protected readonly network = inject(NetworkState);

  protected readonly list = resource({
    params: () => ({ online: this.network.online() }),
    loader: () => this.api.trips(),
  });
  private readonly items = linkedSignal<Trips | undefined, Trips>({
    source: () => (this.list.hasValue() ? this.list.value().data : undefined),
    computation: (items, previous) => items ?? previous?.value ?? [],
  });

  /** 이 화면에서 실은 상자. 보낸 뒤 목록을 다시 받기 전까지 실은 것으로 봅니다. */
  private readonly scanned = signal<ReadonlySet<string>>(new Set());
  protected readonly refusal = computed(() => this.queue.refusal(this.tripId()));
  protected readonly trip = computed(() => {
    const trip = this.items().find((item) => item.id === this.tripId());
    if (!trip) return undefined;
    return {
      ...trip,
      loads: trip.loads.map((load) => {
        const loaded = Array.from({ length: load.boxes }, (_, i) => i + 1).filter((no) => {
          const key = boxKey(trip.id, no, load.deliveryId);
          return (
            load.loaded.includes(no) ||
            this.queue.queued(key) ||
            (this.scanned().has(key) && !this.refusal())
          );
        });
        return { ...load, loaded };
      }),
    };
  });
  protected readonly heading = computed(() => {
    const trip = this.trip();
    return trip ? tripTitle(trip) : '';
  });
  protected readonly progress = computed(() => {
    const trip = this.trip();
    return trip ? tripProgress(trip) : { loaded: 0, total: 0 };
  });
  protected readonly left = computed(() => this.progress().total - this.progress().loaded);

  protected readonly alert = signal<{ message: string; label: string } | null>(null);
  protected readonly notice = signal('');
  protected readonly leaving = signal(false);
  protected readonly departed = signal('');

  constructor() {
    const title = inject(Title);
    effect(() => {
      if (this.heading()) title.setTitle(`${this.heading()} 상차 · SoG 재고 실사`);
    });
    inject(WmsHost).onChange(['*', 'trips'], () => this.list.reload());
  }

  protected async scan(text: string): Promise<void> {
    const trip = this.trip();
    if (!trip) return;
    const result = checkBox(
      text,
      trip,
      this.items().filter((item) => item.id !== trip.id),
    );
    if (!result.ok) {
      this.alert.set(result);
      this.notice.set('');
      navigator.vibrate?.([60, 60, 60]);
      return;
    }
    const { deliveryId, no } = result;
    const load = trip.loads.find((item) => item.deliveryId === deliveryId)!;
    const label = boxLabel(load.code, no);
    try {
      await this.queue.loadBox(trip, deliveryId, label, no);
    } catch {
      this.alert.set({
        message: '기기에 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 찍어 주세요.',
        label,
      });
      return;
    }
    this.scanned.update((keys) => new Set(keys).add(boxKey(trip.id, no, deliveryId)));
    this.alert.set(null);
    this.notice.set(`${load.recipient} 상자 ${no} 실음`);
    navigator.vibrate?.(40);
  }

  /** 출발은 배송 상태를 함께 바꾸므로 연결된 상태에서만 합니다. */
  protected async depart(): Promise<void> {
    if (this.leaving() || this.left() > 0) return;
    this.leaving.set(true);
    try {
      // 상자를 실을 때마다 버전이 오르므로 가장 최근 것을 받아 보냅니다.
      const { data } = await this.api.trips();
      const trip = data.find((item) => item.id === this.tripId());
      if (trip) await this.api.depart(trip);
      this.departed.set(`${this.heading()}이(가) 출발했습니다.`);
    } catch (error) {
      this.alert.set({ message: toApiError(error).message, label: '' });
      this.list.reload();
    } finally {
      this.leaving.set(false);
    }
  }

  protected readonly refresh = async (): Promise<string | undefined> => {
    const result = await this.api.trips();
    this.list.set(result);
    return offlineNote(result);
  };
}
