import { expect, type Page, test } from '@playwright/test';

import { DEMO_PASSWORD, loginBackoffice, loginCount, resetDemo } from './helpers';

/**
 * README 화면 촬영 (pnpm --dir e2e screenshots, 먼저 pnpm build && pnpm site).
 * 결과: 저장소 루트의 docs/images/*.jpg와 두 앱의 공유 미리보기(각 앱 public/og.jpg, 1200×630).
 * 브라우저 안 데모 서버의 가상 데이터만 나옵니다.
 * 평소 E2E에는 들어가지 않습니다(SCREENSHOTS=1일 때만 프로젝트가 생김).
 */
const OUT = '../docs/images';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 664 };

async function shoot(page: Page, name: string, wait = 800): Promise<void> {
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `${OUT}/${name}.jpg`, type: 'jpeg', quality: 82 });
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await resetDemo(page);
});

test('백오피스: 로그인·대시보드·재고·도면·활동 기록·실사 검토', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('radio', { name: /김하늘/ }).check();
  await page.getByLabel('비밀번호').fill(DEMO_PASSWORD);
  await shoot(page, 'backoffice-login');
  await page.getByRole('button', { name: '로그인', exact: true }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shoot(page, 'backoffice-dashboard', 1500);

  await page.goto('/inventory');
  await expect(page.getByRole('heading', { level: 1, name: '재고' })).toBeVisible();
  await shoot(page, 'backoffice-inventory');

  // 도면: 품목 찾기로 품목이 있는 칸을 표시하고, 그중 한 칸을 고른 모습
  await page.goto('/map?sku=sku-10201');
  await expect(page.getByRole('heading', { level: 1, name: '창고 도면' })).toBeVisible();
  // 찾은 결과가 뜬 뒤에 칸을 누릅니다(먼저 누르면 다시 그리는 사이에 선택이 빠질 수 있음).
  await expect(page.getByText(/산업용 USB-C 케이블 1m: \d+칸에/)).toBeVisible();
  await page
    .getByRole('button', { name: /찾는 품목 \d+개/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 2, name: /^[A-D]-\d/ })).toBeVisible();
  await shoot(page, 'backoffice-map');

  await page.goto('/deliveries');
  await expect(page.getByRole('heading', { name: '확인할 배송' })).toBeVisible();
  await shoot(page, 'backoffice-deliveries');
  await page.getByRole('link', { name: /네덜란드 유통 허브/ }).click();
  await expect(page.getByRole('heading', { name: '지나온 길' })).toBeVisible();
  await shoot(page, 'backoffice-delivery');

  await page.goto('/deliveries/customs');
  await expect(page.getByRole('row', { name: /런던 편집 매장/ })).toBeVisible();
  await shoot(page, 'backoffice-customs');
  await page.getByRole('link', { name: '방콕 호텔 설비', exact: true }).click();
  await expect(page.getByRole('article', { name: 'COMMERCIAL INVOICE' })).toBeVisible();
  await shoot(page, 'backoffice-export');
  await page.goto('/deliveries/trips');
  await expect(page.getByRole('row', { name: /인천행 11톤 트럭/ })).toBeVisible();
  await shoot(page, 'backoffice-trips');
  await page.goto('/deliveries?view=list');
  await page.getByRole('link', { name: /로스앤젤레스 공구점/ }).click();
  await page.getByRole('link', { name: '송장 인쇄' }).click();
  await expect(page.getByRole('img', { name: /^바코드 SH-/ }).first()).toBeVisible();
  await shoot(page, 'backoffice-box-labels');

  await page.goto('/transfers');
  await expect(page.getByRole('button', { name: /받기$/ }).first()).toBeVisible();
  await shoot(page, 'backoffice-transfers');

  await page.goto('/returns');
  await expect(page.getByRole('button', { name: /검수하기/ }).first()).toBeVisible();
  await shoot(page, 'backoffice-returns');

  // 활동 기록: 출고 지시만 거른 모습
  await page.goto('/activity?kind=order');
  await expect(page.getByRole('heading', { level: 1, name: '활동 기록' })).toBeVisible();
  await expect(page.getByLabel('종류')).toHaveValue('order');
  await shoot(page, 'backoffice-activity');

  await page.goto('/counts');
  await page
    .getByRole('link', { name: /냉장 1통로/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await shoot(page, 'backoffice-count-review');
});

test('백오피스: 함께 보는 사람, 동시 수정 충돌, 변경 이력', async ({ page, context }) => {
  await loginBackoffice(page, '김하늘', '/inventory/sku-10201');
  const other = await context.newPage();
  await other.setViewportSize(DESKTOP);
  await loginBackoffice(other, '박도윤', '/inventory/sku-10201');
  const notice = page.getByRole('status').filter({ hasText: '지금 함께 보는 사람' });
  await expect(notice).toContainText('박도윤');
  await other.getByLabel('안전 재고', { exact: true }).fill('40');
  await expect(notice).toContainText('수정 중');
  await shoot(page, 'backoffice-presence');

  await page.getByLabel('안전 재고', { exact: true }).fill('25');
  await other.getByRole('button', { name: '저장', exact: true }).click();
  await expect(other.getByRole('form', { name: '기본 정보' }).getByText('v2')).toBeVisible();
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: '동시 수정 충돌' })).toBeVisible();
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await shoot(page, 'backoffice-conflict');

  // 표를 감싼 스크롤 영역의 이름("변경 이력, 열 제목 버튼으로 정렬")도 부분 일치로 잡히므로 구역 제목과 정확히 같은 것만 찾습니다.
  const log = page.getByRole('region', { name: '변경 이력', exact: true });
  await expect(log.getByText('막힘 · 버전 충돌')).toBeVisible();
  await log.scrollIntoViewIfNeeded();
  await shoot(page, 'backoffice-history');
});

