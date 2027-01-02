import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { tripProgress, tripTitle } from '@sog/domain/shipping';
import { NetworkState, WmsHost } from '@/shared/api';
import { AgoPipe, TimePipe } from '@/shared/lib';
import { offlineNote, PullToRefresh, StateMessage } from '@/shared/ui';
import { Progress } from '@/entities/count-task';
import { OperatorSession } from '@/entities/operator';
import { ShippingApi } from '@/entities/shipping';
import { boxKey, BoxQueue } from '@/features/queue-box';

/** 포장할 배송과 상차할 운송편. 누구나 이어서 할 수 있게 담당을 나누지 않습니다. */
@Component({
  selector: 'cnt-packs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AgoPipe, TimePipe, StateMessage, PullToRefresh, Progress],
  templateUrl: './packs-page.html',
  styleUrl: './packs-page.css',
})
export class PacksPage {
  private readonly api = inject(ShippingApi);
  private readonly queue = inject(BoxQueue);
  protected readonly session = inject(OperatorSession);
  protected readonly network = inject(NetworkState);

  // 연결 상태도 조건에 넣어, 다시 연결되면 바로 새로 받습니다.
  protected readonly work = resource({
    params: () => ({ online: this.network.online() }),
    loader: () => this.fetch(),
  });
  protected readonly data = computed(() => (this.work.hasValue() ? this.work.value() : undefined));

  /** 오프라인에서 닫아 아직 보내지 않은 상자도 닫은 것으로 셉니다. */
  protected readonly packs = computed(() =>
    (this.data()?.packs ?? [])
      .map((pack) => ({
        ...pack,
        done: pack.boxes.filter((box) => box.closedAt || this.queue.queued(boxKey(pack.id, box.no)))
          .length,
      }))
      .filter((pack) => pack.done < pack.boxes.length),
  );
  protected readonly trips = computed(() =>
    (this.data()?.trips ?? []).map((trip) => ({
      ...trip,
      title: tripTitle(trip),
      ...tripProgress(trip),
    })),
  );

  constructor() {
    inject(WmsHost).onChange(['*', 'packs', 'trips', 'deliveries'], () => this.work.reload());
  }

  private async fetch() {
    const [packs, trips] = await Promise.all([this.api.packs(), this.api.trips()]);
    return {
      packs: packs.data,
      trips: trips.data,
      fromCache: packs.fromCache || trips.fromCache,
      savedAt: packs.savedAt,
    };
  }

  protected readonly refresh = async (): Promise<string | undefined> => {
    const result = await this.fetch();
    this.work.set(result);
    return offlineNote(result);
  };
}
