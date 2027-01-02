# 개발 가이드

## 구조

```
apps/
├─ backoffice/   WMS 백오피스 (Angular 22, 주소 /)
└─ count/        현장 재고 실사 PWA (Angular 22, 주소 /count/)
packages/
├─ domain/       타입, 재고 규칙, 실사 정산, 품목 그림(SVG)
├─ wms-server/   업무 서버(규칙, ETag, 멱등 키, 예약). 저장 계층을 갈아 끼움(IndexedDB/Postgres)
├─ wms-api/      실제 서버(/api): Postgres 저장소, 변경 피드, 접속 표시, Cloudflare Worker 진입점
├─ wms-client/   Angular 연결 (HttpClient 인터셉터, 변경 알림, 네트워크 상태, 중복 제출 잠금)
└─ monitoring/   Sentry·Web Vitals(아래 모니터링)
e2e/             프로덕션 빌드 E2E (Playwright + axe)
scripts/         검사 실행(check.mjs), 배포 구조 조립(Cloudflare 정적 자산), 정적 서버, API 번들, 글꼴 조각
```

### 업무 서버(`packages/wms-server/src`)

브라우저 데모와 실제 서버가 같은 코드를 씁니다. 한 파일(약 2,100줄)이던 것을 1.2.0에서 역할별로 나눴습니다.

```
server.ts         저장소·잠금·시드 준비, 요청을 라우트로 나누기(로그인·권한·오류 응답·막힌 시도 기록)
core/
├─ types.ts       요청·응답, 서버 옵션, HttpError, 요청 문맥(Context), 쓰기 결과(MutationResult), 라우트
├─ http.ts        응답 만들기(json), 경로 맞추기(match), 쿼리 정수(intParam), 본문 값 검사(positiveInt, text)
├─ scope.ts       공통 범위: 저장소·잠금·읽기 도우미(load)·시계·ID, 버전(If-Match)·담당자 검사, touch
├─ views.ts       조회 모델: 품목·실사·출고 상세, 품목 목록, 창고 도면, 운영 현황
├─ mutate.ts      쓰기 공통 처리: 쓰기 잠금, 멱등 재전송, 변경 이력·활동 기록, 변경 알림, 안전 재고 알림
├─ alerts.ts      안전 재고 알림: 쓰기 전후 품목 상태(정상·부족·품절)를 비교해 나빠진 품목과 문구
└─ history.ts     변경 이력에 남길 필드, 이전·이후 비교, 버전 충돌로 막힌 시도
routes/
├─ system.ts      기준 정보, 로그인, 운영 현황, 창고 도면, 활동 기록, 데모 초기화
├─ skus.ts        품목(목록·상세·변경 이력·수정), 재고 조정, 입출고
├─ counts.ts      재고 실사(만들기, 시작·제출·취소, 항목 입력, 재실사 요청, 승인 정산)
├─ orders.ts      출고 지시(만들기·재고 예약, 피킹, 출고 확정, 취소)
├─ exports.ts     수출 서류와 통관(목록·지표, 품목 고치기, 서류 만들기, 신고)
├─ shipping.ts    포장(상자 닫기)과 운송편(만들기, 싣기, 출발, 지우기)
├─ transfers.ts   창고 사이 이동(목록·지표, 보낼 수 있는 품목, 만들기, 받기)과 해외 거점 재고
├─ returns.ts     반품(목록·지표, 등록, 입고 확인, 검수와 재고 반영, 삭제)
├─ deliveries.ts  배송(목록·상세, 등록, 수정, 삭제), 로그인 없이 보는 도시별 건수
└─ index.ts       라우트 모음, 로그인 없이·관리자만 부를 수 있는 라우트
```

