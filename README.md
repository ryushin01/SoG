# SoG - System of Goods

[![CI](https://github.com/ryushin01/SoG/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/ryushin01/SoG/actions/workflows/ci.yml)
![version](https://img.shields.io/badge/version-1.16.1-911a46)
![Angular](https://img.shields.io/badge/Angular-22-DD0031?logo=angular&logoColor=white)
![Storybook](https://img.shields.io/badge/Storybook-10-FF4785?logo=storybook&logoColor=white)

물류창고 재고를 관리하는 백오피스와, 현장에서 재고 실사·피킹을 하는 작업자용 PWA를 담은 모노레포입니다. 동시 수정, 실사 중 입출고, 마지막 재고를 둔 출고 경쟁, 오프라인에서도 재고가 어긋나지 않게 하는 동시성 제어가 핵심입니다.

**[소개 화면(인트로) 보기](https://sog.ryushin01.workers.dev/intro/)** · **[백오피스 보기](https://sog.ryushin01.workers.dev/)** · **[현장 실사 앱 보기](https://sog.ryushin01.workers.dev/count/)** · **[Storybook](https://sog.ryushin01.workers.dev/storybook/backoffice/)** · 데모 계정 비밀번호는 모두 `sog-demo`입니다. 데이터가 서버(Postgres)에 있어, 휴대폰의 실사 앱에서 센 수량과 피킹이 PC의 백오피스에 바로 나타납니다.

> **프로젝트 상태:** 실제 창고에 쓰지 않는 **포트폴리오 프로젝트**입니다. 운영 사이트는 Cloudflare Workers + Neon(Postgres) 위의 실제 서버이고, 개발 서버와 `pnpm preview`는 같은 코드를 브라우저 안(IndexedDB)에서 돌리는 데모 서버입니다. 데이터는 모두 가상이고(6개 구역 132칸, 120개 품목, 관리자 3명·작업자 6명, 60일치 입출고, [구성](docs/DEVELOPMENT.md#데모-데이터)) 매일 03:00(KST)에 처음 상태로 돌아갑니다.

## 목차

- [핵심 화면](#핵심-화면)
- [주요 기능](#주요-기능)
- [기술 스택](#기술-스택)
- [시작하기](#시작하기)
- [프로젝트 구조](#프로젝트-구조)
- [문서](#문서)
- [웹 폰트](#웹-폰트)
- [출처](#출처)

## 핵심 화면

| 소개 화면 | 소개 화면(휴대폰) |
|---|---|
| ![남색 우주에 점으로 그린 지구, 서울 본 창고에서 세계 도시로 퍼지는 빛나는 선, 큰 제목 서울에서 세계로](docs/images/intro-hero.jpg) | <img src="docs/images/intro-mobile.jpg" alt="휴대폰 폭의 소개 화면. 제목 아래 지구와 떠 있는 메뉴" width="240"> |

품목 사진은 이미지 파일 없이 코드(SVG)로 그렸습니다. 다른 화면은 [디자인 문서](docs/design.md#화면)에 있습니다.

| 운영 현황 | 동시 수정 충돌 |
|---|---|
| ![재고 금액·보유 수량·부족 품목·진행 중 실사·재고 정확도 수치와 14일 입고·출고 막대 차트](docs/images/backoffice-dashboard.jpg) | ![다른 관리자가 먼저 저장해 안전 재고의 내 입력 25와 최신 값 40을 나란히 보여 주는 충돌 안내](docs/images/backoffice-conflict.jpg) |

| 출고 지시 | 현장 앱 피킹 |
|---|---|
| ![한빛리테일 출고 지시의 피킹 동선 표, 위에 현장 앱의 이서준이 A-01-04-3 케이블 타이 300mm 앞에 있다는 접속 표시](docs/images/backoffice-order.jpg) | ![휴대폰 화면의 피킹 동선, 첫 로케이션이 펼쳐져 수량 4와 집음 확인 버튼이 보이고 다음 로케이션은 8/8 집음](docs/images/count-pick.jpg) |

| 배송 지도 | 배송 상세 |
|---|---|
| ![서울에서 세계 도시로 뻗은 상태별 색 선의 세계 지도와 국내 지도, 위에 움직이는 중·지연·정시 도착률 지표](docs/images/backoffice-deliveries.jpg) | ![네덜란드 유통 허브로 가는 지연된 배송. 두바이를 거치는 길의 지도와 수정·삭제 단추](docs/images/backoffice-delivery.jpg) |

| 배송 지구본(3D) | 반품 |
|---|---|
| ![어두운 지구본에 서울에서 세계 도시로 뻗은 상태별 색 선, 오른쪽에 국내 지도, 위에 2D 지도와 3D 지구본을 고르는 단추](docs/images/backoffice-globe.jpg) | ![반품 목록. 위에 돌아오는 중·검수 대기·재입고한 비율·많은 까닭 지표, 아래에 상태와 지금 위치, 검수하기 단추가 있는 표](docs/images/backoffice-returns.jpg) |

| 변경 이력 | 백오피스 로그인 |
|---|---|
| ![품목의 변경 이력 표. 유신이 안전 재고를 60에서 40으로 바꾼 v2 기록 위에, 신하늘의 25 입력이 버전 충돌로 막힌 기록과 이 값으로 다시 버튼](docs/images/backoffice-history.jpg) | ![신하늘·유신·이예린 관리자 계정 선택, 비밀번호 칸과 데모 비밀번호 sog-demo 안내가 있는 로그인 화면](docs/images/backoffice-login.jpg) |

| 현장 앱 포장 | 현장 앱 상차 |
|---|---|
| ![휴대폰 화면의 포장. 물건 바코드 칸, 품목마다 담은 수, 상자 크기와 무게, 남은 개수를 알려 주는 단추](docs/images/count-pack.jpg) | ![휴대폰 화면의 상차. 53개 가운데 실은 상자 수와 막대, 다른 편의 상자를 찍었을 때 옮길 상차문을 알려 주는 안내](docs/images/count-trip.jpg) |

| 창고 이동 |
|---|
| ![창고 이동 목록. 옮기는 중·옮기는 수량·받을 차례·차이 지표와 이동마다 보내는 창고, 받는 창고, 상태, 받은 수량](docs/images/backoffice-transfers.jpg) |

| 통관 | 수출 서류 |
|---|---|
| ![통관 목록. 서류 준비·신고 중·도착국 통관 중·보류 지표와 배송마다 상태, 서류 수, 다음 할 일](docs/images/backoffice-customs.jpg) | ![수출 서류. 왼쪽에 상업 송장 미리보기, 오른쪽에 서류 세 장의 상태와 신고 기록](docs/images/backoffice-export.jpg) |

| 운송편 | 상자 송장 |
|---|---|
| ![운송편 목록. 상차문, 출발 시각, 실은 상자 막대, 실을 배송](docs/images/backoffice-trips.jpg) | ![상자마다 한 장씩 인쇄하는 송장. 도착 도시, 받는 곳, 상자 번호, 바코드](docs/images/backoffice-box-labels.jpg) |

| 현장 앱 품목 실사 | 오프라인 보낼함 |
|---|---|
| ![휴대폰 화면의 품목 실사. 큰 품목 그림과 다른 각도 그림 세 장, 실사 순서(1 OF 23)와 품목 번호](docs/images/count-item.jpg) | ![오프라인 모의 스위치가 켜져 있고 보내기를 기다리는 실사 기록 한 건이 있는 보낼함](docs/images/count-outbox.jpg) |

## 주요 기능

**백오피스** (`apps/backoffice`, 주소 `/`)

| 기능 | 내용 |
|---|---|
| 소개 화면 | 처음 오면 서울에서 세계로 이어지는 지구와 스크롤 이야기를 보여 줌(건너뛰기, 움직임 줄이기, 휴대폰). 지구 위의 도시와 건수는 백오피스의 배송 자료이고 20초마다 다시 봄. [원본과의 대조표](docs/INTRO-REFERENCE.md) |
| 로그인 | 관리자만 로그인(탭마다 다른 계정으로 동시 수정 시연), 관리 기능은 서버가 역할로 막음 |
| 운영 현황 | 재고 금액·수량, 부족·품절, 진행 중 실사, 재고 정확도, 14일 입출고 차트(키보드로 값 읽기, 표 보기), 구역별 재고, 최근 활동 |
| 재고 | 품목명·코드·바코드 검색, 분류·상태·구역 필터(주소에 남음), 열 정렬·열 숨김·행 고르기(TanStack Table), 필터 그대로 또는 고른 품목만 CSV 내보내기·바코드 라벨 인쇄. 다른 탭에서 입출고가 일어나면 표가 바로 바뀜 |
| 품목 상세 | 기본 정보 수정, 로케이션별 재고 조정, 입고·출고·이동 등록, 이동 기록, 누가 무엇을 바꿨는지와 충돌로 막힌 시도를 보여 주는 변경 이력 표(정렬·대상 거르기·페이지·열 숨김, 그때 값 불러오기), 바코드 라벨 인쇄 |
| 바코드 라벨 | EAN-13 바코드와 품목 이름·코드·분류·단위를 A4 라벨 용지(3×8칸, 64×33.9mm)나 라벨 프린터(50×30mm)로 인쇄. 미리보기는 실제 크기, 크기·품목당 장수는 주소에 남음. SVG로 그려 현장 앱 카메라·스캐너로 읽힘 |
| 안전 재고 알림 | 입출고·재고 조정·실사 승인·출고·안전 재고 변경으로 품목이 정상 → 부족, 부족 → 품절로 나빠지면 바꾼 사람과 다른 탭 모두에게 경고 알림(그 품목으로 가는 링크)을 띄우고 활동 기록에 남김 |
| 재고 실사 | 구역 단위 작업 생성(블라인드 실사), 현장 진행 실시간 확인, 차이 검토 표(정렬·거르기·페이지·열 숨김·행 고르기), 재실사 요청, 승인 시 재고 반영, 차이 보고서 CSV(고른 항목만도) |
| 출고 지시 | 만들 때 가용 재고를 로케이션별로 예약(동시에 같은 재고를 잡으면 한쪽만 성공), 피킹 진행 실시간 확인, 출고 확정(덜 집은 예약은 해제), 취소 |
| 배송 | 서울에서 나가는 배송의 등록·조회·수정·삭제. 상태별 여덟 색 선의 세계·국내 지도(2D)와 잡고 돌리는 지구본(3D, 길을 누르면 그 배송이 열림), 지연·정시 도착률 지표, 상태로 거르는 목록과 CSV. 단계와 문제를 바꾸면 지나온 길에 남고 다른 탭의 지도도 바로 바뀜. 도시는 실제 좌표, 거래처·운송사는 가상 |
| 포장·송장·상차 | 출고를 확정한 지시에서 배송을 등록하면 집은 물건을 품목의 부피와 무게로 나눠 상자마다 담을 것을 정함. 현장 앱에서 물건을 찍어 담고 상자를 닫으면 무게와 기록이 배송에 남음. 상자마다 붙일 송장(Code 128 바코드, 100×70mm) 인쇄. 포장을 마친 배송을 운송편에 배정하고, 현장에서 상자를 모두 실으면 출발. 다른 편의 상자는 옮길 상차문을 알려 줌. 닫기와 싣기는 오프라인에서도 되고 연결되면 보냄 |
| 통관·수출 서류 | 해외로 가는 배송의 서류와 세관 진행. 포장이나 배송 내용으로 상업 송장·포장 명세서·원산지 증명을 채우고, 셋을 갖추면 수출 신고. 보류된 배송은 모자란 서류를 다시 내면 통관이 이어짐. 서류 세 장은 A4로 인쇄. 세관과 신고 번호는 가상 |
| 반품 | 되돌아오는 물건의 등록·입고 확인·검수·삭제. 검수에서 재입고·격리·폐기로 수량을 나누면 재입고한 만큼 고른 로케이션의 재고에 바로 더해지고 이동 기록이 남음. 돌아오는 중·검수 대기·재입고 비율·많은 까닭 지표와 CSV. 다른 탭의 목록도 바로 바뀜 |
| 창고 이동 | 평택 1센터와 해외 거점(로테르담·로스앤젤레스·싱가포르) 사이로 재고를 옮김. 보내면 나가는 창고에서 바로 빠지고, 받은 수량만 들어오는 창고에 더함. 출고로 묶인 재고는 보낼 수 없고, 모자라게 받으면 차이로 남음. 평택의 이동은 입출고 기록에도 남음 |
| 창고 도면 | 구역·통로·랙·단을 실제 배치대로 펼친 격자. 칸마다 보유 수량, 부족·품절, 실사 중 표시, 칸을 고르면 보관 품목. 품목 찾기(그 품목이 있는 칸 표시, 품목 상세에서 바로 감) |
| 함께 보는 사람 | 같은 품목·실사 작업을 지금 보고 있는 관리자와 작업자, 수정 중 여부, 작업자가 세고 있는 품목 |
| 활동 기록 | 입출고, 실사, 정보 수정, 재고 알림, 막아 낸 동시 수정 충돌. 종류·사람으로 거르기(주소에 남음), 표 정렬·페이지·열 숨김, 더 보기, 필터 그대로 CSV 내보내기 |

**현장 실사 앱** (`apps/count`, 주소 `/count/`, PWA)

| 기능 | 내용 |
|---|---|
| 작업 | 작업자로 로그인하면(기기에 유지) 배정된 실사 작업이 열림. 로케이션 순서로 묶은 품목 목록 |
| 품목 실사 | 사진 갤러리, 같은 품목의 다른 로케이션, 큰 −/+ 수량 입력, 블라인드 실사, 메모. 저장하면 다음 품목으로 |
| 피킹 | 배정된 출고 지시를 로케이션 동선 순서로, 집은 수량 확인, 덜 집으면 사유. 받은 목록·동선은 오프라인에서도 봄 |
| 바코드 | 현장 스캐너(키보드 입력)나 카메라(BarcodeDetector 지원 기기)로 찍으면 해당 품목으로 이동, 진동으로 결과 알림 |
| 함께 세기 | 다른 작업자가 같은 품목 앞에 있으면 알려 이중 실사를 막음 |
| 오프라인 | 센 수량은 기기 보낼함에 먼저 저장, 연결되면 자동으로 보냄. 진행 중 작업은 미리 받아 둠 |
| 당겨서 새로 고침 | 작업·품목·피킹 화면에서 아래로 당기거나 화면 끝의 **다시 불러오기**를 누르면 새로 받음. 보낼함의 미전송 실사는 지우지 않고(연결되어 있으면 먼저 보냄), 오프라인이면 받아 둔 내용으로 안내 |
| 설치 | 서비스 워커와 앱 매니페스트로 홈 화면에 설치, 연결이 끊긴 곳에서도 열림, 새 버전 알림 |

**동시성 제어**: ETag·If-Match 낙관적 잠금(412 충돌 비교), 쓰기 직렬화(브라우저 Web Locks, 서버 Postgres 트랜잭션 잠금), 멱등 키, 실사 중 이동을 반영하는 정산 규칙, 재고 예약, 중복 제출 잠금, 실시간 반영, 충돌 전에 알려 주는 접속 표시(presence). 자세한 내용은 [동시성 제어](docs/concurrency.md), 로그인·권한은 [실제 서버](docs/backend.md#로그인과-권한)에 있습니다.

## 기술 스택

![Angular, TypeScript, PostgreSQL, Vite, pnpm, Vitest, Cloudflare, GitHub Actions](https://skillicons.dev/icons?i=angular,ts,postgres,vite,pnpm,vitest,cloudflare,githubactions)

| 구분 | 사용 기술 |
|---|---|
| 구성 | pnpm 워크스페이스, Turborepo, Feature-Sliced Design v2.1 (Steiger로 검사) |
| 프레임워크 | Angular 22 (standalone, zoneless, signals, `@if`·`@for`, `@defer`, Signal Forms, `httpResource`), TypeScript 6, TanStack Table 9(`@tanstack/angular-table`, `injectTable` + signal 상태) |
| PWA | @angular/service-worker(SwUpdate), Web App Manifest, BarcodeDetector, Vibration API |
| 서버·데이터 | Cloudflare Workers(정적 자산 + `/api`), Hyperdrive, Neon Postgres, node-postgres, PGlite(테스트·로컬), 브라우저 데모 서버(IndexedDB, Web Locks, BroadcastChannel), Faker.js(`fakerKO`, 고정 seed 데모 시드 생성), Zod 4(`zod/mini`, 요청 본문·기기 저장값·응답 스키마) |
| 품질 | ESLint(angular-eslint, 템플릿 접근성 규칙), Prettier, husky + lint-staged, Vitest 5 + Testing Library + fake-indexeddb, Storybook 10(angular-vite) 스토리 테스트(실제 브라우저 + axe), Playwright + axe(프로덕션 빌드·배포 사이트 E2E), size-limit, Lighthouse CI |
| 모니터링 | Sentry(DSN이 있을 때만), web-vitals (`@sog/monitoring`) |
| 배포 | Cloudflare Workers(두 앱과 API를 한 주소로), GitHub Actions, Dependabot |

## 시작하기

Node.js 22(`.nvmrc`, CI와 같은 버전)와 pnpm 12가 필요합니다(Node 26에서는 현장 앱의 일부 컴포넌트 테스트가 실패).

```bash
corepack enable pnpm
pnpm install
pnpm dev    # 백오피스 http://localhost:4200 · 실사 앱 http://localhost:4200/count/
```

`.env` 없이 데모 데이터(브라우저 안 데모 서버)로 돌고, 인터넷이 끊겨도 됩니다. 운영에서 DB(Neon)가 끊기면 데모 데이터로 대신 보여 주고 안내를 띄웁니다([실제 서버](docs/backend.md#모드-고르기)).

| 명령 | 설명 |
|---|---|
| `pnpm build` | 두 앱 프로덕션 빌드 |
| `pnpm preview` | 빌드한 두 앱을 배포 구조로 띄움(http://localhost:4300, 데모 모드) |
| `pnpm preview:api` | 실제 서버 모드로 띄움(/api를 PGlite 위의 서버가 받음, 계정·Docker 불필요) |
| `pnpm test` | 업무 서버(브라우저·Postgres), 도메인 규칙, 두 앱 컴포넌트 테스트 |
| `pnpm test:storybook` | 모든 스토리를 실제 브라우저에서 렌더링하고 접근성 검사 |
| `pnpm site` → `pnpm size` / `pnpm lhci` | 배포 구조로 합친 뒤 번들 크기 / Lighthouse 기준 검사 (먼저 `build` 필요) |
| `pnpm e2e` | 프로덕션 빌드 E2E, 데모 모드(데스크톱·모바일)와 실제 서버 모드 (`E2E_BASE_URL`을 주면 배포된 사이트 검사) |
| `pnpm --dir e2e screenshots` | README·디자인 문서 화면과 두 앱의 공유 미리보기(OG) 이미지 다시 찍기 (먼저 `build`, 브라우저 안 데모 서버의 가상 데이터) |
| `pnpm typecheck` / `pnpm lint` | 타입 검사 / ESLint와 FSD 규칙 검사(Steiger) |
| `pnpm --filter @sog/backoffice storybook` | 백오피스 Storybook (`http://localhost:6006`) |

## 프로젝트 구조

```
apps/
├─ backoffice/   WMS 백오피스 (FSD: app · pages · widgets · features · entities · shared)
└─ count/        현장 재고 실사 PWA (FSD)
packages/
├─ domain/       타입, 재고 규칙, 실사 정산, 품목 그림(SVG)
├─ wms-server/   업무 서버 코드(core: 공통 처리·조회 모델, routes: 품목·실사·출고). 저장소를 갈아 끼워 브라우저·서버에서 함께 씀
├─ wms-api/      실제 서버(/api): Postgres 저장소, 변경 피드, 접속 표시, Cloudflare Worker 진입점
├─ wms-client/   Angular HTTP 연결, 변경 알림, 접속 표시, 네트워크 상태, 중복 제출 잠금
└─ monitoring/   Sentry·Web Vitals(DSN이 있을 때만)
e2e/             프로덕션 빌드 E2E(Playwright + axe), README 화면 촬영
scripts/         검사(`pnpm check`), 배포 구조 조립, 정적 서버, 글꼴 조각
docs/            문서와 스크린샷
```

## 문서

| 문서 | 내용 |
|---|---|
| [개발 가이드](docs/DEVELOPMENT.md) | 구조, Angular 사용 방식, FSD, 개발 서버, 테스트, 접근성 점검 |
| [아키텍처](docs/ARCHITECTURE.md) | 구성 요소, 두 실행 모드, 데이터 흐름, 배포 구조, [ADR](docs/adr/001-angular-cloudflare-workers.md) |
| [시퀀스 다이어그램](docs/sequence-diagrams.md) | 낙관적 잠금 충돌, 현장 실사 보낼함과 실시간 반영, 출고 지시 재고 예약, 실사 승인 정산 |
| [디자인](docs/design.md) | 참고 사이트, 두 앱의 디자인 토큰, 품목 그림 |
| [실제 서버](docs/backend.md) | 두 가지 실행 모드, 로그인과 권한, Postgres 저장 구조, 변경 피드, 배포 |
| [동시성 제어](docs/concurrency.md) | 낙관적 잠금, 쓰기 직렬화, 멱등 키, 실사 정산, 접속 표시, 화면 쪽 경쟁, 오프라인 |
| [배포](docs/DEPLOYMENT.md) | 배포처·운영 주소, 다시 배포하기, 되돌리는 방법 |
| [CI · 배포](docs/ci-deploy.md) | GitHub Actions, Cloudflare Workers, 배포된 사이트 검사, Dependabot |
| [운영 런북](docs/RUNBOOK.md) | 로그 보는 곳, 되돌리기, DB 끊김·무료 한도 같은 문제별 조치 |
| [보안 정책](SECURITY.md) · [로드맵](ROADMAP.md) | 제보 방법·비밀값·헤더, 버전별 흐름과 다음 후보 |
| [버전 기록](CHANGELOG.md) | 버전별 변경 내용 |

## 웹 폰트

| 글꼴 | 쓰는 곳 | 굵기 |
|---|---|---|
| 수트(SUIT) | 한글 본문·제목 (백오피스) | 400·500·600·700·800 |
| Newsreader | 영문·숫자 (백오피스) | 가변 200~800 |
| Do Hyeon(도현) | 한글 (실사 앱) | 400 |
| Rethink Sans | 영문·숫자 (실사 앱) | 가변 400~800 |
| IBM Plex Mono | 품목 코드·로케이션·수량 (영문·숫자) | 400·500 |

- 모두 앱과 함께 내보내 외부 글꼴 서버에 연결하지 않습니다. 저작자·라이선스·원본은 아래 출처 표에 있습니다.
- 수트와 Do Hyeon은 화면에 쓰는 글자만 담은 작은 파일을 먼저 받고, 나머지는 글자 묶음별 조각을 쓸 때만 받습니다(`pnpm fonts`로 다시 만듦, fontTools 필요).
- 수트는 OFL 예약 이름 때문에 줄인 파일의 글꼴 이름을 `SoGSans`로 바꿨습니다.
- 실사 앱은 서비스 워커가 화면 글자 파일을 미리 받아 오프라인에서도 같은 글꼴로 보입니다.

## 출처

| 자료 | 저작자 | 사용 허락 | 원본 |
|---|---|---|---|
| Instrument Serif 글꼴 (파비콘·앱 아이콘 SVG의 'SoG' 글자에 쓰인 글자만 넣음) | The Instrument Serif Project Authors | SIL OFL 1.1 | [Instrument/instrument-serif](https://github.com/Instrument/instrument-serif) |
| Newsreader 글꼴 (백오피스 영문·숫자) | The Newsreader Project Authors | SIL OFL 1.1 | [productiontype/Newsreader](https://github.com/productiontype/Newsreader) (`@fontsource-variable/newsreader`로 받음) |
| Do Hyeon(도현) 글꼴 (실사 앱 한글) | The Do Hyeon Project Authors | SIL OFL 1.1 | [Google Fonts](https://fonts.google.com/specimen/Do+Hyeon) |
| Rethink Sans 글꼴 (실사 앱 영문·숫자) | The Rethink Sans Project Authors | SIL OFL 1.1 | [Google Fonts](https://fonts.google.com/specimen/Rethink+Sans) (`@fontsource-variable/rethink-sans`로 받음) |
| IBM Plex Mono 글꼴 | IBM Corp. | SIL OFL 1.1 | [IBM/plex](https://github.com/IBM/plex) (`@fontsource/ibm-plex-mono`로 받음) |
| 배송 지도의 땅 모양 | Natural Earth | 공유 저작물 | [naturalearthdata.com](https://www.naturalearthdata.com/) (`world-atlas` 2.0.2의 50m 자료를 `scripts/build-map.mjs`로 줄임) |
| 소개 화면의 디자인과 그리기 코드 | SecureVision, MK Vision Studio | 허락받아 씀 | [secvision.online](https://secvision.online/en/) |
| Space Grotesk 글꼴 (소개 화면 영문) | The Space Grotesk Project Authors | SIL OFL 1.1 | [floriankarsten/space-grotesk](https://github.com/floriankarsten/space-grotesk) |
| JetBrains Mono 글꼴 (소개 화면 기계 글자) | The JetBrains Mono Project Authors | SIL OFL 1.1 | [JetBrains/JetBrainsMono](https://github.com/JetBrains/JetBrainsMono) |
| 수트(SUIT) 글꼴 (백오피스·소개 화면 한글, 줄인 파일 이름 SoGSans·SoGIntro) | SUNN(윤선) | SIL OFL 1.1 | [sun-typeface/SUIT](https://github.com/sun-typeface/SUIT) |
