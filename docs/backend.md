# 실제 서버

업무 규칙(버전 검사, 재고 예약, 실사 정산, 멱등 키)은 `packages/wms-server` 한 곳에만 있고, 저장 계층만 갈아 끼워 두 곳에서 돌립니다.

| | 데모 모드 | 실제 서버 모드 |
|---|---|---|
| 어디서 | 개발 서버, `pnpm preview` | 운영 사이트, `pnpm preview:api` |
| 업무 서버 | 브라우저 안 | Cloudflare Worker(`/api`, Hyperdrive로 싱가포르 Neon에 연결) |
| 저장 | IndexedDB(`sog-wms`) | Neon Postgres(싱가포르), 로컬은 PGlite |
| 쓰기 직렬화 | Web Locks(같은 브라우저의 탭 사이) | 트랜잭션 + `pg_advisory_xact_lock`(Worker 실행 환경 사이) |
| 변경 알림 | BroadcastChannel | `events` 테이블 + tRPC `live`(`POST /api/trpc/live`) 폴링 |
| 접속 표시 | BroadcastChannel | `presence` 테이블 + tRPC `live`(같은 요청) |
| 데이터를 보는 범위 | 이 브라우저만 | 모든 기기 |

## 모드 고르기

앱은 시작할 때 상태 확인(tRPC `health`, `GET /api/trpc/health`)을 한 번 부릅니다(`WmsHost.ready()`). 기기에 마지막으로 확인한 모드가 있으면 그 모드로 바로 시작하고 상태 확인은 뒤에서 합니다(앱을 열 때마다 왕복 한 번을 기다리지 않게). 뒤에서 확인한 모드가 다르면(배포 구성이 바뀐 드문 경우) 기억하고 화면을 다시 엽니다. 처음 열면 확인을 기다립니다.

- `{ mode: 'remote' }`이면 요청을 서버로 보냅니다. 인터셉터가 `Authorization: Bearer <토큰>`과 `x-sog-origin`(탭)을 붙입니다.
- 404·503이면 브라우저 안 데모 서버를 씁니다. tRPC 응답이 아닌 답(API가 없는 정적 배포의 404 화면 등)도 상태 코드로 판단합니다. 미리보기 배포에는 DB를 연결하지 않아 503이 나오므로, 미리보기는 운영 데이터를 건드리지 않습니다.
- 그 밖의 오류(500 등)나 응답이 없으면(오프라인) 마지막으로 확인한 모드를 쓰고 덮어쓰지 않습니다. 창고 음영 지역에서 연 현장 앱이 데모 데이터로 바뀌어 가짜 수량을 실제처럼 보여 주는 일을 막기 위해서입니다.
- 실제 운영(`DEMO_RESET=off`)의 함수는 DB에 묻지 않고 상태 확인에 답합니다. DB가 잠시 응답하지 않아도 데모 모드로 바뀌지 않고, 장애는 각 요청의 오류로 드러납니다.
- 공개 데모(`DEMO_RESET`이 `off`가 아님, 지금 운영 배포)는 포트폴리오라 DB(Neon)가 끊겨도 화면이 보여야 합니다. 상태 확인 때 DB에 `select 1`을 보내 3초 안에 답하지 않으면 503과 tRPC 오류 `data.reason: 'DB_UNAVAILABLE'`로 답합니다(옛 `/api/health`는 `{"mode":"local","code":"DB_UNAVAILABLE"}`). 앱은 브라우저 안 데모 서버로 바꾸고, 두 앱 모두 화면 위에 "서버 DB에 연결되지 않아 데모 데이터로 보여 드립니다" 안내(`role="status"`, `WmsHost.fallback`)를 띄웁니다. DB가 돌아오면 다음에 앱을 열 때 상태 확인이 `remote`를 돌려줘 실제 서버로 돌아갑니다.
- 쓰던 중에 DB가 끊기면: 실제 서버 모드에서 업무 요청이 5xx나 연결 실패로 끝나거나 실시간 반영(tRPC `live`)이 실패하면 `WmsHost.recheck()`가 상태 확인을 다시 묻습니다(잇따른 실패에도 10초에 한 번). `DB_UNAVAILABLE`이면 데모 모드로 기억하고, 실제 서버가 만든 로그인 토큰(데모 서버에서 통하지 않음)을 지운 뒤 다시 엽니다. 다시 연 앱은 로그인 화면과 안내를 보여 주고, 데모 계정으로 들어가면 데모 데이터로 이어 씁니다. 연결이 끊긴 것(오프라인)이나 서버 일시 오류면 실제 서버 모드를 그대로 씁니다.

