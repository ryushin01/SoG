import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';

export interface ColumnOption {
  id: string;
  label: string;
  visible: boolean;
}

/** 표의 열 숨김. 네이티브 `<details>`라 키보드(Enter·Space)로 열고 닫습니다. */
@Component({
  selector: 'sog-column-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <details #details class="picker" (toggle)="open.set(details.open)">
      <summary class="btn btn--small" (click)="open.set(!details.open)">열 보기</summary>
      @if (open()) {
        <fieldset class="picker__list">
          <legend class="visually-hidden">{{ label() }}에 보일 열</legend>
          @for (option of options(); track option.id) {
            <label class="picker__item">
              <input
                type="checkbox"
                [checked]="option.visible"
                (change)="columnToggle.emit(option.id)"
              />
              {{ option.label }}
            </label>
          }
        </fieldset>
      }
    </details>
  `,
  styles: `
    .picker {
      position: relative;
    }
    .picker summary {
      list-style: none;
    }
    .picker summary::-webkit-details-marker {
      display: none;
    }
    .picker__list {
      position: absolute;
      inset-inline-end: 0;
      z-index: 5;
      display: grid;
      gap: 0.25rem;
      min-width: 10rem;
      margin: 0.25rem 0 0;
      padding: 0.5rem;
      border: 1px solid var(--line-strong);
      border-radius: var(--radius);
      background: var(--surface-raised);
    }
    .picker__item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 2.5rem;
      font-size: 0.875rem;
      cursor: pointer;
    }
    /* 확인란 자체가 WCAG 2.2 조작 크기 최소(24×24px)를 넘게 합니다(모바일에서 목록이 표 위에 겹쳐도 통과). */
    .picker__item input {
      width: 1.5rem;
      height: 1.5rem;
      margin: 0;
    }
  `,
})
export class ColumnPicker {
  readonly options = input.required<ColumnOption[]>();
  /** 표 이름(보조 기술에 "재고 목록에 보일 열"처럼 읽힘) */
  readonly label = input.required<string>();
  readonly columnToggle = output<string>();
  /** 열었을 때만 목록을 그려, 닫혀 있는 동안 확인란 이름이 위의 고르기 칸 이름과 겹치지 않게 합니다. */
  protected readonly open = signal(false);
}
