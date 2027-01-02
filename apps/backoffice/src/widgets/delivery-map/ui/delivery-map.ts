import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
import type { Delivery } from '@sog/domain';
import { ORIGIN } from '@sog/domain/deliveries';
import { FRAMES, project } from '../model/projection';
import { layoutRoutes } from '../model/routes';

/**
 * 배송 지도(2D). 땅은 미리 만든 그림이고 그 위에 길과 지금 위치를 그립니다.
 * 같은 내용이 아래 표에 글로 있으므로 그림 하나로 읽어 주고 안의 요소는 따로 읽지 않습니다.
 */
@Component({
  selector: 'sog-delivery-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="map" [style.aspect-ratio]="frame().width + ' / ' + frame().height">
      <img [src]="frame().src" alt="" />
      <svg
        role="img"
        [attr.viewBox]="'0 0 ' + frame().width + ' ' + frame().height"
        [attr.aria-label]="label()"
        [style.--size.px]="size()"
      >
        @for (route of routes(); track route.key) {
          <g [attr.data-route]="route.key">
            <path class="halo" [attr.d]="route.d" />
            <path class="line" [attr.d]="route.d" [attr.stroke]="route.color" />
            @for (stop of route.stops; track $index) {
              <circle
                class="stop"
                [attr.cx]="stop.x"
                [attr.cy]="stop.y"
                [attr.r]="stop.end ? 4.2 : 3.4"
                [attr.stroke]="route.color"
              />
            }
          </g>
        }
        @for (route of routes(); track route.key) {
          @for (dot of route.dots; track dot.id) {
            <circle
              class="dot"
              [attr.cx]="dot.x"
              [attr.cy]="dot.y"
              r="5.4"
              [attr.fill]="dot.color"
            />
          }
        }
        <rect
          class="origin"
          [attr.x]="origin()[0] - 5.5"
          [attr.y]="origin()[1] - 5.5"
          width="11"
          height="11"
        />
        <text class="name" [attr.x]="origin()[0] - 11" [attr.y]="origin()[1] - 8" text-anchor="end">
          {{ originName }}
        </text>
        @for (route of routes(); track route.key) {
          @if (route.labelled) {
            <text
              class="name"
              [attr.x]="route.label.x"
              [attr.y]="route.label.y"
              [attr.text-anchor]="route.label.anchor"
            >
              {{ route.label.name }}
            </text>
            <text
              class="note"
              [attr.x]="route.label.x"
              [attr.y]="route.label.y + size() * 1.05"
              [attr.text-anchor]="route.label.anchor"
            >
              {{ route.label.note }}
            </text>
          }
        }
      </svg>
    </div>
  `,
  styleUrl: './delivery-map.css',
})
export class DeliveryMap {
  readonly deliveries = input.required<readonly Delivery[]>();
  readonly area = input<keyof typeof FRAMES>('world');
  /** 위치를 어림할 때의 지금 */
  readonly now = input.required<Date>();
  protected readonly originName = ORIGIN.name;
  protected readonly frame = computed(() => FRAMES[this.area()]);
  /** 지도 좌표로 본 글자 크기 */
  protected readonly size = signal(11.5);
  protected readonly origin = computed(() => project(this.frame(), ORIGIN));
  protected readonly routes = computed(() =>
    layoutRoutes(this.deliveries(), this.frame(), this.now(), this.size()),
  );
  protected readonly label = computed(
    () =>
      `${ORIGIN.name}에서 ${this.area() === 'korea' ? '국내' : '해외'} ${new Set(this.deliveries().map((item) => item.destination)).size}개 도시로 가는 배송 ${this.deliveries().length}건의 지도`,
  );
}
