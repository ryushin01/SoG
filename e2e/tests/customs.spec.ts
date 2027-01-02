import { expect, type Page, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice } from './helpers';

/** 통관과 수출 서류: 서류 만들기 → 수출 신고, 보류된 배송의 서류 다시 내기 */
const rowOf = (page: Page, recipient: string) =>
  page.getByRole('row', { name: new RegExp(recipient) });

/** 인쇄했을 때의 쪽 수 */
async function pdfPages(page: Page): Promise<number> {
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  return pdf.match(/\/Type\s*\/Page\b/g)?.length ?? 0;
}

test('품목 정보를 고치고 서류 세 장을 만들어 수출을 신고하면 다른 탭에도 바로 보입니다', async ({
  page,
  context,
}) => {
  const other = await context.newPage();
  await loginBackoffice(other, '박도윤', '/deliveries/customs');
  await expect(rowOf(other, '두바이 면세 창고')).toContainText('0 / 3');

  await loginBackoffice(page, '김하늘', '/deliveries');
  await page.getByRole('link', { name: '통관', exact: true }).click();
  await rowOf(page, '두바이 면세 창고')
    .getByRole('link', { name: /서류 만들기/ })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: '수출 서류' })).toBeVisible();
  await expect(page.getByRole('button', { name: '수출 신고' })).toBeDisabled();

  await page.getByRole('button', { name: '품목 정보 고치기' }).click();
  const dialog = page.getByRole('dialog', { name: '품목 정보 고치기' });
  await dialog.getByLabel('품목 분류(HS)').fill('19');
  await dialog.getByLabel('원산지').fill('베트남');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog.getByText('8544.42처럼 여섯 자리로 적어 주세요.')).toBeVisible();
  await dialog.getByLabel('품목 분류(HS)').fill('1904.20');
  await dialog.getByRole('button', { name: '저장' }).click();
  await expect(dialog).toBeHidden();

  for (const name of ['상업 송장', '포장 명세서', '원산지 증명']) {
    await page.getByRole('button', { name: `${name} 만들기` }).click();
    await expect(page.getByRole('heading', { name: `${name} 미리보기` })).toBeVisible();
    await expect(page.getByRole('button', { name: `${name} 만들기` })).toHaveCount(0);
  }
  await expect(page.getByRole('cell', { name: '베트남' })).toBeVisible();
  await page.getByRole('button', { name: '수출 신고' }).click();
  await expect(page.getByText(/신고 번호 EX-\d{2}-\d{6} ·/)).toBeVisible();
  await expect(rowOf(other, '두바이 면세 창고')).toContainText('신고 중');
});

test('보류된 배송의 원산지 증명을 다시 내면 통관이 이어집니다', async ({ page }) => {
  await loginBackoffice(page, '김하늘', '/deliveries/customs');
  await rowOf(page, '런던 편집 매장')
    .getByRole('link', { name: /원산지 증명 다시 내기/ })
    .click();
  await page.getByRole('button', { name: '원산지 증명 다시 내기' }).click();
  await expect(page.getByText('도착국 통관 중')).toBeVisible();
  await page.getByRole('link', { name: /^SH-/ }).click();
  await expect(page.getByText(/통관을 이어 갑니다/)).toBeVisible();
});

test('포장을 마치지 않은 배송은 서류를 만들 수 없다고 알려 줍니다', async ({ page }) => {
  await loginBackoffice(page, '김하늘', '/deliveries/customs');
  await rowOf(page, '로스앤젤레스 공구점')
    .getByRole('link', { name: '로스앤젤레스 공구점', exact: true })
    .click();
  await expect(page.getByText('포장을 마치면 서류를 만들 수 있습니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: '수출 신고' })).toBeDisabled();
});

test('통관 화면에 접근성 위반과 가로 넘침이 없고, 인쇄하면 서류 세 장만 나옵니다', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginBackoffice(page, '김하늘', '/deliveries/customs');
  await expect(page.getByRole('region', { name: '통관 목록' })).toBeVisible();
  await expectAccessibleLayout(page);
  await rowOf(page, '파리 생활용품').getByRole('link').first().click();
  await expect(page.getByRole('article', { name: 'COMMERCIAL INVOICE' })).toBeVisible();
  await expectAccessibleLayout(page);
  await page.getByRole('button', { name: /^포장 명세서/ }).click();
  await expect(page.getByRole('article', { name: 'PACKING LIST' })).toBeVisible();
  await expectAccessibleLayout(page);

  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByRole('heading', { level: 1, name: '수출 서류' })).toBeHidden();
  await expect(page.getByRole('heading', { name: '신고 기록' })).toBeHidden();
  expect(await pdfPages(page)).toBe(3);

  // 상자 송장도 상자마다 한 쪽이고 앞뒤에 빈 쪽이 없다
  await page.emulateMedia({ media: null });
  await page.goto('/deliveries?view=list');
  await page.getByRole('link', { name: /로스앤젤레스 공구점/ }).click();
  await page.getByRole('link', { name: '송장 인쇄' }).click();
  await expect(page.getByRole('img', { name: /^바코드 SH-.*\/2$/ })).toBeVisible();
  expect(await pdfPages(page)).toBe(2);
});