- 새 라우트는 해당 `routes/*.ts`의 표에 더하고, 쓰기는 `mutate(ctx, 멱등 범위, 처리기)`로 감쌉니다(잠금·멱등·변경 이력·활동 기록·변경 알림을 함께 처리).
- 경로 길이와 고정 부분이 같은 라우트(`/api/locations/overview`와 `/:id`)는 먼저 놓인 것이 이기므로 한 모듈 안에서 순서를 지킵니다.
- 공유 패키지는 빌드하지 않고 TypeScript 소스를 그대로 씁니다. 앱 `tsconfig.json`의 `paths`가 `@sog/*`를 각 패키지의 `src/index.ts`로 연결해 Angular 컴파일러가 앱 코드와 함께 컴파일합니다(데코레이터가 있는 `wms-client`도).
- 두 앱 공통 컴파일러·Angular 옵션은 루트 `tsconfig.angular.json`, 앱마다 다른 경로 별칭만 각 앱의 `tsconfig.json`에 둡니다.

## Angular 사용 방식

| 항목 | 적용 |
|---|---|
| standalone | 모든 컴포넌트·파이프가 standalone. NgModule 없음 |
| zoneless | Angular 22 기본값. `zone.js`를 설치하지 않음 |
| signals | 상태는 `signal`·`computed`·`linkedSignal`, 입력은 `input()`·`model()`, 출력은 `output()` |
| 데이터 | GET은 `httpResource`·`resource`, 쓰기는 `HttpClient` + `firstValueFrom` |
| 폼 | Signal Forms(`@angular/forms/signals`의 `form`, `[formField]`, `submit`) |
| 제어 흐름 | `@if`·`@for`·`@switch`·`@let`, `*ngIf` 없음(ESLint `prefer-control-flow`) |
| `@defer` | 대시보드 차트(`on viewport`), 활동 피드(`on idle`), 대화상자 속 폼(`when open()`) |
| PWA | `SwUpdate`로 새 버전 알림, 카메라 스캔은 `BarcodeDetector`가 있을 때만(점진적 향상) |
| 변경 감지 | 모든 컴포넌트 `OnPush`(ESLint로 강제) |
| 라우팅 | 화면마다 지연 로딩, `withComponentInputBinding`으로 경로·쿼리를 입력으로 받음 |

Angular 22에서 오류 상태인 `resource`의 `value()`를 읽으면 예외가 나므로 `hasValue()`를 먼저 확인합니다.

## FSD

두 앱 모두 `src/` 아래를 Feature-Sliced Design v2.1 계층으로 나눕니다: `app` → `pages` → `widgets` → `features` → `entities` → `shared`. 슬라이스는 `index.ts`로만 가져오고 Steiger로 검사합니다(`pnpm lint`). 기능끼리는 서로 가져다 쓸 수 없으므로, 여러 기능이 쓰는 업무 개체(예: 실사 앱의 보낼함)는 `entities`에 둡니다.

## 개발 서버

```bash
pnpm dev
```

