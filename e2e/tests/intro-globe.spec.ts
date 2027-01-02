import { expect, type Page, test } from '@playwright/test';
import { loginBackoffice } from './helpers';

// 지구는 WebGL로 그립니다. 그래픽 장치가 없는 CI에서도 그려지도록 소프트웨어 그래픽을 켭니다.
test.use({
  trace: 'off',
  launchOptions: { args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] },
});

/** 소프트웨어 그래픽이면 정지 그림이나 2D를 보여 줍니다. 시험에서는 그려지게 둡니다. */
const drawAnyway = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(window, 'SOG_GPU', { get: () => true, set: () => {} });
  });

test('지구는 마우스가 지나가기만 하면 그대로이고, 잡고 끌면 손을 따라 돕니다', async ({
  page,
}, info) => {
  test.skip(info.project.name.includes('mobile'), '마우스로 잡는 동작은 PC에서 봅니다');
  // 저절로 도는 움직임을 꺼서, 손으로 돌린 만큼만 잽니다.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawAnyway(page);
  await page.goto('/intro/index.html');
  await expect(page.locator('body')).toHaveClass(/ready/, { timeout: 15_000 });
  const hero = page.locator('.hero');
  await expect(hero).not.toHaveClass(/nogl/);
  const seoul = page.locator('.hero .ntag', { hasText: '서울' });
  const left = () => seoul.evaluate((element) => element.getBoundingClientRect().x);
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const from = { x: size.width * 0.68, y: size.height * 0.68 };

  // 첫 장이 그려진 뒤에야 지구의 자리를 알 수 있어, 잡을 수 있을 때까지 조금씩 움직입니다.
  await expect(async () => {
    await page.mouse.move(from.x + 3, from.y);
    await page.mouse.move(from.x, from.y);
    await expect(hero).toHaveClass(/can-turn/, { timeout: 200 });
  }).toPass({ timeout: 20_000 });
  const start = await left();
  await page.mouse.move(from.x - 200, from.y, { steps: 5 });
  await page.waitForTimeout(500);
  expect(Math.abs((await left()) - start)).toBeLessThan(5);

  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 150, from.y, { steps: 5 });
  await expect.poll(left).toBeLessThan(start - 90);
  await page.mouse.up();
  await expect(hero).not.toHaveClass(/turning/);
});

test('소개 화면의 지구는 배송 자료의 도시와 건수를 보여 주고, 자료가 바뀌면 따라 바뀝니다', async ({
  page,
}) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawAnyway(page);
  let moving = 3;
  await page.route('**/api/public/deliveries', (route) =>
    route.fulfill({
      json: {
        cities: [
          {
            city: 'tokyo',
            name: '도쿄',
            lat: 35.68,
            lon: 139.69,
            domestic: false,
            groups: { moving },
          },
          {
            city: 'busan',
            name: '부산',
            lat: 35.18,
            lon: 129.08,
            domestic: true,
            groups: { done: 2 },
          },
        ],
      },
    }),
  );
  await page.goto('/intro/index.html');
  const seoul = page.locator('.hero .ntag', { hasText: '서울' });
  await expect(seoul).toContainText('해외 3건 · 국내 2건', { timeout: 20_000 });
  await expect(page.locator('.hero .ntag')).toHaveCount(2);
  await expect(page.locator('[data-globe-note]').first()).toContainText('지금 배송 화면의 자료');
  moving = 4;
  // 20초를 한 번에 건너뜁니다. 그 사이의 그리기까지 모두 돌리면 소프트웨어 그래픽에서 1분 가까이 걸립니다.
  await page.clock.fastForward(21_000);
  await expect(seoul).toContainText('해외 4건', { timeout: 20_000 });
});

test('배송을 지구본으로 보고 2D로 되돌립니다', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await drawAnyway(page);
  await loginBackoffice(page, '김하늘', '/deliveries');
  await page.getByRole('link', { name: '3D 지구본' }).click();
  await expect(
    page.getByRole('img', { name: /해외 \d+개 도시로 가는 배송 \d+건의 지구본/ }),
  ).toBeVisible();
  await expect(page.locator('sog-delivery-globe .ntag', { hasText: '서울' })).toBeAttached();
  await page.getByRole('link', { name: '2D 지도' }).click();
  await expect(
    page.getByRole('img', { name: /해외 \d+개 도시로 가는 배송 \d+건의 지도/ }),
  ).toBeVisible();
});
