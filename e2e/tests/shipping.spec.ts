import { expect, type Page, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice, loginCount } from './helpers';

/** 포장·송장·상차: 현장에서 상자를 닫고 실으면 백오피스의 배송과 운송편이 따라 바뀝니다. */
async function openShipping(page: Page): Promise<void> {
  await loginCount(page, '이서준');
  await page.getByRole('link', { name: '포장·상차', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: '포장·상차' })).toBeVisible();
}

/** 남은 줄의 숫자를 눌러 상자를 채우고 닫습니다. 연달아 누르면 무시하므로 바뀐 것을 확인하며 누릅니다. */
async function fillAndClose(page: Page, no: number): Promise<void> {
  const finish = page.getByRole('button', { name: `상자 ${no} 닫기` });
  await expect(async () => {
    const rest = page.getByRole('button', { name: /나머지 모두 담기/ });
    if (await rest.count()) await rest.first().click();
    await expect(finish).toBeEnabled({ timeout: 700 });
  }).toPass({ intervals: [100] });
  await finish.click();
}

/** 운송편의 첫 배송 송장 번호 */
async function firstCode(page: Page): Promise<string> {
  await expect(page.getByLabel('상자 송장을 찍으세요')).toBeVisible();
  const text = await page.getByRole('main').getByRole('listitem').first().innerText();
  return /SH-\d{4}-\d{4}/.exec(text)![0];
}

const scan = async (page: Page, label: string, code: string) => {
  await page.getByLabel(label).fill(code);
  await page.keyboard.press('Enter');
};

test('오프라인에서 닫은 상자도 연결되면 보내지고, 포장을 마친 배송에 무게와 기록이 남습니다', async ({
  page,
  context,
}) => {
  await openShipping(page);
  await page.getByRole('link', { name: /싱가포르 작업복점/ }).click();
  await expect(page.getByText(/상자 1\s*$/)).toBeVisible();

  await scan(page, '물건 바코드를 찍으세요', 'SOG-10201');
  await expect(page.getByText('이 상자에 담을 물건이 아닙니다: SOG-10201')).toBeVisible();
  await scan(page, '물건 바코드를 찍으세요', 'SOG-10383');
  await expect(page.getByRole('button', { name: /절연 장갑 L 1 \/ 4 담음/ })).toBeVisible();
  // 담던 수량은 화면을 나갔다 와도 남는다
  await page.reload();
  await expect(page.getByRole('button', { name: /절연 장갑 L 1 \/ 4 담음/ })).toBeVisible();

  await page.getByRole('link', { name: '보낼함·설정', exact: true }).click();
  await page.getByRole('switch', { name: '오프라인 모의' }).check();
  await page.getByRole('link', { name: '포장·상차', exact: true }).click();
  await page.getByRole('link', { name: /싱가포르 작업복점/ }).click();
  await fillAndClose(page, 1);
  await expect(page.getByText(/붙일 송장: SH-\d{4}-\d{4}\/1/)).toBeVisible();
  await fillAndClose(page, 2);
  await expect(page.getByText(/상자 2개를 모두 닫았습니다/)).toBeVisible();
  await page.getByRole('link', { name: '보낼함·설정', exact: true }).click();
  await expect(page.getByText(/싱가포르 작업복점 상자 2 닫기/)).toBeVisible();
  await page.getByRole('switch', { name: '오프라인 모의' }).uncheck();
  await expect(page.getByText('보낼 기록이 없습니다.', { exact: false })).toBeVisible();

  const office = await context.newPage();
  await loginBackoffice(office, '신하늘', '/deliveries?view=list');
  await office.getByRole('link', { name: /싱가포르 작업복점/ }).click();
  await expect(office.getByText(/포장을 마쳤습니다\./)).toBeVisible();
  await expect(office.getByRole('heading', { name: /^포장 OB-/ })).toBeVisible();
  await office.getByRole('link', { name: '송장 인쇄' }).click();
  await expect(office.getByRole('img', { name: /^바코드 SH-\d{4}-\d{4}\/2$/ })).toBeVisible();
  await office.emulateMedia({ reducedMotion: 'reduce' });
  await expectAccessibleLayout(office);
});

