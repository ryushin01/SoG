# 아키텍처

## 시스템 개요

pnpm + Turborepo 모노레포입니다. 화면 두 개(백오피스, 현장 실사 앱)가 같은 업무 서버 코드를 두 가지 방식으로 씁니다.

| 구성 | 위치 | 역할 |
|---|---|---|
| 백오피스(웹) | `apps/backoffice` | 관리자용. 주소 `/` |
| 현장 실사 앱(PWA) | `apps/count` | 작업자용 실사·피킹. 주소 `/count/`, 서비스 워커 범위 `/count/` |
| 도메인 | `packages/domain` | 타입, 재고 규칙, zod 스키마 |
| 업무 서버 | `packages/wms-server` | 규칙·ETag(낙관적 잠금)·멱등 키·재고 예약. 저장 계층만 교체 |
| 실제 서버 | `packages/wms-api` | `/api`, Worker 진입점 `cloudflare.ts` |
| 앱 연결 | `packages/wms-client` | Angular `HttpClient` 연결, `WmsHost`(모드 선택), tRPC 클라이언트 |
| 모니터링 | `packages/monitoring` | Sentry(`SENTRY_DSN`이 있을 때만) |
| E2E | `e2e` | Playwright + axe |

공유 패키지는 빌드하지 않고 소스를 씁니다(앱 `tsconfig.json`의 `paths`가 `@sog/*`를 `src/index.ts`로 연결).

## 두 가지 실행 모드

| | 데모 모드 | 실제 서버 모드 |
|---|---|---|
| 어디서 | 개발 서버, `pnpm preview` | 운영 사이트, `pnpm preview:api` |
| 업무 서버 | 브라우저 안(`import()`로만 불러옴) | Cloudflare Worker(Hyperdrive로 Neon Postgres) |
| 저장 | IndexedDB | Postgres(로컬은 PGlite) |
| 쓰기 직렬화 | Web Locks | 트랜잭션 + `pg_advisory_xact_lock` |

화면 코드는 모드를 모르고 같은 API·같은 상태 코드(200·201·409·412·428)를 받습니다. 모드 선택과 DB 끊김 대체는 [docs/backend.md](backend.md#모드-고르기).

## 프런트엔드 구조

- Angular 22(standalone, zoneless, signals, `httpResource`, Signal Forms, 모든 컴포넌트 `OnPush`)
- FSD v2.1: `app` → `pages` → `widgets` → `features` → `entities` → `shared`. 슬라이스는 `index.ts`로만 가져오고 Steiger가 검사합니다.
- 상태는 `signal`·`computed`, 서버 상태는 `httpResource`. 오류 상태의 `resource`는 `hasValue()`를 먼저 확인합니다.

## 데이터 흐름과 동시성

- 쓰기는 `mutate(ctx, 멱등 범위, 처리기)`로 감싸 버전 검사(412), 멱등 키, 직렬화, 변경 이력을 한곳에서 처리합니다. 자세한 규칙과 화면 쪽 처리는 [docs/concurrency.md](concurrency.md), 흐름도는 [docs/sequence-diagrams.md](sequence-diagrams.md).
- 변경 알림과 접속 표시는 tRPC `live` 한 요청(`POST /api/trpc/live`, 쿼리 하나)으로 폴링합니다(묶음 요청 없음). 옛 `POST /api/live`는 1.5.0까지의 화면을 위해서만 남겨 둡니다.
- 저장은 저장소별 jsonb 문서(`docs`), 변경 피드(`events`), 접속 표시(`presence`) 세 테이블입니다.

## 배포 구조

Worker 하나(`sog`)가 두 앱의 정적 파일(`site/`)과 `/api`를 함께 올립니다. 정적 파일은 Cloudflare가 바로 내보내고 `/api/*`와 정적 파일이 없는 주소만 Worker가 받습니다. 자세한 라우팅 이유는 [docs/ci-deploy.md](ci-deploy.md#cloudflare-workers).

## 결정 기록

- [ADR-001: Angular 모노레포와 Cloudflare Workers + Neon 실제 서버](adr/001-angular-cloudflare-workers.md)
