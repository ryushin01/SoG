// 스토리 파일 규칙(eslint-plugin-storybook)도 함께 검사합니다.
import storybook from 'eslint-plugin-storybook';

// 루트 설정 하나로 루트와 앱 폴더 어디서 실행해도 같은 결과가 나오게 합니다.
import js from '@eslint/js';
import angular from 'angular-eslint';
import prettier from 'eslint-config-prettier';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import tseslint from 'typescript-eslint';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      'site/**',
      '**/.angular/**',
      '**/node_modules/**',
      '**/storybook-static/**',
      '**/coverage/**',
      '**/playwright-report/**',
      '**/test-results/**',
    ],
  },
  {
    files: ['**/*.ts', '**/*.mts'],
    extends: [
      js.configs.recommended,
      ...tseslint.configs.recommended,
      ...angular.configs.tsRecommended,
      prettier,
    ],
    processor: angular.processInlineTemplates,
    plugins: { 'simple-import-sort': simpleImportSort },
    languageOptions: { parserOptions: { tsconfigRootDir: root } },
    rules: {
      '@angular-eslint/prefer-on-push-component-change-detection': 'error',
      '@angular-eslint/prefer-signals': 'error',
      '@angular-eslint/no-async-lifecycle-method': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
      'simple-import-sort/exports': 'error',
      // 타입 단언(`as X`, `<X>`)을 막습니다. 외부 입력은 zod로 확인하고, 나머지는 타입 가드·정확한 타입을 씁니다(`as const`는 허용).
      '@typescript-eslint/consistent-type-assertions': ['error', { assertionStyle: 'never' }],
    },
  },
  {
    // 타입 단언 예외(2026-12-23 유신 결정으로 단언 금지를 켜며 남긴 좁은 예외):
    // - 테스트·스토리·E2E: 가짜 응답·DOM 요소를 만드는 단언이 많아 다음 정리에서 다룹니다.
    // - 저장 계층(IndexedDB·Postgres·기기 사본): 저장소 이름으로 문서 타입을 정하는 제네릭 경계라,
    //   저장소별 스키마로 바꾸기 전까지 여기서만 `as`를 허용합니다.
    files: [
      '**/*.spec.ts',
      '**/*.test.ts',
      '**/*.stories.ts',
      'e2e/**/*.ts',
      'packages/wms-server/src/idb.ts',
      'packages/wms-api/src/pg-backend.ts',
      'packages/wms-api/src/sql.ts',
      'apps/count/src/shared/lib/kv.ts',
      'apps/count/src/entities/count-task/api/task-repository.ts',
      'apps/count/src/entities/pick-order/api/pick-api.ts',
    ],
    rules: { '@typescript-eslint/consistent-type-assertions': 'off' },
  },
  {
    files: ['apps/backoffice/**/*.ts'],
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'sog', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'sog', style: 'camelCase' },
      ],
    },
  },
  {
    files: ['apps/count/**/*.ts'],
    rules: {
      '@angular-eslint/component-selector': [
        'error',
        { type: 'element', prefix: 'cnt', style: 'kebab-case' },
      ],
      '@angular-eslint/directive-selector': [
        'error',
        { type: 'attribute', prefix: 'cnt', style: 'camelCase' },
      ],
    },
  },
  {
    files: ['**/*.html'],
    extends: [...angular.configs.templateRecommended, ...angular.configs.templateAccessibility],
    rules: {
      '@angular-eslint/template/prefer-control-flow': 'error',
      '@angular-eslint/template/prefer-self-closing-tags': 'error',
    },
  },
  {
    files: ['**/*.mjs', '**/*.js'],
    extends: [js.configs.recommended],
    languageOptions: { globals: { process: 'readonly', console: 'readonly', URL: 'readonly' } },
  },
  storybook.configs['flat/recommended'],
);
