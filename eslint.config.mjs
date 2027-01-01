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
      // 허락받아 가져온 소개 화면의 그리기 코드(SecureVision). 원본과 견주기 쉽게 모양을 지킵니다.
      'apps/backoffice/public/intro/engine/**',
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
    // 타입 단언 예외(2026-12-23 유신 결정): 테스트·스토리·E2E만. 가짜 응답·DOM 요소를 만드는 단언이 많아 그대로 둡니다.
    // 저장 계층(IndexedDB·Postgres·기기 사본)은 1.9.3부터 저장소별 zod 스키마로 확인해 예외가 없습니다.
    files: ['**/*.spec.ts', '**/*.test.ts', '**/*.stories.ts', 'e2e/**/*.ts'],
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
  {
    // 소개 화면은 번들하지 않고 브라우저가 바로 읽습니다.
    files: ['apps/backoffice/public/intro/*.js'],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        performance: 'readonly',
        localStorage: 'readonly',
        sessionStorage: 'readonly',
      },
    },
  },
  storybook.configs['flat/recommended'],
);
