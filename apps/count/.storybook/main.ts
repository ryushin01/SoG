import type { StorybookConfig } from '@storybook/angular-vite';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

/** 모노레포에서 애드온 경로를 확실히 찾도록 절대 경로로 넘깁니다. */
function resolve(value: string): string {
  return dirname(fileURLToPath(import.meta.resolve(`${value}/package.json`)));
}

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.ts'],
  addons: [
    resolve('@storybook/addon-vitest'),
    resolve('@storybook/addon-a11y'),
    resolve('@storybook/addon-docs'),
  ],
  framework: resolve('@storybook/angular-vite'),
  // 브라우저 안 데모 서버가 받는 시드 파일(앱 빌드의 demo-seed.json과 같은 파일)
  staticDirs: [{ from: '../../../packages/wms-server/seed', to: '/' }],
};

export default config;
