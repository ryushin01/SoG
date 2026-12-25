# 운영 런북

운영은 https://sog.ryushin01.workers.dev/ (Cloudflare Worker `sog`)이고 곧 공개 데모입니다(`DEMO_RESET=on`).

## 확인할 곳

| 무엇 | 어디서 |
|---|---|
| Worker 로그(처리하지 못한 오류는 `[sog] 처리하지 못한 오류: <메서드> <경로>`) | Cloudflare 대시보드 Workers 로그, `npx wrangler tail sog` |
| 요청별 CPU | `npx wrangler tail sog --format json`의 `cpuTime` |
| 서버·DB 시간 | API 응답의 `Server-Timing: app;dur=…, db;dur=…` |
| 배포·CI | `gh run list`, Actions의 `deploy` 작업 |
| 브라우저 오류 | Sentry(`SENTRY_DSN`을 빌드에 넣었을 때만) |

## 심각도

| 등급 | 예 | 조치 |
|---|---|---|
| 높음 | 운영 주소가 열리지 않음, `/api`가 계속 5xx | 바로 되돌리기(아래) |
| 중간 | 한 화면·기능만 실패 | 수정 PR, 급하면 되돌리기 |
| 낮음 | 표시·문구 문제 | 다음 배포 |

## 되돌리기

1. `gh run list --workflow ci.yml`로 직전 정상 배포를 찾습니다.
2. 급하면 `wrangler rollback`으로 직전 정상 버전으로 바로 돌리고, 문제 커밋을 `git revert`한 PR을 만들어 병합합니다(CI의 `deploy`가 다시 배포). 명령과 순서는 [배포 문서](DEPLOYMENT.md#되돌리는-방법)에 있습니다.
3. 배포 뒤 운영 주소와 `/count/`, `/storybook/backoffice/`가 200인지 확인합니다.

## 자주 생기는 문제

### 서버 DB(Neon)가 응답하지 않음

- 증상: 공개 데모에서 상태 확인(`GET /api/trpc/health`)이 503과 `DB_UNAVAILABLE`로 답합니다.
- 동작: 앱이 브라우저 안 데모 서버로 바꾸고 "서버 DB에 연결되지 않아 데모 데이터로 보여 드립니다" 안내(`role="status"`)를 띄웁니다. 별도 조치 없이 DB가 돌아오면 다음에 앱을 열 때 실제 서버로 돌아갑니다.
- 확인: Neon 프로젝트 상태와 Hyperdrive 설정 `sog-db`. `DEMO_RESET=off`(실제 운영)는 DB에 묻지 않고 오류를 그대로 보입니다.

### 무료 한도 초과

- Worker 요청·Hyperdrive 쿼리가 각각 하루 10만 건입니다. 넘으면 그날 모든 사용자의 API가 멈춥니다.
- 폴링 간격(조작 중 2.5초, 조작 없으면 10초, 가려지면 15초)을 줄이지 않고, tRPC 묶음 요청을 켜지 않습니다. 정적 파일은 한도를 쓰지 않습니다([docs/ci-deploy.md](ci-deploy.md#cloudflare-workers)).

### 배포 뒤 열어 둔 탭에서 화면 조각이 없음

- 해시 이름의 JS가 사라져 Worker가 404(`no-store`)로 답합니다. 두 앱은 누른 화면 주소를 새로 엽니다(`reloadOnStaleChunk`). `not_found_handling`·`run_worker_first` 설정을 바꾸지 않습니다.

### 로그인 요청이 500

- Worker Secret `AUTH_SECRET`(32자 이상)이 없는 경우입니다. `npx wrangler secret put AUTH_SECRET`으로 넣습니다.

### 배포가 건너뛰어지거나 실패함

- 건너뜀: 직전 푸시와 비교해 문서·E2E·테스트·스토리·CI 설정만 바뀐 경우입니다(정상).
- 실패: 배포할 변경이 있는데 저장소 Secret `CLOUDFLARE_API_TOKEN`이 없거나, 배포 뒤 운영 주소(`/`, `/count/`)가 200으로 답하지 않은 경우입니다. 토큰이 없으면 Secret을 다시 넣거나 `npx wrangler deploy`로 직접 배포하고, 주소가 안 열리면 `npx wrangler tail sog`로 로그를 봅니다.

### 데모 데이터가 어긋남

- 매일 03:00(KST) Cron이 처음 상태로 되돌립니다. 바로 되돌리려면 관리자 계정으로 데모 초기화(`POST /api/_reset`)를 합니다.

## 사후 분석

장애를 수습한 뒤 원인·영향·조치를 PR 본문과 `CHANGELOG.md`에 남기고, 재발 방지 테스트를 함께 넣습니다.
