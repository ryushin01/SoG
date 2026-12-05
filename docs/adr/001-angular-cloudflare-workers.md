# ADR-001: Angular 모노레포와 Cloudflare Workers + Neon 실제 서버

- 상태: 채택
- 날짜: 2026-11-13(0.4.1에서 Vercel을 떠나 Cloudflare Workers로 이전한 시점 기준)

## 1. 배경

동시 수정·실사 중 입출고·마지막 재고 경쟁·오프라인 상황에서도 재고가 어긋나지 않는 물류 백오피스와 작업자 PWA를 한 저장소에서 보여 줘야 합니다. 업무 규칙을 두 벌로 만들지 않고, 공개 데모가 서버 없이도(브라우저 안) 도는 것이 필요했습니다.

## 2. 검토한 대안

- 업무 규칙을 서버와 브라우저에 따로 구현
- 처음 배포한 Vercel 함수 위 서버(오래 열린 연결 불가, 웹소켓 불가)
- 정규화된 테이블 스키마

## 3. 결정

- pnpm + Turborepo 모노레포, Angular 22(standalone·zoneless·signals·`OnPush`), FSD 구조
- 업무 규칙은 `packages/wms-server` 한 곳에 두고 저장 계층만 교체: 브라우저(IndexedDB, 데모 모드) / Cloudflare Worker + Hyperdrive + Neon Postgres(운영), 로컬·테스트는 PGlite
- 업무 문서는 저장소별 jsonb(`docs` 테이블), 실시간 반영은 폴링

## 4. 선택 이유

- 같은 규칙 코드를 두 모드에서 돌려 동작 차이를 없앱니다. 화면 코드는 어느 모드인지 모릅니다.
- Workers는 정적 자산을 한도 없이 내보내고, 하루 10만 요청의 무료 한도 안에서 `/api`만 처리합니다. 기록은 [docs/backend.md](../backend.md), [docs/ci-deploy.md](../ci-deploy.md)에 있습니다.
- jsonb 문서 모델은 데이터가 수백 건 규모라 요청마다 저장소를 통째로 읽어도 충분합니다.

## 5. 트레이드오프

- 데이터가 커지면 문서 모델을 정규화된 테이블로 옮겨야 합니다(`Storage` 인터페이스만 다시 구현).
- 웹소켓 대신 폴링이라 반영이 조작 중 2.5초 간격으로 늦습니다. 여러 기기 웹소켓에는 Durable Objects가 필요합니다.
- 무료 한도(Worker 요청·Hyperdrive 쿼리 각각 하루 10만 건) 때문에 폴링 간격을 줄일 수 없습니다.
