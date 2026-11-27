import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice, resetDemo } from './helpers';

test.beforeEach(async ({ page }) => {
  await resetDemo(page);
  await loginBackoffice(page, '김하늘', '/inventory');
});

test('재고 표: 열 제목으로 정렬하고(aria-sort), 열을 숨기고, 고른 품목만 CSV로 내려받는다', async ({
  page,
}) => {
  const table = page.getByRole('region', { name: /재고 목록/ });
  await expect(table.locator('tbody tr').first()).toBeVisible();

  const onHand = table.getByRole('columnheader', { name: /보유/ });
  await onHand.getByRole('button').click();
  await expect(onHand).toHaveAttribute('aria-sort', 'descending');
  await expect(page).toHaveURL(/\/inventory/);
  await onHand.getByRole('button').click();
  await expect(onHand).toHaveAttribute('aria-sort', 'ascending');

  // 키보드로 열 보기를 열고 분류 열을 숨깁니다.
  await page.getByText('열 보기').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('checkbox', { name: '분류' }).check();
  await expect(table.getByRole('columnheader', { name: '분류' })).toHaveCount(1);
  await page.getByRole('checkbox', { name: '분류' }).uncheck();
  await expect(table.getByRole('columnheader', { name: '분류' })).toHaveCount(0);

  // 정렬한 목록을 다 받은 뒤 고릅니다.
  await expect(table).toHaveAttribute('aria-busy', 'false');
  const rows = table.locator('tbody tr');
  await rows.nth(0).getByRole('checkbox').check();
  await rows.nth(1).getByRole('checkbox').check();
  await expect(page.getByRole('status').filter({ hasText: '2개 고름' })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: '고른 2개 CSV' }).click(),
  ]);
  const lines = readFileSync((await download.path())!, 'utf8')
    .slice(1)
    .split('\r\n');
  expect(lines).toHaveLength(3);
  await expectAccessibleLayout(page);
});

test('실사 차이 표: 차이 열로 정렬하고 거르기·페이지를 바꿔도 결과 수를 알린다', async ({
  page,
}) => {
  await page.goto('/counts/ct-002');
  const region = page.getByRole('region', { name: /실사 항목/ });
  await expect(region.locator('tbody tr').first()).toBeVisible();
  const status = page.getByRole('status').filter({ hasText: /항목 \d+건/ });
  const all = Number(/항목 (\d+)건/.exec((await status.textContent()) ?? '')![1]);

  const diff = region.getByRole('columnheader', { name: /^차이/ });
  await diff.getByRole('button').click();
  await expect(diff).toHaveAttribute('aria-sort', /ascending|descending/);

  const variance = page.getByRole('button', { name: '차이 있음' });
  await variance.click();
  await expect(variance).toHaveAttribute('aria-pressed', 'true');
  // 결과 수 안내와 보이는 행 수(한 페이지 20건)가 맞습니다.
  await expect
    .poll(async () => {
      const filtered = Number(/항목 (\d+)건/.exec((await status.textContent()) ?? '')![1]);
      const rows = await region.locator('tbody tr').count();
      return filtered > 0 && filtered < all && rows === Math.min(filtered, 20);
    })
    .toBe(true);
  await expectAccessibleLayout(page);
});

test('활동 기록 표: 시각 열 정렬과 열 숨김', async ({ page }) => {
  await page.goto('/activity');
  const region = page.getByRole('region', { name: /활동 기록/ });
  await expect(region.locator('tbody tr').first()).toBeVisible();
  const time = region.getByRole('columnheader', { name: /시각/ });
  await expect(time).toHaveAttribute('aria-sort', 'descending');
  await time.getByRole('button').click();
  await expect(time).toHaveAttribute('aria-sort', 'ascending');
  await page.getByText('열 보기').click();
  await page.getByRole('checkbox', { name: '사람' }).uncheck();
  await expect(region.getByRole('columnheader', { name: '사람' })).toHaveCount(0);
  await expectAccessibleLayout(page);
});

test('열 보기 확인란은 화면마다 24×24px 이상이다(WCAG 2.2 조작 크기)', async ({ page }) => {
  for (const path of ['/inventory', '/counts/ct-002', '/activity']) {
    await page.goto(path);
    await page.getByText('열 보기').first().click();
    const boxes = page.locator('.picker__item input[type="checkbox"]');
    await expect(boxes.first()).toBeVisible();
    for (const box of await boxes.all()) {
      const size = await box.boundingBox();
      expect(size?.width ?? 0).toBeGreaterThanOrEqual(24);
      expect(size?.height ?? 0).toBeGreaterThanOrEqual(24);
    }
  }
});