test('운송편에 상자를 모두 실으면 출발하고, 다른 편의 상자는 옮길 문을 알려 줍니다', async ({
  page,
  context,
}) => {
  const office = await context.newPage();
  await loginBackoffice(office, '신하늘', '/deliveries/trips');
  const row = office.getByRole('row', { name: /광주행 5톤 트럭/ });
  await expect(row).toContainText('0 / 5');

  await openShipping(page);
  await page.getByRole('link', { name: /인천행 11톤 트럭/ }).click();
  const incheon = await firstCode(page);
  await page.getByRole('link', { name: '포장·상차', exact: true }).click();
  await page.getByRole('link', { name: /광주행 5톤 트럭/ }).click();
  await expect(page.getByRole('heading', { level: 1, name: '광주행 5톤 트럭' })).toBeVisible();
  await scan(page, '상자 송장을 찍으세요', `${incheon}/30`);
  await expect(page.getByText('이 상자는 인천행입니다. 3번 상차문으로 옮기세요.')).toBeVisible();

  const code = await firstCode(page);
  for (let no = 1; no <= 5; no++) {
    await scan(page, '상자 송장을 찍으세요', `${code}/${no}`);
    await expect(page.getByText(`광주 전기 재료 상자 ${no} 실음`)).toBeVisible();
  }
  await expect(row).toContainText('5 / 5');
  await scan(page, '상자 송장을 찍으세요', `${code}/5`);
  await expect(page.getByText('이미 실은 상자입니다.')).toBeVisible();
  await page.getByRole('button', { name: '출발', exact: true }).click();
  await expect(page.getByText(/광주행 5톤 트럭.* 출발했습니다\./)).toBeVisible();
  await expect(row).toContainText('출발함');
  await row.getByRole('link', { name: '광주 전기 재료' }).click();
  await expect(office.getByText(/광주행 5톤 트럭에 실려 출발/)).toBeVisible();
});

test('출고를 확정한 지시에서 배송을 등록하면 집은 물건이 포장으로 나뉩니다', async ({
  page,
}, info) => {
  await loginBackoffice(page, '신하늘', '/orders');
  await page
    .getByRole('row')
    .filter({ hasText: '출고 대기' })
    .first()
    .getByRole('link')
    .first()
    .click();
  await expect(page.getByRole('heading', { name: '피킹 동선' })).toBeVisible();
  await page.getByRole('button', { name: '출고 확정' }).click();
  await page
    .getByRole('dialog', { name: '출고 확정' })
    .getByRole('button', { name: '출고', exact: true })
    .click();
  await page.getByRole('button', { name: '배송 등록' }).click();
  const dialog = page.getByRole('dialog', { name: '배송 등록' });
  await expect(dialog.getByLabel('받는 곳')).not.toHaveValue('');
  await expect(dialog.getByLabel('상자 수')).toHaveCount(0);
  await dialog.getByLabel('도착 도시').selectOption({ label: '파리' });
  await dialog.getByLabel('운송사').fill(`온누리항공 ${info.project.name}`);
  await dialog.getByRole('button', { name: '배송 등록' }).click();
  await expect(page.getByRole('heading', { name: /^포장 OB-/ })).toBeVisible();
  await expect(page.getByText('상자 1', { exact: true })).toBeVisible();
});

test('운송편을 만들고 지우며, 포장·상차 화면에 접근성 위반과 가로 넘침이 없습니다', async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await loginBackoffice(page, '신하늘', '/deliveries');
  await page.getByRole('button', { name: '배송 등록' }).click();
  const create = page.getByRole('dialog', { name: '배송 등록' });
  await create.getByLabel('받는 곳').fill('강릉 서점');
  await create.getByLabel('도착 도시').selectOption({ label: '강릉' });
  await create.getByLabel('운송사').fill('새벽길택배');
  await create.getByLabel('보내는 물건').fill('종이컵 1000개');
  await create.getByRole('button', { name: '배송 등록' }).click();
  await expect(page.getByRole('heading', { level: 1, name: '강릉 서점' })).toBeVisible();

  await page.goto('/deliveries/trips');
  await page.getByRole('button', { name: '운송편 만들기' }).click();
  const dialog = page.getByRole('dialog', { name: '운송편 만들기' });
  await dialog.getByLabel('가는 곳').fill('강릉');
  await dialog.getByLabel('차량').fill('1톤 트럭');
  await dialog.getByLabel('상차문').fill('7');
  await dialog.getByRole('checkbox', { name: /강릉 서점/ }).check();
  await expectAccessibleLayout(page);
  await dialog.getByRole('button', { name: '운송편 만들기' }).click();
  const row = page.getByRole('row', { name: /강릉행 1톤 트럭/ });
  await expect(row).toContainText('7번');
  await expectAccessibleLayout(page);
  await row.getByRole('button', { name: /배정 지우기/ }).click();
  await page
    .getByRole('dialog', { name: '배정 지우기' })
    .getByRole('button', { name: '지우기' })
    .click();
  await expect(row).toHaveCount(0);

  const field = await context.newPage();
  await field.emulateMedia({ reducedMotion: 'reduce' });
  await openShipping(field);
  await expectAccessibleLayout(field);
  await field.getByRole('link', { name: /로스앤젤레스 공구점/ }).click();
  await expect(field.getByLabel('물건 바코드를 찍으세요')).toBeVisible();
  await expectAccessibleLayout(field);
  await field.getByRole('link', { name: '포장·상차', exact: true }).click();
  await field.getByRole('link', { name: /인천행/ }).click();
  await expect(field.getByRole('progressbar', { name: '상차 진행률' })).toBeVisible();
  await expectAccessibleLayout(field);
});
