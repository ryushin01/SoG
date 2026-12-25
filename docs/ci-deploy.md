# CI · 배포

## GitHub Actions (`.github/workflows/ci.yml`)

`main` 푸시와 PR마다 실행합니다. 검사는 모두 `pnpm check <단계>`(`scripts/check.mjs`)로 돌려, 로컬의 `pnpm check`와 같습니다.

| 작업 | 하는 일 | 앞 작업 |
|---|---|---|
| `changes` | 바뀐 파일 확인. 문서만(`docs/`, `*.md`, `.vscode/`, `.editorconfig`) 바뀌었으면 아래 검사를 건너뜀(`static`은 서식 검사만) | - |
| `static` | `pnpm check static`: lint(angular-eslint·템플릿 접근성·Steiger) · format:check · typecheck · test(Vitest + 커버리지 하한). PR은 `--affected`(main과 비교해 바뀐 패키지와 그것에 기대는 패키지만). 커버리지 표를 실행 요약(`$GITHUB_STEP_SUMMARY`)에 씀. 문서만 바뀐 PR은 `pnpm format:check`만 | changes |
| `storybook` | `pnpm check storybook`: 모든 스토리를 Chromium에서 렌더링 + axe(위반은 실패) | changes |
| `build` | `pnpm check build`: 두 앱 프로덕션 빌드 + Storybook 빌드. 결과(`dist`, `storybook-static`)를 아티팩트로 올림(1일) | changes |
| `e2e` 1~4 | build 결과를 받아 `pnpm check e2e --shard=N/4`: 데모 모드 데스크톱·모바일, 실제 서버 모드, 오프라인, 시각 회귀 | build |
| `perf` | build 결과를 받아 `pnpm check perf`: 번들 예산(`.size-limit.json`) · Lighthouse(`lighthouserc.json`) | build |
| `check` | 필수 검사(main 보호 규칙의 이름 "Lint · Typecheck · Test · Storybook · Build · E2E"). 위 작업이 모두 통과(또는 문서만 바뀌어 건너뜀)해야 통과 | 모두 |
| `deploy` | `main`이면 Cloudflare Workers에 배포(아래, 1.6.1과 같은 단계·순서) | check |

- 캐시(원격 캐시는 쓰지 않음): pnpm 저장소(`actions/setup-node`), Turborepo 로컬 캐시(`.turbo/cache`), Angular 빌드 캐시(`apps/*/.angular/cache`, CI에서도 켜도록 `NG_PERSISTENT_BUILD_CACHE=1`), Playwright 브라우저(버전별). 준비 단계는 `.github/actions/setup`에 모았습니다.
- 실행 정리: 같은 브랜치에 새 커밋이 오면 이전 실행을 취소(`concurrency`)하고, 문서만 바뀌면 서식 검사(`pnpm format:check`)만 하고 나머지를 건너뜁니다(`changes`).
- 작업마다 시간 제한을 둡니다. Playwright 설치가 멈추면 6분 뒤 끊고 최대 3번 다시 시도합니다(러너의 apt 설치가 멈춰 35분을 넘긴 일이 있었습니다).
- 리포트: 실패할 때만 올립니다(7일 보관). E2E 샤드마다 Playwright 보고서·기록과 시각 회귀의 기대·실제·차이 이미지(`e2e-report-N`), perf는 `.lighthouseci/`(`lighthouse`). Lighthouse 결과는 밖(임시 공개 저장소)에 올리지 않습니다(`--upload.target=filesystem`).

pnpm 12는 허용하지 않은 의존성의 빌드 스크립트가 있으면 CI 설치를 실패로 끝냅니다. 빌드 스크립트가 필요한 의존성(지금은 `esbuild`)만 `pnpm-workspace.yaml`의 `allowBuilds`에 `true`로 둡니다. 의존성을 추가한 뒤 `pnpm ignored-builds`로 확인합니다.

Dependabot(`.github/dependabot.yml`)은 메이저를 뺀 업데이트를 주 1회, 출시 14일이 지난 버전만 PR로 올립니다. Angular와 Storybook 패키지는 묶어서 올립니다.

