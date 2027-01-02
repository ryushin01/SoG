import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  type ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}

type BarcodeDetectorConstructor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;

/** 전역에서 꺼낸 값이 BarcodeDetector 생성자(함수)인지 */
function isDetectorClass(value: unknown): value is BarcodeDetectorConstructor {
  return typeof value === 'function';
}

function detectorClass(): BarcodeDetectorConstructor | null {
  // BarcodeDetector는 일부 브라우저에만 있어 전역에서 꺼내 함수인지 확인합니다.
  const ctor: unknown = Reflect.get(globalThis, 'BarcodeDetector');
  // 보안 연결(HTTPS)이 아니면 mediaDevices가 없으므로 undefined일 수 있는 타입으로 받습니다.
  const media: MediaDevices | undefined =
    typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  return isDetectorClass(ctor) && typeof media?.getUserMedia === 'function' ? ctor : null;
}

/** 이 기기에서 카메라로 바코드를 읽을 수 있는지 */
export const cameraSupported = () => detectorClass() !== null;

/** 카메라로 바코드를 찍는 창. 읽으면 창을 닫고 카메라를 끈 뒤 값을 알립니다. */
@Component({
  selector: 'cnt-camera-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dialog class="camera" aria-labelledby="camera-title" (close)="stop()">
      <div class="camera__head">
        <h2 id="camera-title" class="camera__title">카메라로 바코드 찍기</h2>
        <button type="button" class="btn" (click)="close()">닫기</button>
      </div>
      <video #video class="camera__video" playsinline muted aria-hidden="true"></video>
      <p class="hint camera__hint" aria-live="polite">{{ cameraMessage() }}</p>
    </dialog>
  `,
  styles: `
    .camera .hint {
      margin: 0;
    }
    .camera {
      width: min(30rem, calc(100vw - 2rem));
      padding: 0;
      border: 1px solid var(--ink);
      border-radius: var(--radius);
      background: var(--paper);
    }
    .camera::backdrop {
      background: rgb(0 0 0 / 0.6);
    }
    .camera__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      padding: 0.75rem 1rem;
    }
    .camera__title {
      font-size: 1rem;
    }
    .camera__video {
      display: block;
      width: 100%;
      aspect-ratio: 4 / 3;
      object-fit: cover;
      background: #000;
    }
    .camera__hint {
      padding: 0.75rem 1rem 1rem;
    }
  `,
})
export class CameraDialog {
  readonly scanned = output<string>();
  protected readonly cameraMessage = signal('');

  private readonly dialog = viewChild<ElementRef<HTMLDialogElement>>('dialog');
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private stream: MediaStream | null = null;
  private frame = 0;
  /** 카메라를 켤 때마다 올리는 번호. 켜는 도중에 닫히면 늦게 받은 카메라를 바로 끕니다. */
  private session = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  async open(): Promise<void> {
    const Detector = detectorClass();
    const dialog = this.dialog()?.nativeElement;
    const video = this.video()?.nativeElement;
    if (!Detector || !dialog || !video) return;
    this.cameraMessage.set('카메라를 켜는 중입니다.');
    dialog.showModal();
    const session = ++this.session;
    const stale = () => session !== this.session || !dialog.open;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      if (stale()) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.stream = stream;
      video.srcObject = stream;
      await video.play();
      if (stale()) {
        // 그사이 새 세션이 열렸으면 새 카메라는 두고 이 세션의 스트림만 끕니다.
        if (this.stream === stream) this.stop();
        else stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.cameraMessage.set('바코드를 화면 가운데에 맞춰 주세요.');
      const detector = new Detector({ formats: ['ean_13', 'code_128', 'qr_code'] });
      const scan = async () => {
        if (!this.stream || stale()) return;
        const [code] = await detector.detect(video).catch((): DetectedBarcode[] => []);
        // 인식하는 사이 닫혔거나 다시 열렸으면 이전 세션의 결과는 버립니다.
        if (stale()) return;
        if (code?.rawValue) {
          this.close();
          this.scanned.emit(code.rawValue);
          return;
        }
        this.frame = requestAnimationFrame(() => void scan());
      };
      void scan();
    } catch {
      if (stale()) return;
      this.stop();
      this.cameraMessage.set(
        '카메라를 쓸 수 없습니다. 권한을 확인하거나 숫자를 직접 입력해 주세요.',
      );
    }
  }

  protected close(): void {
    this.stop();
    const dialog = this.dialog()?.nativeElement;
    if (dialog?.open) dialog.close();
  }

  protected stop(): void {
    this.session++;
    cancelAnimationFrame(this.frame);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
  }
}