test('백오피스: 바코드 라벨, 안전 재고 알림', async ({ page }) => {
  await loginBackoffice(page, '김하늘', '/labels?category=chilled');
  await expect(page.locator('ol.sheet > li').first()).toBeVisible();
  await shoot(page, 'backoffice-labels');

  // 보유량보다 높은 안전 재고로 바꿔 경고 알림을 띄웁니다.
  await page.goto('/inventory/sku-10201');
  await page.getByRole('spinbutton', { name: '안전 재고' }).fill('800');
  await page.getByRole('button', { name: '저장', exact: true }).click();
  await expect(page.getByRole('link', { name: /^품목 보기/ })).toBeVisible();
  await page.mouse.move(0, 0);
  await shoot(page, 'backoffice-alert', 300);
});

test('출고 지시와 현장 피킹', async ({ page, context }) => {
  const field = await context.newPage();
  await field.setViewportSize(PHONE);
  await loginCount(field);
  await field.getByRole('link', { name: '피킹' }).click();
  await field.getByRole('link', { name: /한빛리테일/ }).click();
  await expect(field.locator('.stop').first()).toBeVisible();
  await shoot(field, 'count-pick');

  await loginBackoffice(page, '김하늘', '/orders');
  await page
    .getByRole('link', { name: /한빛리테일/ })
    .first()
    .click();
  await expect(page.getByRole('heading', { level: 1, name: '한빛리테일' })).toBeVisible();
  await shoot(page, 'backoffice-order', 2000);
});

