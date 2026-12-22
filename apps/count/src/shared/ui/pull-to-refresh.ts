import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';

/** 이만큼(px) 넘게 당겼다 놓으면 새로 고칩니다. */
const THRESHOLD = 64;
/** 안내가 따라 내려오는 최대 거리(px) */
const MAX_PULL = 96;

/** 네트워크가 안 돼 기기 사본으로 대신했을 때의 안내. 화면의 refresh가 돌려주면 "새로 고쳤습니다" 대신 알립니다. */
export function offlineNote(result: { fromCache: boolean }): string | undefined {
  return result.fromCache ? '오프라인이라 기기에 받아 둔 내용을 보여 줍니다.' : undefined;
}

/**
 * 당겨서 새로 고침. 화면 맨 위에서 아래로 당겼다 놓으면 `refresh`를 부르고, 같은 일을 하는
 * "다시 불러오기" 버튼(키보드·스크린리더용)과 진행·결과 안내(`role="status"`)를 함께 둡니다.
 * 화면 끝에 한 번 넣습니다. 보낼함(기기에 남은 실사 기록)은 건드리지 않고 `refresh`가 하는 일만 합니다.
 */
@Component({
  selector: 'cnt-pull-to-refresh',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    // 문서 전체가 스크롤되므로 문서에서 터치를 듣습니다(브라우저 기본 당김은 styles.css의 overscroll-behavior로 끔).
    '(document:touchstart)': 'start($event)',
    '(document:touchmove)': 'move($event)',
    '(document:touchend)': 'end()',
    '(document:touchcancel)': 'cancel()',
  },
  template: `
    <!-- 같은 내용을 아래 role="status"가 읽어 주므로 당김 안내는 스크린리더에서 숨깁니다. -->
    <p
      class="pull"
      aria-hidden="true"
      [class.pull--on]="pull() > 0 || busy()"
      [style.--pull.px]="pull()"
    >
      {{ hint() }}
    </p>
    <div class="again">
      <button type="button" class="btn" [attr.aria-disabled]="busy()" (click)="run()">
        다시 불러오기
      </button>
      <p class="again__status" role="status">{{ status() }}</p>
    </div>
  `,
  styles: `
    .pull {
      position: fixed;
      inset-block-start: calc(var(--bar) + 0.5rem);
      inset-inline-start: 50%;
      z-index: 9;
      margin: 0;
      padding: 0.375rem 0.875rem;
      border: 1px solid var(--ink);
      border-radius: 999px;
      background: var(--paper);
      font-family: var(--font-mono);
      font-size: 0.75rem;
      letter-spacing: -0.02em;
      white-space: nowrap;
      opacity: 0;
      pointer-events: none;

      /* 당긴 거리만큼 따라 내려옵니다. */
      transform: translate(-50%, calc(var(--pull, 0) - 1rem));
    }
    .pull--on {
      opacity: 1;
    }
    .again {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.75rem;
      margin-top: 2rem;
    }
    .again__status {
      margin: 0;
      font-size: 0.875rem;
      color: var(--ink-soft);
    }

    @media (prefers-reduced-motion: reduce) {
      /* 움직임을 줄이면 안내가 손가락을 따라 움직이지 않고 제자리에 나타납니다. */
      .pull {
        transform: translate(-50%, 0);
      }
    }
  `,
})
export class PullToRefresh {
  /** 화면의 데이터를 다시 불러옵니다. 글을 돌려주면 "새로 고쳤습니다" 대신 그 글을 알립니다(예: 오프라인 안내). */
  readonly refresh = input.required<() => Promise<string | undefined>>();

  private readonly view = inject(DOCUMENT).defaultView;
  /** 지금 당긴 거리(px). 0이면 당기지 않는 중 */
  protected readonly pull = signal(0);
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  protected readonly hint = computed(() => {
    if (this.busy()) return '새로 고치는 중…';
    return this.pull() >= THRESHOLD ? '놓으면 새로 고침' : '당겨서 새로 고침';
  });
  private startY: number | null = null;
  private startX = 0;

  protected start(event: TouchEvent): void {
    this.startY = null;
    const touch = event.touches[0];
    // 화면 맨 위에서 손가락 하나로 시작할 때만 당김으로 봅니다(내려간 화면에서는 평소 스크롤).
    if (!touch || event.touches.length !== 1 || this.busy() || (this.view?.scrollY ?? 0) > 0)
      return;
    // 안쪽에서 따로 스크롤되는 영역(이미 내려간 목록)을 끌어올리는 중이면 당김이 아닙니다.
    for (let el = event.target; el instanceof Element; el = el.parentElement)
      if (el.scrollTop > 0) return;
    this.startY = touch.clientY;
    this.startX = touch.clientX;
  }

  protected move(event: TouchEvent): void {
    const touch = event.touches[0];
    if (this.startY === null || !touch) return;
    const dy = touch.clientY - this.startY;
    // 화면이 내려갔거나, 당기기 전에 좌우로 더 움직였으면(품목 사진 넘기기) 그만둡니다.
    if (
      (this.view?.scrollY ?? 0) > 0 ||
      (this.pull() === 0 && Math.abs(touch.clientX - this.startX) > Math.abs(dy))
    ) {
      this.cancel();
      return;
    }
    // 손가락보다 덜 움직이게 해(절반) 고무줄처럼 느껴지게 합니다.
    this.pull.set(Math.max(0, Math.min(MAX_PULL, dy / 2)));
  }

  protected end(): void {
    const armed = this.startY !== null && this.pull() >= THRESHOLD;
    this.cancel();
    if (armed) void this.run();
  }

  protected cancel(): void {
    this.startY = null;
    this.pull.set(0);
  }

  /** 당김과 버튼이 함께 쓰는 새로 고침. 진행 중에 또 부르면 건너뜁니다. */
  protected async run(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.status.set('새로 고치는 중입니다…');
    try {
      this.status.set((await this.refresh()()) ?? '새로 고쳤습니다.');
    } catch {
      // 화면에는 이전 내용이 그대로 남습니다.
      this.status.set('새로 고치지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
    } finally {
      this.busy.set(false);
    }
  }
}
