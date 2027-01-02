import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { CameraDialog, cameraSupported } from './camera-dialog';

/**
 * 이어서 찍는 바코드 입력(포장·상차). 찍은 값만 알리고, 맞는지는 화면이 정합니다.
 * 스캐너는 값을 치고 Enter를 보냅니다. 카메라로 읽을 수 없는 기기에서는 카메라 대신 확인 단추를 둡니다.
 */
@Component({
  selector: 'cnt-code-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CameraDialog],
  template: `
    <form class="code" (submit)="send($event)">
      <input
        class="code__input"
        autocomplete="off"
        autocapitalize="characters"
        enterkeyhint="done"
        [placeholder]="label()"
        [attr.aria-label]="label()"
        [value]="value()"
        (input)="value.set($any($event.target).value)"
      />
      @if (cameraSupported) {
        <button type="button" class="code__btn" (click)="openCamera()">카메라</button>
      } @else {
        <button type="submit" class="code__btn">확인</button>
      }
    </form>
    @if (cameraSupported) {
      <cnt-camera-dialog #camera (scanned)="scanned.emit($event)" />
    }
  `,
  styles: `
    .code {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 5.5rem;
      border: 1px solid var(--ink);
      border-radius: var(--radius);
    }
    .code:focus-within {
      outline: 3px solid var(--focus);
      outline-offset: 2px;
    }
    .code__input {
      min-width: 0;
      min-height: 3.0625rem;
      padding: 0 0.875rem;
      border: 0;
      background: none;
    }
    .code__input::placeholder {
      color: var(--ink-soft);
    }
    .code__input:focus-visible {
      outline: none;
    }
    .code__btn {
      border: 0;
      background: var(--ink);
      color: var(--paper);
      cursor: pointer;
      touch-action: manipulation;
    }
    .code__btn:focus-visible {
      outline-color: var(--sky);
      outline-offset: -5px;
    }
  `,
})
export class CodeField {
  readonly label = input.required<string>();
  readonly scanned = output<string>();
  protected readonly value = signal('');
  protected readonly cameraSupported = cameraSupported();
  private readonly camera = viewChild<CameraDialog>('camera');

  protected openCamera(): void {
    void this.camera()?.open();
  }

  protected send(event: Event): void {
    event.preventDefault();
    const value = this.value().trim();
    // 다음 것을 바로 찍을 수 있게 비웁니다.
    this.value.set('');
    if (value) this.scanned.emit(value);
  }
}