test.describe('현장 앱', () => {
  test.use({ viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  test('로그인·작업 목록·작업·품목·보낼함', async ({ page }) => {
    await page.setViewportSize(PHONE);
    await page.goto('/count/start');
    await page.getByRole('button', { name: /이서준/ }).click();
    await page.getByLabel('비밀번호').fill(DEMO_PASSWORD);
    await shoot(page, 'count-login');
    await page.getByRole('button', { name: '로그인', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: '오늘의 실사' })).toBeVisible();
    await shoot(page, 'count-tasks');

    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expect(page.locator('a.line').first()).toBeVisible();
    await shoot(page, 'count-task');
    await page.locator('a.line').first().click();
    await expect(page).toHaveURL(/\/lines\//);
    await shoot(page, 'count-item');

    // 포장: 두 번째 상자에 몇 개 담은 모습. 상차: 다른 편의 상자를 찍은 모습
    const shipping = page.getByRole('link', { name: '포장·상차', exact: true });
    await shipping.click();
    await page.getByRole('link', { name: /로스앤젤레스 공구점/ }).click();
    const goods = page.getByLabel('물건 바코드를 찍으세요');
    for (const code of ['SOG-10222', 'SOG-10222', 'SOG-10229']) {
      await goods.fill(code);
      await goods.press('Enter');
    }
    await expect(page.getByText(/LED 표시등 24V 적색 1 \/ 4/)).toBeVisible();
    await shoot(page, 'count-pack');
    await shipping.click();
    await page.getByRole('link', { name: /광주행/ }).click();
    await expect(page.getByLabel('상자 송장을 찍으세요')).toBeVisible();
    const lines = page.getByRole('main').getByRole('listitem');
    const other = /SH-\d{4}-\d{4}/.exec(await lines.first().innerText())![0];
    await shipping.click();
    await page.getByRole('link', { name: /인천행/ }).click();
    const label = page.getByLabel('상자 송장을 찍으세요');
    await label.fill(`${other}/3`);
    await label.press('Enter');
    await expect(page.getByText(/5번 상차문으로 옮기세요/)).toBeVisible();
    await shoot(page, 'count-trip');

    // 오프라인으로 센 수량 한 건이 보낼함에 남은 상태
    await page.getByRole('link', { name: '보낼함·설정' }).click();
    await page.getByRole('switch', { name: '오프라인 모의' }).check();
    await page.getByRole('link', { name: '실사 작업' }).click();
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await page.locator('a.line', { hasText: '미실사' }).first().click();
    await page.getByRole('button', { name: /기기에 저장하고 다음/ }).click();
    await page.getByRole('link', { name: /오프라인 · 대기 1/ }).click();
    await shoot(page, 'count-outbox');
  });
});

test('공유 미리보기(OG) 이미지 1200×630', async ({ browser }) => {
  const { baseURL } = test.info().project.use;
  // 백오피스: README와 같은 1440 배치의 운영 현황을 1200×630으로 줄여 담습니다(머리글 아래부터).
  const wide = await browser.newContext({
    baseURL,
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1200 / 1440,
  });
  const page = await wide.newPage();
  await loginBackoffice(page, '김하늘', '/');
  await expect(page.getByRole('heading', { level: 1, name: '운영 현황' })).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  const top = (await page.locator('main').boundingBox())!.y;
  await page.screenshot({
    path: '../apps/backoffice/public/og.jpg',
    type: 'jpeg',
    quality: 82,
    clip: { x: 0, y: top + 16, width: 1440, height: 756 },
  });
  await wide.close();

  // 현장 앱: 휴대폰 너비(370)의 품목 실사 화면을 1200×630 가운데에 둡니다.
  const phone = await browser.newContext({ baseURL, viewport: { width: 370, height: 630 } });
  const field = await phone.newPage();
  await loginCount(field);
  await field.getByRole('link', { name: /A구역 2통로/ }).click();
  await field.locator('a.line').first().click();
  await expect(field).toHaveURL(/\/lines\//);
  await field.evaluate(() => document.fonts.ready);
  await field.waitForTimeout(800);
  const shot = (await field.screenshot({ type: 'png' })).toString('base64');
  const background = await field.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await field.setViewportSize({ width: 1200, height: 630 });
  await field.setContent(
    `<body style="margin:0;height:630px;display:grid;place-items:center;background:${background}">` +
      `<img alt="" width="370" height="630" src="data:image/png;base64,${shot}"></body>`,
  );
  await field.screenshot({ path: '../apps/count/public/og.jpg', type: 'jpeg', quality: 82 });
  await phone.close();
});
