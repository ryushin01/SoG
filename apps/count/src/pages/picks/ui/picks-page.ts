import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ORDER_STATUS_LABEL } from '@sog/domain';
import { NetworkState, WmsHost } from '@/shared/api';
import { AgoPipe, DayPipe } from '@/shared/lib';
import { offlineNote, PullToRefresh, StateMessage } from '@/shared/ui';
import { Progress } from '@/entities/count-task';
import { OperatorSession } from '@/entities/operator';
import { PickApi } from '@/entities/pick-order';

@Component({
  selector: 'cnt-picks-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AgoPipe, DayPipe, StateMessage, PullToRefresh, Progress],
  template: `
    <div class="page">
      <p class="caption">{{ session.operator()?.team }}</p>
      <h1 id="page-title" tabindex="-1" class="title">피킹</h1>
      @if (orders.hasValue() ? orders.value() : undefined; as result) {
        @if (result.fromCache) {
          <p class="offline" role="status">
            오프라인입니다. {{ result.savedAt | ago }} 받은 목록을 보여 줍니다. 집음 확인은 연결되면
            저장할 수 있습니다.
          </p>
        }
        <ul class="cards">
          @for (order of result.data; track order.id) {
            <li>
              <a class="card" [routerLink]="['/picks', order.id]">
                <span class="card__top">
                  <span class="mono">{{ order.code }}</span>
                  <span
                    class="pill"
                    [class.pill--warn]="order.status === 'picking'"
                    [class.pill--ok]="order.status === 'picked'"
                    [class.pill--stone]="order.status === 'reserved'"
                    >{{ label[order.status] }}</span
                  >
                </span>
                <span class="card__title">{{ order.customer }}</span>
                <span class="card__meta"
                  >{{ order.units }}개 · {{ order.lineCount }}품목 · 마감
                  {{ order.dueAt | day }}</span
                >
                <cnt-progress [done]="order.pickedAllocations" [total]="order.allocationCount" />
              </a>
            </li>
          } @empty {
            <li class="muted empty">
              배정된 출고 지시가 없습니다. 관리자가 배정하면 여기에 바로 나타납니다.
            </li>
          }
        </ul>
      } @else if (orders.error()) {
        <cnt-state-message
          kind="error"
          [message]="
            network.online()
              ? '출고 지시를 불러오지 못했습니다.'
              : '오프라인이고 기기에 받은 출고 지시가 없습니다. 처음 한 번은 연결이 필요합니다.'
          "
          (retry)="orders.reload()"
        />
      } @else {
        <cnt-state-message message="출고 지시를 불러오는 중입니다." />
      }
      <cnt-pull-to-refresh [refresh]="refresh" />
    </div>
  `,
  styles: `
    .title {
      margin: 0.25rem 0 1.5rem;
      font-size: clamp(2.25rem, 9vw, 3.5rem);
    }
    .title:focus {
      outline: none;
    }
    .offline {
      margin-bottom: 1rem;
      padding: 0.75rem 1rem;
      background: var(--stone);
      font-size: 0.875rem;
    }
    .cards {
      margin: 0;
      padding: 0;
      list-style: none;
      border-top: 1px solid var(--ink);
    }
    .card {
      display: grid;
      gap: 0.5rem;
      padding: 1.25rem 0.25rem;
      border-bottom: 1px solid var(--line);
      text-decoration: none;
    }
    .card:hover {
      background: var(--stone);
    }
    .card__top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 0.8125rem;
    }
    .card__title {
      font-size: 1.375rem;
      font-weight: 500;
      letter-spacing: -0.03em;
    }
    .card__meta {
      font-size: 0.875rem;
      color: var(--ink-soft);
    }
    .empty {
      padding: 1.5rem 0;
    }
  `,
})
export class PicksPage {
  protected readonly session = inject(OperatorSession);
  protected readonly network = inject(NetworkState);
  private readonly api = inject(PickApi);
  protected readonly label = ORDER_STATUS_LABEL;
  // 오프라인이면 기기에 받은 목록을 보여 줍니다(받은 적이 없으면 오류로 안내).
  // 연결 상태도 조건에 넣어, 다시 연결되면 바로 새로 받습니다(오프라인 안내가 남지 않게).
  protected readonly orders = resource({
    params: () => {
      const id = this.session.operatorId();
      return id ? { id, online: this.network.online() } : undefined;
    },
    loader: ({ params }) => this.api.list(params.id),
  });

  /** 당겨서 새로 고침·"다시 불러오기": 목록을 새로 받아 올 때까지 기다립니다. */
  protected readonly refresh = async (): Promise<string | undefined> => {
    const id = this.session.operatorId();
    if (!id) return undefined;
    const result = await this.api.list(id);
    this.orders.set(result);
    return offlineNote(result);
  };

  constructor() {
    inject(WmsHost).onChange(['*', 'orders'], () => this.orders.reload());
  }
}
