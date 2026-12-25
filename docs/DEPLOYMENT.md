# 배포

## 어디에 어떻게 배포되나

| 항목 | 내용 |
|---|---|
| 배포처 | Cloudflare Workers, Worker `sog`(설정 `wrangler.jsonc`) |
| 배포 방법 | `main`에 병합하면 `.github/workflows/ci.yml`의 `deploy` 작업이 검사 통과 뒤 자동 배포 |
| DB | Neon Postgres(Hyperdrive `sog-db`). 표는 서버가 첫 요청에서 만들고 마이그레이션 파일은 없음 |
| 저장소 Secret(이름만) | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| Worker Secret(이름만) | `AUTH_SECRET`, `CRON_SECRET` |

| 운영 주소 | 내용 |
|---|---|
| https://sog.ryushin01.workers.dev/ | 백오피스 |
| https://sog.ryushin01.workers.dev/count/ | 현장 실사 앱 |
| https://sog.ryushin01.workers.dev/storybook/backoffice/ | 백오피스 Storybook |
| https://sog.ryushin01.workers.dev/storybook/count/ | 실사 앱 Storybook |

문서·E2E·테스트·스토리·CI 설정만 바뀐 병합은 배포를 건너뜁니다. 라우팅·캐시·DB 연결·무료 한도 같은 자세한 설명은 [CI · 배포](ci-deploy.md#cloudflare-workers)에 있습니다.

## 다시 배포하기

- 자동 배포가 실패했거나 `main`을 그대로 다시 올릴 때: `gh workflow run ci.yml --ref main`
- 이 Mac에서 직접 올릴 때(`npx wrangler login`이 되어 있어야 함): 깨끗한 작업 폴더에서 CI의 `deploy` 작업과 같은 순서로 돌립니다.

```bash
pnpm install --frozen-lockfile
pnpm turbo run build build-storybook --filter=@sog/backoffice --filter=@sog/count
node scripts/build-cloudflare.mjs
npx --yes wrangler@4.161.0 deploy
```

## 되돌리는 방법

운영이 깨졌으면 원인을 고치기 전에 먼저 되돌립니다. 1~2번은 바로 되돌리는 임시 조치이고, 3번까지 해야 다음 병합 때 문제 코드가 다시 올라가지 않습니다.

1. 배포 목록에서 문제가 생기기 전 버전의 ID를 찾습니다. 목록은 오래된 것부터 나오며 맨 아래가 지금 배포입니다.

   ```bash
   npx --yes wrangler@4.161.0 deployments list --name sog
   ```

2. 그 버전으로 되돌립니다. Cloudflare 대시보드에서는 Workers & Pages → `sog` → Deployments에서 그 버전의 Rollback을 누릅니다.

   ```bash
   npx --yes wrangler@4.161.0 rollback <버전 ID> --name sog --message "<까닭>"
   ```

3. 문제 PR을 되돌리는 PR을 병합합니다(`main`에 직접 푸시하지 않음). 병합하면 `deploy`가 다시 배포합니다.

   ```bash
   git fetch origin && git switch -c fix/revert-<PR 번호> origin/main
   git revert -m 1 --no-commit <병합 커밋>      # squash로 병합한 커밋이면 -m 1을 뺌
   git commit -m "fix: <무엇>을 되돌림"
   git push -u origin fix/revert-<PR 번호>
   gh pr create --fill && gh pr checks --watch
   gh pr merge --merge
   ```

되돌리기는 코드와 화면 파일만 돌립니다. **DB 데이터는 그대로입니다.** 데모 데이터가 어긋났으면 매일 03:00(KST) 예약 작업이 처음 상태로 돌리고, 바로 돌리는 방법은 [런북](RUNBOOK.md#데모-데이터가-어긋남)에 있습니다. `wrangler rollback`은 이 Worker에서 아직 실제로 써 본 적이 없습니다.

### 되돌린 뒤 확인

- 운영 주소 네 곳이 200인지: `curl -s -o /dev/null -w "%{http_code}\n" https://sog.ryushin01.workers.dev/`
- 서버가 답하는지: `curl -s -o /dev/null -w "%{http_code}\n" https://sog.ryushin01.workers.dev/api/trpc/health`가 200(503이면 DB 연결 문제)
- `deployments list`의 맨 아래 버전이 고른 버전 ID인지. PR로 되돌렸으면 `gh run list -w ci.yml -b main -L 3`에서 그 커밋의 `deploy`가 성공했는지
