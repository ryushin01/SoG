import type { GlobeData } from './globe-data';

interface View {
  yaw: number;
  pitch: number;
  drift: number;
}

export interface GlobeScene {
  view(): View;
  pick(x: number, y: number): string | null;
  dispose(): void;
}

interface SceneOptions {
  data: GlobeData;
  labels: HTMLElement;
  pointer: HTMLElement;
  dist: number;
  shiftX: number;
  shiftY: number;
  view?: View | undefined;
}

declare global {
  interface Window {
    /** 소개 화면과 함께 쓰는 지구본 엔진(public/intro/engine/globe.js) */
    NetScene?: (canvas: HTMLCanvasElement, options: SceneOptions) => GlobeScene | null;
    SOG_GPU?: boolean;
  }
}

/** 진짜 그래픽 장치가 그리는지. 소프트웨어로 흉내 내면 1초에 몇 장도 그리지 못합니다. */
function hasGpu(): boolean {
  const gl = document.createElement('canvas').getContext('webgl');
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return !/swiftshader|llvmpipe|software|basic render/i.test(name);
}

let loading: Promise<boolean> | undefined;

/** 엔진을 처음 볼 때 한 번만 받습니다. 그릴 수 없는 기기면 false */
export function loadEngine(): Promise<boolean> {
  loading ??= new Promise((resolve) => {
    window.SOG_GPU ??= hasGpu();
    if (!window.SOG_GPU) return resolve(false);
    if (window.NetScene) return resolve(true);
    const script = document.createElement('script');
    script.src = '/intro/engine/globe.js';
    script.onload = () => resolve(Boolean(window.NetScene));
    script.onerror = () => {
      // 연결이 끊겨 못 받았으면 다음에 열 때 다시 받습니다.
      loading = undefined;
      script.remove();
      resolve(false);
    };
    document.head.append(script);
  });
  return loading;
}
