import { expect, type Page, test } from '@playwright/test';
import { loginBackoffice, loginCount, resetDemo } from './helpers';

/**
 * 시각 회귀(`toHaveScreenshot`). 두 앱 주요 화면(데스크톱·모바일)과 Storybook 스토리를 기준 이미지와 비교합니다.
 * - 기준 이미지는 Linux CI 결과물입니다(`visual.spec.ts-snapshots/*-linux.png`). 글꼴 렌더링이 운영체제마다 달라
 *   다른 운영체제에서는 건너뜁니다(VISUAL=1이면 그 운영체제의 기준 이미지로 돌림).
 * - 데모 시드는 지금 시각을 기준으로 날짜를 만들므로 시작 시각을 고정하고(page.clock), 움직임은 끕니다.
 * - 화면을 일부러 바꿨으면 CI 실패 리포트의 실제 이미지를 확인한 뒤 `visual.spec.ts-snapshots/`의 파일을 그
 *   이미지로 바꿉니다(docs/development.md).
 */
const FIXED_NOW = new Date('2026-11-20T10:00:00+09:00');

test.beforeEach(async ({ page }) => {
  test.skip(
    process.platform !== 'linux' && process.env['VISUAL'] !== '1',
    '기준 이미지는 Linux CI 결과물입니다.',
  );
  // 시작 시각만 고정하고 시간은 흐르게 둡니다(고정하면 Date.now로 기다리는 Angular @defer의 minimum이 끝나지 않음).
  await page.clock.install({ time: FIXED_NOW });
});

/** 데이터가 다 그려지고 움직이는 요소가 멈춘 뒤 찍습니다. */
async function snap(page: Page, name: string, story = false): Promise<void> {
  // 화면은 늦게 받는 조각(운영 현황 차트 등)의 "불러오는 중"이 사라진 뒤 찍습니다(스토리는 그 상태 자체를 보여 줌).
  if (!story) await expect(page.getByText(/불러오는 중/)).toHaveCount(0);
  // 두 앱은 페이지를 받고 1~3초 뒤 나머지 한글 글꼴 조각 CSS를 붙입니다(rest-fonts). 붙은 뒤 찍습니다.
  if (!story)
    await page.waitForFunction(() =>
      [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].some(
        (link) => link.href.endsWith('sog-sans-rest.css') && link.media === 'all',
      ),
    );
  await page.waitForLoadState('networkidle');
  // 한글 글꼴은 글자 묶음별 조각을 쓸 때만 받아, 받기 전후로 글자 모양이 달라집니다. 모든 조각을 받은 뒤 찍습니다.
  await page.evaluate(async () => {
    await Promise.all([...document.fonts].map((font) => font.load().catch(() => undefined)));
    await document.fonts.ready;
  });
  await expect(page).toHaveScreenshot(`${name}.png`, {
    animations: 'disabled',
    caret: 'hide',
    maxDiffPixelRatio: 0.01,
  });
}

test.describe('백오피스', () => {
  test('주요 화면', async ({ page }) => {
    test.setTimeout(120_000);
    await resetDemo(page);
    await page.goto('/login');
    await expect(page.getByRole('heading', { level: 1, name: '백오피스 로그인' })).toBeVisible();
    await snap(page, 'backoffice-login');
    await loginBackoffice(page);
    for (const [path, name, ready] of [
      ['/', 'backoffice-dashboard', '운영 현황'],
      ['/inventory', 'backoffice-inventory', '재고'],
      ['/inventory/sku-10201', 'backoffice-sku', '산업용 USB-C 케이블 1m'],
      ['/counts', 'backoffice-counts', '재고 실사'],
      ['/counts/ct-003', 'backoffice-count-detail', 'A구역 2통로 순환 실사'],
      ['/orders', 'backoffice-orders', '출고 지시'],
      ['/map', 'backoffice-map', '창고 도면'],
      ['/activity', 'backoffice-activity', '활동 기록'],
      ['/labels?sku=sku-10201', 'backoffice-labels', '바코드 라벨'],
    ] as const) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: ready })).toBeVisible();
        await snap(page, name);
      });
    }
  });
});

test.describe('실사 앱', () => {
  test('주요 화면', async ({ page }) => {
    test.setTimeout(120_000);
    await resetDemo(page);
    await page.goto('/count/start');
    await expect(page.getByRole('heading', { level: 1, name: '누가 실사하나요?' })).toBeVisible();
    await snap(page, 'count-start');
    await loginCount(page);
    await expect(page.getByRole('link', { name: /A구역 2통로/ })).toBeVisible();
    await snap(page, 'count-tasks');
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expect(page.locator('a.line').first()).toBeVisible();
    await snap(page, 'count-task');
    await page.locator('a.line').first().click();
    await expect(page.getByRole('button', { name: '1 더하기' })).toBeVisible();
    await snap(page, 'count-line');
    await page.getByRole('link', { name: '피킹' }).click();
    await expect(page.locator('a.card[href*="/picks/"]').first()).toBeVisible();
    await snap(page, 'count-picks');
    await page.getByRole('link', { name: '보낼함·설정' }).click();
    await expect(page.getByRole('switch', { name: '오프라인 모의' })).toBeVisible();
    await snap(page, 'count-settings');
  });
});

const StoryIndex = {
  /** Storybook index.json에서 스토리(문서 제외) id만 고릅니다. */
  ids(body: unknown): string[] {
    if (typeof body !== 'object' || body === null || !('entries' in body)) return [];
    const entries = body.entries;
    if (typeof entries !== 'object' || entries === null) return [];
    return Object.values(entries).flatMap((entry: unknown) =>
      typeof entry === 'object' &&
      entry !== null &&
      'type' in entry &&
      entry.type === 'story' &&
      'id' in entry &&
      typeof entry.id === 'string'
        ? [entry.id]
        : [],
    );
  },
};

for (const app of ['backoffice', 'count'] as const) {
  test(`Storybook: ${app}의 모든 스토리`, async ({ page }, testInfo) => {
    // 스토리는 화면 크기와 관계없이 한 번만 비교합니다.
    test.skip(testInfo.project.name !== 'visual-desktop', '데스크톱에서만');
    test.setTimeout(240_000);
    const index = await page.request.get(`/storybook/${app}/index.json`);
    expect(index.ok(), `Storybook을 빌드해야 합니다(pnpm check build)`).toBe(true);
    const ids = StoryIndex.ids(await index.json());
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      await test.step(id, async () => {
        await page.goto(`/storybook/${app}/iframe.html?id=${id}&viewMode=story`);
        // 스토리가 그려지면 Storybook이 body에 sb-show-main을 붙입니다(빈 스토리도 있음).
        await expect(page.locator('body.sb-show-main')).toBeAttached();
        await snap(page, `storybook-${app}-${id}`, true);
      });
    }
  });
}