화면 코드는 어느 모드인지 모릅니다. 모두 `HttpClient`로 같은 API를 부르고, 같은 상태 코드(200·201·409·412·428)를 받습니다.

## 로그인과 권한

| | 내용 |
|---|---|
| 로그인 | `POST /api/auth/login` `{ userId, password }` → `{ token, expiresAt, user }`. 데모 계정의 비밀번호는 모두 `sog-demo` |
| 토큰 | `사용자ID.만료(초).서명`, HMAC-SHA256(Web Crypto). 7일 유효. 브라우저와 서버가 같은 코드로 서명·검증 |
| 서명 키 | 운영은 `AUTH_SECRET`(32자 이상, 없으면 500). 데모 모드는 브라우저 안이라 비밀일 수 없어 고정 값 |
| 보관 | 백오피스는 `sessionStorage`(탭마다 다른 관리자로 로그인해 동시 수정 시연), 현장 앱은 `localStorage`(앱을 닫거나 오프라인이어도 유지). 쿠키는 모든 탭이 함께 써서 탭별 계정이 안 되므로 헤더로 보냄 |
| 401 | 토큰이 없거나 만료·위조. 화면은 로그인 화면으로 보내고, 현장 앱 보낼함은 기록을 남겨 다시 로그인하면 보냄 |
| 403 | 역할이 맞지 않음. 품목 수정·재고 조정·입출고·실사 만들기/승인/취소·출고 지시·초기화는 관리자만, 실사 항목·피킹은 배정된 작업자만 |

로그인 화면과 `GET /api/reference`(계정 목록)만 토큰 없이 부를 수 있습니다. 변경 피드와 접속 표시도 토큰이 필요하고, 접속 표시의 사용자는 요청 값이 아니라 토큰에서 가져옵니다.

## 변경 이력

`mutate()`가 쓰기 직전에 품목·재고·실사 항목의 추적 필드를 이전 값과 비교해 `history` 저장소에 남깁니다(누가, 언제, 어느 버전, 무엇이 무엇으로). 버전 충돌(412)로 막힌 시도도 막힌 값과 함께 남깁니다. `GET /api/skus/:id/history`는 최근 60건을 돌려주고, 품목 상세의 변경 이력에서 그때 값을 수정 폼에 다시 불러올 수 있습니다.

## 저장 구조

```sql
docs     (store text, id text, data jsonb, primary key (store, id))   -- 업무 문서
events   (seq bigserial, at, origin, by_user, topics text[], message)  -- 변경 피드
presence (tab_id text primary key, data jsonb, seen_at timestamptz)    -- 접속 표시
```

업무 문서는 저장소(`skus`, `stocks`, `orders` …)별 jsonb로 둡니다. 브라우저 데모 서버와 같은 문서 모델을 그대로 써서, 업무 규칙을 두 벌로 만들지 않기 위한 선택입니다. 데이터가 수백 건 규모라 요청마다 저장소를 통째로 읽어도 충분히 빠릅니다. 데이터가 커지면 문서 모델을 정규화된 테이블로 옮기고 `Storage` 인터페이스만 다시 구현하면 됩니다.

스키마는 첫 요청에서 `create table if not exists`로 만들고, 시드는 `meta` 문서가 없을 때만 넣습니다. 데모 모드는 시드 버전이 바뀌면 다시 채우지만, 실제 서버는 배포 중 옛 함수와 새 함수가 함께 돌며 서로를 낡았다고 보고 데이터를 거듭 지울 수 있어 버전으로 다시 채우지 않습니다(`reseedOnVersionChange`).

## 쓰기와 잠금

모든 쓰기는 `lock(work)` 안에서 합니다(`pg-backend.ts`).

```
BEGIN
  select pg_advisory_xact_lock(74201001)   -- 모든 쓰기가 한 줄로 섬
  읽기 → 검사(버전, 가용 재고) → 쓰기(docs) → 변경 기록(events)
COMMIT                                      -- 잠금 해제
```

