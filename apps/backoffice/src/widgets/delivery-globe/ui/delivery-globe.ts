import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  type ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
  ViewEncapsulation,
} from '@angular/core';
import type { Delivery } from '@sog/domain';
import { deliveryLabel, deliveryPlace, ORIGIN } from '@sog/domain/deliveries';
import { type GlobeScene, loadEngine } from '../model/engine';
import { globeData } from '../model/globe-data';

/**
 * 배송 지도(3D). 소개 화면의 지구본에 실제 배송의 길과 지금 자리를 그립니다. 잡고 돌리고, 길을 누르면 그 배송을 엽니다.
 * 같은 내용이 아래 표와 목록에 글로 있으므로 그림 하나로 읽어 줍니다.
 */
@Component({
  selector: 'sog-delivery-globe',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div
      #area
      class="area"
      role="img"
      [attr.aria-label]="label()"
      (pointerdown)="press($event)"
      (pointermove)="hover($event)"
      (pointerleave)="tip.set(null)"
      (pointerup)="open($event)"
    >
      <canvas #canvas></canvas>
      <div #labels class="labels" aria-hidden="true"></div>
      @if (tip(); as t) {
        <div class="tip" aria-hidden="true" [style.left.px]="t.x" [style.top.px]="t.y">
          <b>{{ t.item.recipient }}</b>
          <span>{{ status(t.item) }} · {{ place(t.item) }}</span>
        </div>
      }
    </div>
  `,
  styleUrl: './delivery-globe.css',
  // 도시 이름표는 엔진이 만들어 넣어 부품의 표시가 붙지 않습니다. 대신 모든 규칙을 부품 이름 아래에 둡니다.
  encapsulation: ViewEncapsulation.None,
})
export class DeliveryGlobe {
  readonly deliveries = input.required<readonly Delivery[]>();
  /** 위치를 어림할 때의 지금 */
  readonly now = input.required<Date>();
  /** 길을 누르면 그 배송의 id */
  readonly picked = output<string>();
  /** 이 기기에서 그릴 수 없을 때 */
  readonly unavailable = output();

  private readonly area = viewChild.required<ElementRef<HTMLElement>>('area');
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly labels = viewChild.required<ElementRef<HTMLElement>>('labels');
  private readonly ready = signal(false);
  private scene: GlobeScene | null = null;
  private pressed = { x: 0, y: 0 };

  protected readonly tip = signal<{ x: number; y: number; item: Delivery } | null>(null);
  protected readonly status = deliveryLabel;
  protected readonly place = deliveryPlace;
  protected readonly label = computed(
    () =>
      `${ORIGIN.name}에서 해외 ${new Set(this.deliveries().map((item) => item.destination)).size}개 도시로 가는 배송 ${this.deliveries().length}건의 지구본`,
  );
  private readonly data = computed(() => globeData(this.deliveries(), this.now()));

  constructor() {
    let gone = false;
    afterNextRender(async () => {
      const usable = await loadEngine();
      if (gone) return;
      if (usable) this.ready.set(true);
      else this.unavailable.emit();
    });
    // 자료가 바뀌면 보던 각도 그대로 다시 그립니다.
    effect(() => {
      const data = this.data();
      if (!this.ready() || !window.NetScene) return;
      const view = this.scene?.view();
      this.scene?.dispose();
      this.scene = window.NetScene(this.canvas().nativeElement, {
        data,
        labels: this.labels().nativeElement,
        pointer: this.area().nativeElement,
        dist: 39,
        shiftX: 0,
        shiftY: 0,
        view,
      });
      if (!this.scene) this.unavailable.emit();
    });
    inject(DestroyRef).onDestroy(() => {
      gone = true;
      this.scene?.dispose();
    });
  }

  private at(event: MouseEvent): Delivery | undefined {
    const id = this.scene?.pick(event.clientX, event.clientY);
    return id ? this.deliveries().find((item) => item.id === id) : undefined;
  }

  protected press(event: PointerEvent): void {
    this.pressed = { x: event.clientX, y: event.clientY };
    this.tip.set(null);
  }

  protected hover(event: PointerEvent): void {
    if (event.buttons || event.pointerType !== 'mouse') return;
    const item = this.at(event);
    const box = this.area().nativeElement.getBoundingClientRect();
    this.tip.set(item ? { x: event.clientX - box.left, y: event.clientY - box.top, item } : null);
  }

  protected open(event: PointerEvent): void {
    // 돌리려고 끈 것은 누른 것이 아닙니다. 키보드로는 아래 표와 목록의 링크로 같은 배송을 엽니다.
    if (Math.hypot(event.clientX - this.pressed.x, event.clientY - this.pressed.y) > 5) return;
    const item = this.at(event);
    if (item) this.picked.emit(item.id);
  }
}
