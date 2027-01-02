import { expect, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice } from './helpers';

/** 배송: 지도와 목록으로 보기, 등록 → 상태 바꾸기 → 삭제, 다른 탭에 바로 보이기 */
test('배송을 등록하고 상태를 바꾼 뒤 지우면, 열어 둔 다른 탭에도 바로 보입니다', async ({
  page,
  context,
}, info) => {
  const recipient = `파리 서점 ${info.project.name}`;
  await loginBackoffice(page, '김하늘', '/deliveries');
  await expect(page.getByRole('heading', { level: 1, name: '배송' })).toBeVisible();
  await expect(page.getByRole('img', { name: /해외 \d+개 도시로 가는 배송/ })).toBeVisible();

  const other = await context.newPage();
  await loginBackoffice(other, '박도윤', '/deliveries?view=list');
  await expect(other.getByRole('heading', { level: 1, name: '배송 목록' })).toBeVisible();

  await page.getByRole('button', { name: '배송 등록' }).click();
  const dialog = page.getByRole('dialog', { name: '배송 등록' });
  await dialog.getByLabel('받는 곳').fill(recipient);
  await dialog.getByLabel('도착 도시').selectOption({ label: '파리' });
  await dialog.getByLabel('경유지 1').selectOption({ label: '두바이' });
  await dialog.getByLabel('운송사').fill('온누리항공');
  await dialog.getByLabel('보내는 물건').fill('종이컵 1000개');
  await dialog.getByLabel('상자 수').fill('3');
  await dialog.getByRole('button', { name: '배송 등록' }).click();
  await expect(page.getByRole('heading', { level: 1, name: recipient })).toBeVisible();
  await expect(other.getByRole('link', { name: new RegExp(recipient) })).toBeVisible();

  await page.getByRole('button', { name: '수정' }).click();
  const edit = page.getByRole('dialog', { name: '배송 수정' });
  await edit.getByLabel('단계').selectOption({ label: '경유지 도착' });
  await edit.getByLabel('문제').selectOption({ label: '지연' });
  await edit.getByLabel('지나온 길에 남길 메모').fill('환적을 기다립니다.');
  await edit.getByRole('button', { name: '저장' }).click();
  await expect(page.getByText('경유지 도착 · 지연')).toBeVisible();
  await expect(page.getByText(/두바이\. 환적을 기다립니다\./)).toBeVisible();
  await expect(other.getByRole('row', { name: new RegExp(`${recipient}.*지연`) })).toBeVisible();

  await page.getByRole('button', { name: '삭제' }).click();
  await page
    .getByRole('dialog', { name: '배송 삭제' })
    .getByRole('button', { name: '지우기' })
    .click();
  await expect(page).toHaveURL(/\/deliveries$/);
  await expect(other.getByRole('link', { name: new RegExp(recipient) })).toHaveCount(0);
});

test('배송 지도·목록·상세에 접근성 위반과 가로 넘침이 없습니다', async ({ page }) => {
  // 누른 단추의 색이 바뀌는 도중을 대비 위반으로 세지 않게 합니다.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginBackoffice(page, '김하늘', '/deliveries');
  await expect(page.getByRole('heading', { name: '확인할 배송' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page.getByRole('link', { name: '목록으로 보기' }).click();
  await page.getByRole('button', { name: /^지연 \d/ }).click();
  await expect(page.getByRole('row', { name: /늦음/ }).first()).toBeVisible();
  await expectAccessibleLayout(page);
  await page.getByRole('link', { name: /네덜란드 유통 허브/ }).click();
  await expect(page.getByRole('heading', { name: '남은 길' })).toBeVisible();
  await expectAccessibleLayout(page);
});