잠금 안에서는 `AsyncLocalStorage`로 그 트랜잭션의 연결을 잡아, 읽기와 쓰기가 같은 연결을 씁니다. 그래서 여러 함수 인스턴스가 동시에 같은 재고를 출고해도 하나만 성공하고, 오류가 나면 문서와 변경 기록이 함께 취소됩니다. 같은 저장소의 여러 문서는 `unnest`로 한 번에 넣어, 시드처럼 수백 건을 쓸 때 왕복을 줄입니다.

## 실시간 반영

tRPC `live` 한 요청(`POST /api/trpc/live`)으로 주고받습니다(`packages/wms-client/src/live.ts`의 `LiveSync`). 입력 `{ after, here }`에 마지막 순번과 이 탭의 위치를 넣으면, 놓친 변경·지금 접속자·새 순번을 한 번에 돌려줍니다. 서버는 접속 신호 저장과 변경·접속자 조회를 SQL 한 문장(데이터를 바꾸는 CTE)으로 처리합니다.

- **변경 피드:** 쓰기가 끝나면 `events`에 순번과 함께 남깁니다. 처음에는 마지막 순번만 받고, 그 뒤로 순번 다음의 변경을 100건씩 이어 받습니다. 연결이 끊겼다 돌아와도 순번으로 이어 받으므로 빠지는 변경이 없습니다. 하루 지난 기록은 가끔 지웁니다.
- **접속 표시:** 차례마다 이 탭의 위치(보는 자원, 수정 중 여부)를 함께 보내고, 보는 자원이 바뀌면 다음 차례를 기다리지 않고 바로 보냅니다. 30초 동안 신호가 없거나 탭을 닫으면(`pagehide` → tRPC `presence.leave`, keepalive) 사라집니다. 사용자는 본문이 아니라 토큰으로 정하고, 같은 탭 ID라도 다른 사용자의 항목은 덮어쓰거나 지우지 않습니다(목록에 탭 ID가 보이므로). 로그인한 사용자가 바뀌면 탭 ID를 새로 만듭니다.
- **간격:** 화면을 보며 조작 중이면 2.5초, 1분 넘게 조작이 없으면 10초, 다른 탭에 가려지면 15초, 2분 넘게 가려져 있으면 멈췄다가 다시 보이면 곧바로 이어 받습니다.

| 띄워 둔 탭 하나의 하루 요청 | 0.6.0까지(변경 피드 2.5초 + 접속 표시 받기 3초 + 보내기 5초) | 0.7.0 |
|---|---|---|
| 조작 중 | 약 8만 건 | 약 3.5만 건 |
| 조작 없이 띄워 둠 | 약 8만 건 | 약 8,600건 |
| 가려 둠 | 약 5.5만 건 | 거의 0 |

Workers 무료 요청·Hyperdrive 무료 쿼리가 각각 하루 10만 건이라, 예전에는 하루 종일 띄운 탭 두 개가 한도를 다 썼습니다(넘기면 그날 모든 사용자의 API가 멈춤). 한 차례는 쿼리 하나입니다. `/api/changes`·`/api/presence`(GET·POST)는 0.7.0 전에, `POST /api/live`·`DELETE /api/presence/:탭`·`GET /api/health`는 1.5.0까지의 화면(배포 전에 열어 둔 탭, 서비스 워커가 옛 화면을 띄운 현장 앱)과 E2E를 위해 남겨 둡니다.

### tRPC(1.5.1)

상태 확인·실시간 반영·접속 표시는 tRPC 라우터(`packages/wms-api/src/trpc.ts`)입니다. Worker(`cloudflare.ts`)와 로컬 실제 서버(`api.ts`)가 `@trpc/server`의 `fetchRequestHandler`로 `/api/trpc/*`에 두고, 입력은 `@sog/domain/requests`의 zod 스키마(`liveRequestSchema`·`presenceLeaveRequestSchema`)로 확인합니다. 앱은 `WmsRpc`(`packages/wms-client/src/rpc.ts`)가 `@trpc/client` 바닐라 클라이언트(`httpLink`, Authorization 헤더)를 처음 쓸 때 따로 나눈 조각으로 받습니다(첫 화면 묶음 예산). 업무 API는 지금처럼 HttpClient(REST)입니다.