## Cloudflare Workers

Worker 하나(`sog`)에 두 앱의 정적 파일과 `/api`를 함께 올립니다. 두 앱이 같은 출처여야 데모 모드에서 데이터를 나눠 쓰고, 실제 서버 모드에서 같은 API를 쓰기 때문입니다. 설정은 `wrangler.jsonc`에 있습니다.

| 주소 | 내용 |
|---|---|
| https://sog.ryushin01.workers.dev/ | 백오피스 |
| https://sog.ryushin01.workers.dev/count/ | 현장 실사 앱(PWA) |
| https://sog.ryushin01.workers.dev/storybook/backoffice/ | 백오피스 Storybook |
| https://sog.ryushin01.workers.dev/storybook/count/ | 실사 앱 Storybook |

- 배포: `main`에 머지하면 CI의 `deploy` 작업이 두 앱과 Storybook을 빌드하고, `scripts/build-cloudflare.mjs`로 `site/`를 만든 뒤 `wrangler deploy`로 올립니다. Actions에서 CI를 직접 실행해도(workflow_dispatch) 다시 배포합니다. 저장소 Secret `CLOUDFLARE_API_TOKEN`(Workers 편집 권한, Hyperdrive 편집 권한)과 `CLOUDFLARE_ACCOUNT_ID`가 필요합니다. 배포할 변경이 있는데 토큰이 없으면 `deploy` 작업이 실패로 끝납니다(그때는 Secret을 다시 넣거나 `npx wrangler deploy`로 직접 배포). 배포 뒤에는 운영 주소 `/`와 `/count/`가 200으로 답하는지 확인하고(10초 간격 5번), 아니면 실패로 끝납니다.
- 배포 건너뛰기: 직전 푸시와 비교해 문서·E2E·테스트·스토리·CI 설정만 바뀌었으면 배포하지 않습니다.
- 라우팅: Worker는 `/api/*`를 먼저 받고(`assets.run_worker_first`), 있는 파일은 Cloudflare가 바로 내보냅니다(Worker 요청 한도를 쓰지 않음). 정적 파일이 없는 주소는 Worker가 받아(`not_found_handling: none`) 파일처럼 생긴 주소(배포로 사라진 이전 빌드의 JS 조각 등)는 404(`no-store`), 화면 주소는 각 앱의 `index.html`(실사 앱 `/count/tasks/…`는 실사 앱, 그 밖은 백오피스)로 답합니다. 없는 JS에 `index.html`을 200(해시 이름이면 1년 캐시)으로 주면 배포 전에 열어 둔 탭이 화면 조각을 못 받은 것을 알 수 없고, 404에 1년 캐시가 붙으면 되돌린 배포에서도 그 파일을 못 받기 때문입니다. 두 앱은 화면 조각을 못 받으면 누른 화면 주소를 새로 엽니다(`reloadOnStaleChunk`, 기록을 남기지 못하면 자동으로 열지 않음).
- Storybook: `/`로 끝나는 폴더 주소(`/storybook/backoffice/`)에서 `index.html`을 내보냅니다. 끝에 `/`가 없거나 `index.html`이 붙은 주소는 Cloudflare 정적 자산의 기본 동작(`html_handling: auto-trailing-slash`)이 폴더 주소로 넘겨(307) 상대 경로 파일을 찾게 합니다. `site/_redirects`에서 다시 `index.html`로 넘기면 둘이 서로 되돌려 보내 넘김이 끝나지 않으므로, Storybook에는 넘김 규칙을 두지 않습니다.
- 캐시: 서비스 워커 파일(`ngsw-worker.js`, `ngsw.json`)은 `no-cache`, 해시가 붙은 JS·CSS·글꼴(`media/`)은 1년, 이름에 해시가 없는 한글 글꼴 조각(`fonts/`)은 하루 + 일주일 `stale-while-revalidate`입니다(`site/_headers`). 글꼴을 다시 만들어도(`pnpm fonts`) 하루 안에 바뀝니다.
- 보안 헤더: 모든 응답에 `Content-Security-Policy`(`frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self'`), `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`(카메라는 현장 앱 바코드 때문에 같은 출처만)를 붙입니다. 값은 `packages/wms-api/src/security-headers.json` 한 곳에 두고, Cloudflare가 바로 내보내는 정적 파일은 `site/_headers`의 `/*` 규칙으로, Worker가 만드는 응답(API, 현장 앱 화면 주소)은 `cloudflare.ts`가, 로컬 미리보기는 `serve-site.mjs`가 같은 값을 붙입니다. Storybook이 같은 출처 iframe으로 미리보기를 띄우므로 `'none'`이 아니라 `'self'`입니다. 스크립트까지 막는 전체 CSP는 Angular가 실행 중에 넣는 스타일 때문에 nonce가 필요해 넣지 않았습니다.
- DB: Neon(무료, 싱가포르)에 Hyperdrive 설정 `sog-db`로 연결합니다. Hyperdrive가 연결을 DB 가까이에 모아 두어 요청마다 새로 연결해도 빠릅니다. 쿼리 결과 캐시는 꺼서 변경 피드·접속 표시가 늦게 보이지 않게 했습니다. Neon 프로젝트는 처음에 Vercel Marketplace 연동으로 만들어 Vercel 프로젝트 `sog`에 묶여 있으므로, 그 Vercel 프로젝트는 지우지 않습니다. GitHub 연결은 끊었고, 옛 주소 `sog-ryushin01.vercel.app`은 모든 경로를 새 주소로 넘기는(308) 배포만 남겼습니다(`vercel.json`의 `redirects`만 담아 Vercel CLI로 올림).
- 비밀 값: `AUTH_SECRET`(로그인 토큰 서명)과 `CRON_SECRET`(매일 예약 작업)은 Worker Secret입니다(`npx wrangler secret put AUTH_SECRET`).
- 예약 작업: 매일 03:00(KST) Cron Trigger가 데모 데이터를 처음 상태로 되돌립니다(`triggers.crons`). `vars.DEMO_RESET`을 `off`로 바꾸면 되돌리지 않고 보관 기간이 지난 기록만 지웁니다([기록 보관 기간](backend.md#기록-보관-기간초기화를-끈-운영)).
- 무료 요금제 한도: Worker 요청 하루 10만 건, Hyperdrive 쿼리 하루 10만 건입니다. 정적 파일은 한도를 쓰지 않습니다. 화면을 열어 둔 탭은 실시간 반영(tRPC `live`, `POST /api/trpc/live`, 요청 하나·쿼리 하나)을 조작 중 2.5초, 조작이 없으면 10초, 가려지면 15초 간격으로 부르고 2분 넘게 가려지면 멈춥니다. 조작 없이 하루 종일 띄운 탭 하나가 약 8,600건입니다([실제 서버](backend.md#실시간-반영)).
- 로그: Cloudflare 대시보드의 Workers 로그나 `npx wrangler tail sog`로 봅니다. 서버가 처리하지 못한 오류는 `[sog] 처리하지 못한 오류: <메서드> <경로>`로 남고, 응답에는 오류 코드 `INTERNAL`과 일반 문구만 나갑니다.

서비스 워커 범위는 `/count/`입니다. 실사 앱만 오프라인 캐시를 쓰고 백오피스에는 영향을 주지 않습니다.

## 배포된 사이트 검사

```bash
E2E_BASE_URL=https://sog.ryushin01.workers.dev pnpm --filter @sog/e2e exec playwright test
```

로컬 서버 없이 배포된 사이트(실제 서버 모드)에 같은 E2E를 돌립니다. 테스트마다 서버 데이터를 초기화하므로, 다른 사람이 쓰고 있을 때는 돌리지 않습니다.

## 미리보기 배포

PR 미리보기 배포는 만들지 않습니다. PR에서는 CI 검사만 돌고, `main`에 머지할 때만 운영으로 배포합니다. 배포 전 화면은 `pnpm preview`(데모 모드)나 `pnpm preview:api`(실제 서버 모드)로 확인합니다.
