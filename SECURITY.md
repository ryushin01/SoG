# 보안 정책

## 지원 범위

SoG는 실제 창고에 쓰지 않는 포트폴리오 프로젝트입니다. 보안 수정은 `main`의 최신 버전에만 합니다.

## 취약점 제보

- 공개 이슈에 재현 방법·토큰·비밀값을 적지 마세요. 이슈에는 "보안 제보"라는 사실만 남기면 담당자가 비공개로 이어 갑니다(https://github.com/ryushin01/SoG/issues).
- 제보에는 영향 범위, 재현 순서, 확인한 버전을 포함해 주세요.
- 의존성 취약점은 Dependabot 경고와 `pnpm audit`로 먼저 점검하며, 고친 내용은 `CHANGELOG.md`에 남깁니다.

## 비밀값

- 비밀값과 `.env`는 커밋하지 않고, 앱 번들(빌드 때 넣는 값)에도 넣지 않습니다. `.env.local`은 `.gitignore`에 있습니다.
- Worker Secret: `AUTH_SECRET`(로그인 토큰 서명, 32자 이상), `CRON_SECRET`(매일 예약 작업). `npx wrangler secret put <이름>`으로 넣습니다.
- 저장소 Secret: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`(배포 전용).
- 빌드 때 넣는 `SENTRY_DSN`은 선택이며 없으면 Sentry를 불러오지 않습니다.
- 데모 계정 비밀번호(`sog-demo`)는 공개된 값입니다. 실제 서비스로 바꿀 때 필요한 것(비밀번호 해시, 로그인 시도 제한, 토큰 폐기 목록)은 [docs/backend.md](docs/backend.md#알려-둘-점)에 있습니다.

## 인증·권한

- 로그인 토큰은 `사용자ID.만료(초).서명`(HMAC-SHA256, 7일). 서명 키가 없으면 서버가 500으로 답합니다.
- 역할(관리자·작업자)은 업무 서버가 요청마다 확인하며(403), 로그인과 계정 목록 외 요청은 토큰이 필요합니다(401).
- 모든 입력은 업무 서버가 검증합니다. 본문은 64KB까지 받고 모양·길이·범위는 zod 스키마(`@sog/domain/requests`)로 확인합니다. 처리하지 못한 오류는 일반 문구(`INTERNAL`)로만 답하고 상세는 서버 로그에만 남깁니다.
- 예약 작업의 `CRON_SECRET` 비교는 두 값을 HMAC으로 만든 뒤 비교합니다(일정 시간 비교).

## 보안 헤더

값은 `packages/wms-api/src/security-headers.json` 한 곳에 두고 `site/_headers`, `cloudflare.ts`, `scripts/serve-site.mjs`가 같은 값을 씁니다.

- `Content-Security-Policy: frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'`
- `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`
- `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()`(카메라는 현장 앱 바코드용)

스크립트까지 막는 전체 CSP는 Angular가 실행 중에 넣는 스타일 때문에 넣지 않았습니다([docs/ci-deploy.md](docs/ci-deploy.md#cloudflare-workers)).

## 의존성

- Dependabot이 메이저를 뺀 업데이트를 주 1회, 출시 14일이 지난 버전만 PR로 올립니다(`.github/dependabot.yml`).
- 하위 의존성 보안 경고는 `pnpm-workspace.yaml`의 `overrides`로 고친 버전을 씁니다.
- 의존성 빌드 스크립트는 `pnpm-workspace.yaml`의 `allowBuilds`에 허용한 것만 돕니다.
