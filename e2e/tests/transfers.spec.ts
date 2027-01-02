import { expect, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice } from './helpers';

/** 창고 이동: 만들기(바로 보냄) → 받기, 모자라게 받기, 다른 탭에 바로 보이기 */
test('도착한 이동을 모자라게 받으면 차이가 남고, 다른 탭에도 바로 보입니다', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await loginBackoffice(other, '박도윤', '/transfers');
  await loginBackoffice(page, '김하늘', '/transfers');
  const arrived = page.getByRole('row').filter({ hasText: '도착, 확인 대기' });
  const code = (await arrived.getByRole('cell').first().innerText()).trim();
  await arrived.getByRole('button', { name: `${code} 받기` }).click();
  const dialog = page.getByRole('dialog', { name: `이동 ${code}` });
  await expect(dialog.getByText('보낸 수량과 같습니다.')).toBeVisible();
  const first = dialog.getByRole('spinbutton').first();
  await first.fill('999');
  await dialog.getByRole('button', { name: '받기' }).click();
  await expect(dialog.getByText('보낸 수량보다 많습니다.')).toBeVisible();
  await first.fill('158');
  await expect(dialog.getByText(/2개 모자랍니다/)).toBeVisible();
  await dialog.getByLabel('메모').fill('상자가 찢어져 둘을 뺐습니다.');
  await dialog.getByRole('button', { name: '받기' }).click();
  await expect(dialog).toBeHidden();
  const row = other.getByRole('row', { name: new RegExp(code) });
  await expect(row).toContainText('차이 있음');
  await expect(row).toContainText('2개 모자람');
  await row.getByRole('button', { name: `${code} 내용 보기` }).click();
  await expect(other.getByText('상자가 찢어져 둘을 뺐습니다.')).toBeVisible();
});

test('평택에서 거점으로 보내면 재고가 줄고, 보낼 수 있는 것보다 많으면 막습니다', async ({
  page,
}) => {
  await loginBackoffice(page, '김하늘', '/transfers');
  await page.getByRole('button', { name: '이동 만들기' }).click();
  const dialog = page.getByRole('dialog', { name: '이동 만들기' });
  const sku = dialog.getByLabel('품목 1');
  const option = sku.getByRole('option').nth(1);
  await expect(option).toBeAttached();
  const before = Number(/· (\d+)\D*$/.exec((await option.innerText()).trim())![1]);
  await sku.selectOption({ index: 1 });
  await dialog.getByLabel('받는 창고').selectOption({ label: '싱가포르 거점' });
  await dialog.getByLabel('수량', { exact: true }).fill(String(before + 1));
  await dialog.getByRole('button', { name: '보내기' }).click();
  await expect(dialog.getByText('보내는 창고에 있는 것보다 많습니다.')).toBeVisible();
  await dialog.getByLabel('수량', { exact: true }).fill('1');
  await dialog.getByRole('button', { name: '보내기' }).click();
  await expect(dialog).toBeHidden();
  const made = page
    .getByRole('row')
    .filter({ hasText: '싱가포르 거점' })
    .filter({ hasText: '1종' });
  await expect(made.filter({ hasText: '옮기는 중' }).filter({ hasText: '평택 1센터' })).toHaveCount(
    2,
  );

  await page.getByRole('button', { name: '이동 만들기' }).click();
  await expect(dialog.getByLabel('품목 1').getByRole('option').nth(1)).toContainText(
    `· ${before - 1}`,
  );
});

test('창고 이동 화면과 창에 접근성 위반과 가로 넘침이 없습니다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginBackoffice(page, '김하늘', '/transfers');
  await expect(page.getByRole('region', { name: '창고 이동 목록' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page
    .getByRole('row', { name: /싱가포르 거점 평택 1센터 옮기는 중/ })
    .getByRole('button', { name: /내용 보기/ })
    .click();
  await expect(page.getByLabel('넣을 로케이션')).toBeVisible();
  await expectAccessibleLayout(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '이동 만들기' }).click();
  await expect(page.getByLabel('품목 1')).toBeVisible();
  await expectAccessibleLayout(page);
});
