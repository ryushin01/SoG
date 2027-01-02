import { expect, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice } from './helpers';

/** 반품: 등록 → 입고 확인 → 검수(재입고는 재고에 더함) → 다른 탭에 바로 보이기, 삭제 */
test('반품을 등록하고 입고를 확인해 검수하면, 열어 둔 다른 탭에도 바로 보입니다', async ({
  page,
  context,
}, info) => {
  const sender = `광주 전기 재료 ${info.project.name}`;
  await loginBackoffice(page, '김하늘', '/returns');
  await expect(page.getByRole('heading', { level: 1, name: '반품' })).toBeVisible();
  const other = await context.newPage();
  await loginBackoffice(other, '박도윤', '/returns');
  await expect(other.getByRole('region', { name: '반품 목록' })).toBeVisible();

  await page.getByRole('button', { name: '반품 등록' }).click();
  const create = page.getByRole('dialog', { name: '반품 등록' });
  await create.getByLabel('보낸 곳').fill(sender);
  await create.getByLabel('까닭').selectOption({ label: '단순 변심' });
  await create.getByLabel('품목').selectOption({ index: 1 });
  await create.getByLabel('수량').fill('6');
  await create.getByLabel('지금 위치').fill('대전 물류소');
  await create.getByRole('button', { name: '반품 등록' }).click();
  const row = (target = page) => target.getByRole('row', { name: new RegExp(sender) });
  await expect(row()).toContainText('반송 중');
  await expect(row(other)).toContainText('대전 물류소');

  await row().getByRole('button', { name: sender }).click();
  const dialog = page.getByRole('dialog', { name: new RegExp(sender) });
  await dialog.getByRole('button', { name: '입고 확인' }).click();
  await expect(row(other)).toContainText('검수 대기');

  // 합이 맞지 않으면 저장하지 않는다
  await dialog.getByLabel('재입고', { exact: true }).fill('4');
  await expect(dialog.getByText(/2\S+ 남았습니다\./)).toBeVisible();
  await dialog.getByLabel('재입고할 로케이션').selectOption({ index: 1 });
  await dialog.getByRole('button', { name: '검수 마치기' }).click();
  await expect(dialog.getByRole('alert')).toContainText('더하면 6');
  await dialog.getByLabel('폐기').fill('2');
  await dialog.getByRole('button', { name: '검수 마치기' }).click();
  await expect(dialog).toBeHidden();
  await expect(row()).toContainText('재입고 4 · 폐기 2');
  await expect(row(other)).toContainText('반송 완료');
});

test('검수 전의 반품은 지울 수 있습니다', async ({ page }) => {
  await loginBackoffice(page, '김하늘', '/returns');
  const first = page.getByRole('row').filter({ hasText: '검수 대기' }).first();
  const code = (await first.getByRole('cell').first().innerText()).trim();
  await first.getByRole('button', { name: `${code} 검수하기` }).click();
  const dialog = page.getByRole('dialog', { name: new RegExp(code) });
  await dialog.getByRole('button', { name: '반품 삭제' }).click();
  await dialog.getByRole('button', { name: '지우기' }).click();
  await expect(page.getByRole('cell', { name: code })).toHaveCount(0);
});

test('반품 목록과 검수 창에 접근성 위반과 가로 넘침이 없습니다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginBackoffice(page, '김하늘', '/returns');
  await expect(page.getByRole('region', { name: '반품 목록' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page
    .getByRole('button', { name: /검수하기/ })
    .first()
    .click();
  await expect(page.getByRole('button', { name: '검수 마치기' })).toBeVisible();
  await expectAccessibleLayout(page);
});