- 백오피스 http://localhost:4200, 실사 앱 http://localhost:4200/count/
- 백오피스 개발 서버가 `/count/`를 실사 앱 개발 서버(4201)로 넘겨(`apps/backoffice/proxy.conf.json`), 두 앱이 같은 출처에서 데이터를 공유합니다.
- 실사 앱의 서비스 워커는 프로덕션 빌드에서만 켜집니다. 확인하려면 `pnpm preview`(빌드 후 http://localhost:4300).

- 개발 서버는 데모 모드(브라우저 안 데모 서버)입니다. 실제 서버 모드는 `pnpm preview:api`로 확인합니다([실제 서버](backend.md)).
- `.env`나 비밀값 없이 `pnpm install` → `pnpm dev`(또는 `pnpm preview`)만으로 두 앱이 데모 데이터로 돌고, 인터넷이 끊겨도 됩니다. 글꼴은 저장소의 조각 파일(`pnpm fonts`)이고, Sentry는 `SENTRY_DSN`을 넣고 빌드했을 때만 켜지며 보내기에 실패해도 화면에 영향이 없습니다.

### 오프라인 확인(`e2e/tests/offline.spec.ts`)

세 가지를 확인하고, 모든 화면에서 axe 위반·가로 넘침이 없는지도 함께 봅니다.

- **외부 요청 차단**(데스크톱·모바일): localhost 밖 요청을 모두 막고 두 앱의 모든 화면과 주요 상태가 데이터와 함께, 외부 요청 없이 열리는지 봅니다.
  - 소개 화면(`/intro/`)은 `e2e/tests/intro.spec.ts`가 따로 봅니다(외부 요청 0, axe).
  - 백오피스: 로그인, 운영 현황, 재고, 품목 상세, 바코드 라벨, 재고 실사·실사 작업, 출고 지시·상세, 배송, 통관, 운송편, 반품, 창고 이동, 창고 도면, 활동 기록, 없는 주소, 새 출고 지시 대화상자, 검색 결과 없음, 안전 재고 알림
  - 실사 앱: 작업자 선택, 작업 목록, 작업, 바코드 스캔으로 찾은 품목, 피킹 목록·동선, 보낼함·설정, 없는 주소
- **완전 오프라인**(브라우저 연결 끊기): 실사 앱에서 센 수량이 보낼함에 남았다가 다시 연결되면 보내지는지, 서비스 워커가 맡은 뒤 연결 없이 다시 열어도 작업 목록·피킹·보낼함과 받아 둔 작업이 뜨는지
- **DB 끊김**(공개 데모, 상태 확인 503·`DB_UNAVAILABLE`): 두 앱 모든 화면이 데모 데이터와 안내로 넘어가는지, 실제 서버 모드에서 쓰던 중에 DB가 끊기면 다시 확인해 데모 데이터로 바꾸는지

### 데모 데이터

백오피스 머리글의 "데모 초기화"로 처음 상태로 되돌립니다. 시드는 `@faker-js/faker`(한국어 로캘 `fakerKO`, 고정 seed `20261120`)로 미리 만든 파일(`packages/wms-server/seed/demo-seed.json`)이라 언제 초기화해도 구성이 같고, 날짜만 초기화 시점 기준입니다.

- 만들기: `pnpm --filter @sog/wms-server seed`가 생성기(`src/seed-generator.ts`)로 시드 파일과 두 앱의 `public/demo-seed.json`(같은 파일)을 씁니다. `seed.test.ts`가 저장소의 파일이 생성기 결과와 같은지, 데모 시나리오 조건이 맞는지 확인합니다.
- 시각: 파일에는 `@n…`(지금 기준 ms)·`@d…`(오늘 0시(한국 시간) 기준 ms)·`{ym}`(연월) 표시로 두고, 불러올 때 `materializeSeed`(`src/seed.ts`)가 실제 시각으로 바꿉니다.
- 불러오기: 브라우저 안 데모 서버는 앱과 같은 곳의 `demo-seed.json`을 받고(현장 앱은 서비스 워커가 미리 받음), 실제 서버(Worker·Node)와 테스트는 `@sog/wms-server/demo-seed`로 묶어 씁니다. Faker는 생성 스크립트·테스트에서만 쓰고 앱 JS 묶음에 넣지 않습니다.

| 자료 | 구성 |
|---|---|
| 구역·로케이션 | 6개 구역 132칸: A 상온 랙(4통로×5랙×3단), B 냉장, C 대형 팔레트, D 출고 대기, E 냉동, F 소형 피킹 |
| 품목 | 10개 분류(전자부품, 포장재, 공구, 생활용품, 상온식품, 의류잡화, 냉장식품, 냉동식품, 화장품, 반려용품) 120개. 분류마다 주 보관 구역이 있고 1~3곳에 나눠 둠, 일부는 일부러 부족·품절 |
| 사용자 | 관리자 3명(백오피스), 작업자 6명(현장 앱: 실사 1·2조, 출고 1조) |
| 입출고 기록 | 최근 60일, 하루 6~13건(입고·출고·이동·조정, 근무 시간대), 승인된 실사의 차이 반영과 출고된 지시의 출고 |
| 재고 실사 | 10건(대기 2, 진행 중 2, 검토 대기 2, 승인 3, 취소 1). 승인된 실사는 오래된 것부터 재고에 반영해 다음 작업의 장부 수량이 맞음 |
| 출고 지시 | 12건(예약 4, 피킹 중 2, 피킹 완료 1, 출고 4, 취소 1), 고객사 10곳. 실사 중인 재고는 할당하지 않음 |
| 배송 | 45건(해외 26개·국내 4개 도시). 여덟 가지 상태가 모두 있음. 난수를 쓰지 않는 표(`src/seed-deliveries.ts`)라 다른 시드가 바뀌지 않음 |
| 반품 | 14건(돌아오는 중 3, 검수 대기 4, 끝남 7). 배송처럼 난수를 쓰지 않는 표(`src/seed-returns.ts`)이고, 끝난 반품의 재입고 수량은 처음 재고에 들어 있는 것으로 봄 |
| 포장·운송편 | 포장 3건(상자 하나는 이미 닫음)과 운송편 2건(인천행은 싣는 중, 광주행은 시작 전). 배송 시드의 출고 대기 건을 받는 곳 이름으로 이음(`src/seed-shipping.ts`) |
| 수출 서류 | 33건. 이미 떠난 해외 배송은 신고가 끝난 것으로, 방콕행은 신고 중으로 둠(`src/seed-exports.ts`). 저장한 서류가 없는 배송은 포장이나 배송 내용으로 채운 초안(버전 0)을 보여 줌 |
| 창고 이동 | 이동 5건(도착 1, 옮기는 중 2, 받음 2)과 거점 세 곳의 재고 13줄(`src/seed-transfers.ts`) |
| 활동 기록·변경 이력 | 실사·출고 지시의 단계별 기록, 품목 정보 수정 9건과 실사 승인·출고·재고 조정으로 바뀐 재고의 변경 이력. 출고된 지시는 그 수량만큼 재고가 줄어 있음 |
| 안전 재고 알림 | 2건: 어제 안전 재고를 올린 냉장 품목(부족), 유통기한 경과로 모두 폐기한 냉동 품목(품절). 시드의 실사 승인·정보 수정·출고도 품목 상태를 나쁘게 만들면 서버와 같은 알림을 남김 |

시드 구성을 바꾸면 시드 파일을 다시 만들고 `server.ts`의 `SEED_VERSION`을 올립니다.

- 데모 모드(IndexedDB): 저장된 버전이 다르면 처음 상태로 다시 채웁니다.
- 실제 서버: 저장된 데이터를 지우지 않아 다음 초기화 때 바뀝니다. 새로 생긴 저장소(배송, 반품, 포장, 운송편, 수출 서류, 창고 이동, 거점 재고)가 비어 있을 때만 그 저장소를 바로 채웁니다(`fillNewStores`). `DEMO_RESET=on`(기본)이면 03:00 예약 작업이나 관리자의 "데모 초기화", `off`면 "데모 초기화"뿐입니다(쌓인 데이터도 모두 지워짐).
- 초기화 전까지, 저장된 데이터에 로케이션이 없는 구역은 기준 정보·운영 현황·실사 만들기에 나오지 않습니다.

## 테스트

| 명령 | 내용 |
|---|---|
| `pnpm check` | CI와 같은 검사를 차례로(static → storybook → build → e2e → perf). `pnpm check static`처럼 단계 하나만, `--affected`면 바뀐 패키지만 |
| `pnpm test` | 업무 서버(동시 출고, 멱등 재전송, 재실사 충돌, 승인 정산, 출고 지시 경쟁·피킹·출고, 탭 간 알림, 로그인·역할, 변경 이력, 안전 재고 알림), 실제 서버(PGlite 위에서 트랜잭션 잠금, 변경 피드, 접속 표시, 재시드 방지), 도메인 규칙(EAN-13 막대를 그렸다 다시 읽기 포함), 두 앱 컴포넌트(Vitest + Testing Library, jsdom + fake-indexeddb) |
| `pnpm test:storybook` | 모든 스토리를 Chromium에서 렌더링하고 axe 검사(`@storybook/addon-vitest`, `a11y.test: 'error'`) |
| `pnpm e2e` | 두 앱 프로덕션 빌드를 `/`·`/count/`로 합쳐 데모 모드(데스크톱·모바일)와 실제 서버 모드(PGlite)에서 로그인·역할, 변경 이력, 출고 지시·피킹, 업무 흐름, 동시 수정 충돌, 접속 표시, 창고 도면, CSV 내려받기, 바코드 라벨(인쇄 모양 포함), 안전 재고 알림, 오프라인 동기화, 서비스 워커, axe, 가로 넘침 검사 |

### 커버리지

`pnpm test`는 Vitest 커버리지(v8)를 켜고 하한을 검사합니다(패키지는 `vitest.config.ts`, 두 앱은 `angular.json`의 `coverageThresholds`).

- 로직 계층은 파일마다 80%(문장·분기·함수·줄): 정산 규칙(`packages/domain/src/rules.ts`, `packages/wms-server/src/routes/counts.ts`), 재고 예약(`routes/orders.ts`), 낙관적 잠금·쓰기 직렬화(`core/mutate.ts`, `lock.ts`), tRPC 라우터(`packages/wms-api/src/trpc.ts`), 시드 생성기(`seed-generator.ts`)
- 전체는 패키지·앱마다 1.6.2에 잰 값(소수점 버림)이 하한이라 내려가면 실패합니다. 테스트를 더해 값이 오르면 하한도 올립니다.
- 결과는 `coverage/`(json-summary)에 남고, `node scripts/coverage-summary.mjs`가 표로 씁니다(CI는 실행 요약에).

### 시각 회귀

`e2e/tests/visual.spec.ts`가 `toHaveScreenshot`으로 두 앱 주요 화면(데스크톱 `visual-desktop`·모바일 `visual-mobile`)과 Storybook의 모든 스토리(데스크톱)를 기준 이미지(`e2e/tests/visual.spec.ts-snapshots/*-linux.png`)와 비교합니다. 데모 시드가 지금 시각으로 날짜를 만들므로 시각을 고정(`page.clock`)하고 움직임을 끕니다.

- 기준 이미지는 Linux CI 결과물입니다. 글꼴 렌더링이 운영체제마다 달라 macOS 등에서는 건너뜁니다(`VISUAL=1`이면 그 운영체제 이미지로 돌리지만 올리지 않음, `.gitignore`).
- 화면을 일부러 바꿨거나 새 화면·스토리를 더했으면 CI가 한 번 실패합니다. `e2e-report-N` 아티팩트의 `e2e/tests/visual.spec.ts-snapshots/`(새로 쓴 기준 이미지)와 `test-results/`(기대·실제·차이)를 확인하고, 맞으면 새 이미지로 바꿔 커밋합니다.

### Worker API 부하(로컬)

로컬 `wrangler dev`에서만 잽니다(스크립트가 localhost 밖 주소를 막아 운영 Worker·Neon에는 주지 않음). DB는 PGlite 소켓 서버로 대신합니다.

```bash
pnpm build && pnpm site
# 1) 로컬 Postgres 대신 PGlite 소켓 서버(저장소 밖 임시 폴더에 설치)
npx --yes -p @electric-sql/pglite-socket@0.3.0 -p @electric-sql/pglite@0.6.0 pglite-server --port=5532
# 2) 다른 터미널에서 Worker(비밀 값은 로컬 전용 아무 값)
CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE=postgresql://postgres:postgres@127.0.0.1:5532/postgres \
  npx wrangler@4.161.0 dev --port 8797 --var AUTH_SECRET:local --var CRON_SECRET:local
# 3) 읽기 요청(운영 현황·재고·도면·기준 정보·상태 확인·실시간 반영)을 20초 동안
node scripts/load-api.mjs --url=http://127.0.0.1:8797 --concurrency=1
```

- 동시성은 1로 잽니다. PGlite 소켓 서버는 연결 하나를 나눠 써서 `--concurrency` 2 이상이면 DB 쪽에서 `portal "" does not exist` 같은 오류가 납니다(Worker가 아니라 대신 쓰는 DB의 한계). 동시 요청의 정합성은 `packages/wms-api`의 PGlite 테스트와 E2E가 봅니다.
- 1.6.2 측정(이 Mac, 동시 1, 20초): 577건(초당 28.9건), 오류 0, p50 13\~20ms·p95 114\~218ms.

### 컴포넌트 테스트와 데모 계정

- 컴포넌트 테스트는 가짜 HTTP 대신 진짜 데모 서버를 fake-indexeddb 위에 띄웁니다. 같은 DB를 여는 서버를 하나 더 만들면 "다른 탭의 사용자"가 되어 충돌을 재현할 수 있습니다.
- 로그인이 필요한 컴포넌트와 스토리는 `seedTestSession(user)`로 데모 서명 키의 토큰을 미리 넣고 시작합니다.
- 데모 계정 비밀번호는 모두 `sog-demo`입니다. 백오피스는 관리자(김하늘·박도윤), 현장 앱은 작업자(이서준·최민아·정우진)로 로그인합니다.

## 접근성 점검 (KWCAG 2.2)

axe 통과만으로 끝내지 않고 아래 항목을 직접 점검했습니다.

| 항목 | 적용 |
|---|---|
| 5.1.1 대체 텍스트 | 품목 그림은 이름과 시점을 대체 텍스트로, 이름이 옆에 있는 목록 썸네일은 빈 대체 텍스트. 바코드 막대(SVG)는 `role="img"`와 "바코드 숫자" 이름, 아래 숫자는 두 번 읽지 않게 숨김 |
| 5.3.1 표 구성 | 표마다 `caption` 또는 이름 있는 영역, 열 제목 `th scope`, 정렬 상태 `aria-sort` |
| 5.4.1 색 무관 인식 | 재고·실사·동기화 상태는 색과 글자를 함께. 차트는 범례·합계·표 보기 |
| 5.4.3 명도 대비 | 글자 4.5:1 이상(토큰을 계산해 고름), 차트 색은 팔레트 검증 스크립트로 확인. 다시 불러오는 동안 글자를 흐리게 하지 않고 위쪽 강조 선과 `aria-busy`로 알림(흐리면 13.6:1이 3.9:1로 떨어짐). 피킹 화면의 끝난 정류장은 그림만 흐리고 글자는 보조 글자색 |
| 6.1.1 키보드 | 차트는 초점을 받고 좌우 화살표·Home·End·Esc로 날짜별 값을 읽음. 창고 도면의 칸은 버튼(`aria-pressed`)이고 이름에 수량·상태를 담음 |
| 6.1.2 초점 | 화면을 바꾸면 새 화면 제목으로 초점 이동, 대화상자는 네이티브 `dialog` |
| 6.1.3 조작 크기 | 백오피스 40px, 실사 앱 48px 이상(장갑 낀 손) |
| 6.2.1 응답시간 | 알림은 6초(안전 재고 경고는 10초) 뒤 사라지지만 포인터·초점이 올라가면 멈추고 닫기 버튼 제공. 경고는 활동 기록(재고 알림)에도 남아 놓쳐도 다시 봄 |
| 6.4.1 건너뛰기 | 두 앱 모두 본문 바로가기 |
| 6.4.2 제목 | 화면마다 "화면 이름 · 앱 이름", 상세는 품목·작업 이름 |
| 6.5.3 레이블과 네임 | 숨김 설명을 붙인 버튼은 보이는 글자로 시작하는 `aria-label` |
| 7.1.1 기본 언어 | `lang="ko"` |
| 7.3.1 오류 정정 | 칸마다 오류 문구를 `aria-describedby`로 연결하고 `aria-invalid` 표시 |
| 7.3.2 레이블 | 모든 입력에 보이는 `label` |

## 품질 예산

### 번들 크기(`pnpm size`, 기준 `.size-limit.json`)

gzip으로 재서 넘으면 실패합니다.

| | 첫 화면 JS | 전체 JS(화면별 조각 포함) | CSS |
|---|---|---|---|
| 백오피스 | 122 kB | 313 kB | 4.1 kB |
| 현장 앱 | 112.5 kB | 247 kB | 3 kB |

- Angular 22.3부터 첫 화면에 필요한 모듈을 모두 `main` 하나로 합치므로 `main-*.js`가 곧 첫 화면 JS 전체입니다.
- 1.16.0에서 백오피스 전체 JS를 360 kB에서 375 kB로, 현장 앱 전체 JS를 270 kB에서 272 kB로 올렸습니다. 창고 이동 화면과 만들기·받기 양식이 늘었습니다.
- 1.15.0에서 백오피스 전체 JS를 345 kB에서 360 kB로(첫 화면 122 → 122.5 kB, CSS 4.1 → 4.2 kB), 현장 앱 전체 JS를 268 kB에서 270 kB로 올렸습니다. 통관·수출 서류 화면과 인쇄 모양이 늘었습니다.
- 1.14.0에서 백오피스 전체 JS를 330 kB에서 345 kB로, 현장 앱 전체 JS를 249.5 kB에서 268 kB로, 첫 화면을 112.5 kB에서 113.5 kB로 올렸습니다. 포장·상차·운송편·송장 화면과 데모 서버의 규칙이 늘었습니다.
- 1.13.0에서 백오피스 전체를 317 → 330 kB, 현장 앱 전체를 247 → 249.5 kB로 올렸습니다. 반품 화면과 등록·검수 양식, 데모 서버의 반품 규칙이 늘었습니다. 모두 필요할 때만 받는 조각이라 첫 화면 한도는 그대로입니다.
- 1.12.0에서 백오피스 전체를 313 → 317 kB로 올렸습니다. 지구본 부품(필요할 때만 받음)과 2D·3D를 고르는 단추가 늘었습니다. 지구본 엔진은 소개 화면의 파일을 함께 써서 이 수치에 들지 않습니다.
- 1.11.0에서 백오피스 전체를 291 → 313 kB, 첫 화면을 121.5 → 122 kB로, 현장 앱을 112.5·247 kB로 올렸습니다. 새 글자가 늘어 글꼴 범위 표가 길어진 만큼 CSS도 4.1 kB로 올렸습니다. 배송 화면 둘(지도·목록, 상세)과 등록·수정 양식이 늘었습니다. 배송 규칙(`@sog/domain/deliveries`)을 따로 나눠 첫 화면에는 들지 않습니다.
- 현장 앱 첫 화면은 1.9.3에서 111 → 112 kB로 올렸습니다(유신 승인). 브라우저 데모 서버가 저장 문서를 zod로 확인하면서 새로 쓰는 zod 기능(nullable·boolean·unknown·tuple·union·looseObject)이 첫 화면과 함께 쓰는 zod 파일에 붙어 약 0.65 kB 늘었습니다(스키마 자체는 지연 조각).

첫 화면 묶음에 넣지 않는 것(main 기준이 지킵니다):

- 브라우저 안 데모 서버(`@sog/wms-server`, 약 60 kB): 데모 모드로 정해졌을 때 `import()`로 받습니다(운영은 실제 서버 모드라 받지 않음). 앱 코드에서 정적으로 가져오지 않습니다(테스트 제외).
- 백오피스 로그인 폼(Signal Forms 약 77 kB)은 `features/auth`, 머리글의 사용자 메뉴는 `features/sign-out`으로 나눠 로그인한 뒤 화면의 첫 묶음에 폼 코드가 들어가지 않습니다.
- 서버만 쓰는 요청 스키마는 `@sog/domain/requests`로 떼어 둡니다.
- 참고: 1.3.0에서 기기 저장값(로그인·사용자 목록)과 로그인·상태 확인 응답을 시작할 때 zod로 확인하면서 백오피스 main이 약 11 kB 늘었습니다(zod 처리 엔진. 앱만 쓰면 5.6 kB인데, 데모 서버 조각의 요청 스키마와 같은 zod 모듈을 함께 써서 그 몫도 첫 묶음에 놓임).

### Lighthouse(`pnpm site` → `pnpm lhci`)

- 배포와 같은 구조(`scripts/serve-site.mjs`, 데모 모드)로 두 앱의 첫 화면(백오피스 로그인, 현장 앱 로그인)을 데스크톱 기준 3번씩 잽니다.
- 기준: 성능 90·접근성 100·권장 사항 95·SEO 90점, LCP 2.5초·TBT 200ms·CLS 0.1 이하.
- 데모 모드는 시작할 때 `/api/health`가 404인 것을 보고 정하므로 콘솔의 404 한 건은 의도한 것입니다.
- 로그인 뒤 화면은 재지 않습니다(백오피스 토큰이 탭마다 따로인 `sessionStorage`에 있어 Lighthouse가 여는 새 탭에 넘길 수 없음). 그 화면의 접근성(axe)과 가로 넘침은 E2E가 검사합니다.

### 템플릿 접근성

`angular-eslint`의 `templateAccessibility` 규칙을 씁니다.

## 모니터링

두 앱은 `packages/monitoring`(`@sog/monitoring`)의 `provideMonitoring(앱 이름, SENTRY_DSN)`을 앱 설정에 넣습니다.

| 환경 변수 | 내용 |
| --- | --- |
| `SENTRY_DSN` | 빌드할 때 있으면(`ng build --define`) 처리하지 못한 오류, Angular `ErrorHandler`가 받은 오류, 나쁜(poor) Web Vitals를 Sentry로 보냅니다. 없으면 Sentry를 불러오지 않고, 개발 모드에서 Web Vitals를 콘솔에만 찍습니다 |

- Angular CLI(application 빌더)는 `import.meta.env`를 쓰지 않아 각 앱의 `build` 스크립트가 `--define "SENTRY_DSN='$SENTRY_DSN'"`로 넣고, Turbo가 넘기도록 `turbo.json`의 `build.env`에 등록했습니다.
- Sentry는 페이지를 다 받은 뒤(load) 브라우저가 한가할 때 받고, load가 10초 안에 오지 않으면 그때 바로 받습니다.
- Sentry에는 오류 내용만 보내고 사용자 정보·쿠키·헤더·쿼리 문자열, 방문 기록(세션), 이동·클릭 기록(브레드크럼), 콘솔 기록, 콜백 인수, Error가 아닌 일반 객체로 거부된 Promise의 필드 값(`extra.__serialized__`)은 모으지 않습니다. Sentry를 받기 전에 난 오류는 최대 20개까지 모아 두었다가 처리되지 않은 오류로 보냅니다.
- 쓰는 함수만 `sentry.ts`에서 다시 내보내 약 28 kB(gzip)로 받습니다.
- 서버(Cloudflare Worker) 오류는 Cloudflare 대시보드의 Workers 로그나 `npx wrangler tail sog`로 확인합니다.