- **요청 수 유지:** 묶음 요청을 쓰지 않습니다. 클라이언트는 `httpBatchLink` 대신 `httpLink`, 서버는 `allowBatching: false`라 호출 하나가 요청 하나이고, 실시간 반영 한 번은 지금처럼 쿼리 하나입니다.
- **오류:** 처리하지 못한 오류는 문구를 감추고(`서버에서 문제가 생겼습니다.`) 서버 기록에만 남기며, 스택은 싣지 않습니다(`isDev: false`). 본문이 64KB를 넘으면 413입니다. 응답은 `Cache-Control: no-store`이고 보안 헤더는 다른 `/api`와 같습니다.

웹소켓 대신 폴링을 고른 것은 처음 배포한 Vercel 함수가 오래 열린 연결을 지원하지 않았기 때문입니다. Cloudflare에서도 여러 기기에 알림을 보내는 웹소켓에는 Durable Objects가 따로 필요해 폴링을 유지합니다. 폴링 응답은 대부분 빈 목록이라 가볍습니다.

## 요청마다 쓰는 쿼리

| 요청 | 0.6.0 | 0.7.0 |
|---|---|---|
| 운영 현황(`/api/dashboard`) | 9 | 7 |
| 품목 상세 | 6 | 4 |
| 품목 수정(PATCH) | 10 | 7 |
| 실사 승인 | 42(쓰기 잠금 안 40) | 13 |
| 실시간 반영 한 차례 | 3요청 3쿼리 | 1요청 1쿼리 |

- 시드 확인은 실행 환경(isolate)마다 한 번, 사용자 목록은 1분 기억합니다(사용자는 시드로만 바뀜).
- 변경 이력을 남기려고 바뀌는 문서의 이전 값을 읽을 때 저장소마다 한 번에 읽습니다(`Storage.getMany`). 하나씩 읽으면 실사 승인처럼 문서가 많은 쓰기가 모든 쓰기를 한 줄로 세우는 잠금을 그만큼 오래 붙잡습니다.
- 쓰기는 지우기 사이의 문서를 저장소마다 모아 한 번에 넣습니다(재고·이동이 번갈아 나와도 왕복이 늘지 않음).
- 저장소 전체 읽기(`Storage.all`)는 DB에서 배열 하나(`jsonb_agg`, 행 하나)로 받고, 같은 순간에(`Promise.all`) 읽는 여러 저장소는 쿼리 하나로 묶습니다(1.1.1, 트랜잭션 안이면 그 연결로). Workers의 pg 드라이버는 행마다 드는 CPU가 커서(운영 측정 행당 약 15~40µs), 행을 많이 읽는 요청(대시보드 약 1,300행)이 행 수만큼 CPU를 써 Workers 무료 요금제의 요청당 CPU 한도(10ms)를 넘기기 쉬웠습니다. 운영의 요청별 CPU는 `npx wrangler tail sog --format json`의 `cpuTime`으로 봅니다.
- 운영 API 응답에는 `Server-Timing: app;dur=…, db;dur=…;desc="N queries"`가 붙어, 브라우저 개발자 도구의 네트워크 탭에서 서버 처리 시간과 DB 시간을 네트워크 시간과 나눠 볼 수 있습니다.

## 배포

- `wrangler.jsonc`: Cloudflare Worker(`sog`) 설정입니다. `site/`를 정적 자산으로 올리고, `/api/*`와 정적 파일이 없는 주소(앱 화면 주소, 사라진 파일)만 Worker(`packages/wms-api/src/cloudflare.ts`)가 받습니다.
- `cloudflare.ts`: API 처리기와 업무 서버는 실행 환경(isolate)마다 한 번만 만들고, DB 연결만 요청마다 Hyperdrive로 엽니다. Workers는 한 요청에서 연 연결을 다른 요청에서 쓰지 못하기 때문입니다. 처리기는 AsyncLocalStorage로 지금 요청의 연결을 찾아 써서, 마이그레이션·시드 확인이 요청마다 돌지 않습니다.
- `scripts/build-cloudflare.mjs`: 두 앱과 Storybook을 `site/`로 합치고 `_redirects`·`_headers`를 넣습니다.
- `scripts/build-api.mjs`: 로컬 미리보기·E2E용 `/api`를 esbuild로 묶습니다(`local.mjs`: PGlite).
- DB는 Neon(싱가포르)이고 Hyperdrive 설정 `sog-db`로 연결합니다(쿼리 결과 캐시는 끔). `AUTH_SECRET`·`CRON_SECRET`은 Worker Secret입니다.
- 매일 03:00(KST) Cron Trigger가 Worker의 `scheduled`를 불러 `/api/cron/daily`를 `Authorization: Bearer <CRON_SECRET>`으로 처리합니다. 하루 지난 변경 알림(`events`)과 끊긴 접속 정보(`presence`)를 지운 뒤, `DEMO_RESET`이 `on`(기본)이면 데모 데이터를 처음 상태로 되돌립니다.

