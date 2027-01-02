import { expect, type Page, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { expectAccessibleLayout } from './helpers';

// 쉬지 않고 움직이는 화면이라 추적 기록을 켜면 그림을 저장하느라 멈춥니다.
test.use({ trace: 'off' });

/** 소개 화면(public/intro): 처음 온 사람이 보고, 로그인과 현장 앱으로 이어집니다. */
const ready = (page: Page) =>
  expect(page.locator('body')).toHaveClass(/ready/, { timeout: 15_000 });

test('처음 오면 소개 화면을 보여 주고, 건너뛰면 로그인으로, 다음부터는 바로 로그인으로 갑니다', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.waitForURL(/\/intro\//);
  await page.getByRole('link', { name: '건너뛰고 로그인' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '백오피스 로그인' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: '백오피스 로그인' })).toBeVisible();
  // 로그인 화면에서 다시 볼 수 있습니다.
  await page.getByRole('link', { name: '소개 화면' }).click();
  await ready(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(/서울에서 세계로/);
  expect(errors).toEqual([]);
  // 로그인 화면은 쪽 사이 전환에 참여하지 않아, 이 규칙이 있으면 옮길 때마다 브라우저가 오류를 냅니다.
  const transitions = await page.evaluate(
    () =>
      [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((rule) => rule.cssText.includes('@view-transition')).length,
  );
  expect(transitions).toBe(0);
});

test('소개 화면에 적힌 버전은 지금 판과 같습니다', async ({ page }) => {
  const source = readFileSync(new URL('../package.json', import.meta.url), 'utf8');
  const version = /"version": "([^"]+)"/.exec(source)?.[1] ?? '';
  expect(version).not.toBe('');
  await page.goto('/intro/');
  await expect(page.getByText(`v${version} · 백오피스`)).toHaveCount(1);
});

test('깊은 주소로 오면 소개 화면이 가로막지 않습니다', async ({ page }) => {
  await page.goto('/inventory');
  await expect(page.getByRole('heading', { level: 1, name: '백오피스 로그인' })).toBeVisible();
  expect(new URL(page.url()).searchParams.get('returnUrl')).toBe('/inventory');
});

test('끝까지 내려도 외부 요청·오류·접근성 위반이 없고 가로로 넘치지 않습니다', async ({
  page,
}, info) => {
  test.setTimeout(120_000);
  const outside: string[] = [];
  const errors: string[] = [];
  page.on('request', (request) => {
    if (!/^(http:\/\/localhost|data:|blob:)/.test(request.url())) outside.push(request.url());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // 움직이는 도중의 옅은 글자를 대비 위반으로 세지 않도록 다 나타난 모습을 봅니다.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/intro/index.html');
  await ready(page);
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < height; y += 600) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(60);
  }
  await page.waitForTimeout(1500);
  await expectAccessibleLayout(page);
  await page.screenshot({ path: info.outputPath('end.png') });
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('맡은 일 탭은 방향키로 바뀌고, 휴대폰 메뉴는 Escape로 닫힙니다', async ({ page }, info) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/intro/index.html');
  await ready(page);
  await page.getByRole('tab', { name: '재고 담당' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: '실사 담당' })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: '실사 담당' })).toBeVisible();
  if (info.project.name !== 'mobile') return;
  const menu = page.getByRole('button', { name: '메뉴', exact: true });
  await menu.click();
  await expect(page.getByRole('navigation', { name: '휴대폰 메뉴' })).toBeVisible();
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute('aria-expanded', 'false');
});
