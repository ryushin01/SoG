/**
 * 데모 시드 파일을 묶음 안에 넣어 쓰는 쪽(실제 서버 Worker·Node, 테스트)용. 브라우저 앱은 가져오지 않고
 * 같은 파일을 정적 파일(`demo-seed.json`)로 받습니다(앱 JS 묶음 크기에 넣지 않으려고).
 */
import demoSeed from '../seed/demo-seed.json';

/** 생성 스크립트가 만든 데모 시드(시각은 표시 그대로). `materializeSeed`로 확인하고 시각을 맞춥니다. */
export const DEMO_SEED: unknown = demoSeed;

export const loadDemoSeed = (): Promise<unknown> => Promise.resolve(DEMO_SEED);