## 기록 보관 기간(초기화를 끈 운영)

실제 운영처럼 데이터를 계속 쌓으려면 `wrangler.jsonc`의 `vars.DEMO_RESET`을 `off`로 바꿉니다. 그러면 매일 예약 작업이 데이터를 되돌리지 않고 보관 기간이 지난 기록만 지웁니다(`RETENTION_DAYS`, `WmsServer.prune()`).

| 기록 | 보관 | 이유 |
|---|---|---|
| 멱등 기록(`idempotency`) | 1일 | 같은 요청을 다시 보냈는지 가리는 데만 씁니다. 현장 앱 보낼함은 연결되는 대로 바로 다시 보냅니다 |
| 활동 기록(`activity`) | 90일 | 화면의 최근 흐름과 필터·더 보기 |
| 변경 이력(`history`) | 365일 | 품목별 감사 기록(누가 무엇을 언제 바꿨는지, 막아 낸 충돌) |
| 변경 알림(`events`)·접속 정보(`presence`) | 1일·2분 | 다른 기기가 놓친 변경을 이어 받는 데만 씁니다 |

- 품목·재고·입출고 기록·실사·출고 지시 같은 업무 데이터는 지우지 않습니다.
- 지우기는 문서를 Worker로 읽어 오지 않고 저장소마다 쿼리 하나로 합니다(`Storage.deleteOlderThan`: `delete from docs where store = $1 and data->>'at' < $2`). 시각은 모두 `toISOString()` 형식이라 문자열 비교가 시간 순서와 같습니다.
- 지운 수는 Workers 로그에 `[sog] 보관 기간 정리: 멱등 기록 n건, 활동 기록 n건, 변경 이력 n건`으로 남습니다.

## 로컬에서 실제 서버 모드로

```bash
pnpm preview:api   # http://localhost:4300, /api를 PGlite(메모리 Postgres) 위의 서버가 받음
```

계정이나 Docker가 필요 없습니다. 껐다 켜면 데이터는 처음 상태로 돌아갑니다. E2E의 `remote` 프로젝트가 이 모드로 같은 테스트를 돌립니다.

## 알려 둘 점

- 데모라 비밀번호를 공개합니다. 실제 서비스라면 계정별 비밀번호 해시(예: Argon2)와 로그인 시도 제한, 짧은 토큰과 갱신, 토큰 폐기 목록이 필요합니다.
- 데모 초기화(`POST /api/_reset`)는 관리자만 할 수 있습니다.
- 요청 본문은 64KB까지 받고, 모든 입력은 업무 서버가 검증합니다(길이, 정수 범위, 상태 전이, 역할, 항목이 주소의 작업에 속하는지). 본문의 모양·길이·정수 범위는 zod 스키마(`@sog/domain/requests`, `parseBody`)가 확인해 400과 첫 문구로 답하고, 재고·상태·권한 같은 업무 규칙은 처리기가 확인합니다. 로그인 본문이 맞지 않으면 계정 오류와 같은 401입니다. 앱은 기기에 남긴 로그인·사용자 목록과 로그인·상태 확인 응답을 같은 방식으로 확인해(`readStored`, `@sog/domain`의 스키마), 깨졌거나 옛 형식인 값은 없는 것으로 봅니다. 쿼리의 쪽 번호·개수는 정수 범위로 맞추고(품목 한 쪽 1\~500, 목록 1\~200), 깨진 주소는 404입니다.
- 처리하지 못한 오류는 500과 오류 코드 `INTERNAL`, 일반 문구로 답합니다. 내부 문구(DB 오류 등)는 응답에 싣지 않고 서버 로그에만 남깁니다.
- 매일 예약 작업(`/api/cron/daily`, 예전 경로 `/api/cron/reset`)의 `CRON_SECRET`은 일정 시간에 비교합니다(두 값을 같은 임시 키의 HMAC으로 만든 뒤 비교).
