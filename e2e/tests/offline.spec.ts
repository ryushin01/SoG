import { expect, type Page, test } from '@playwright/test';
import { expectAccessibleLayout, loginBackoffice, loginCount, resetDemo } from './helpers';

/**
 * 포트폴리오라 외부 서비스(DB·API·글꼴·Sentry 등)가 끊겨도 두 화면 축의 모든 화면이 내용과 함께 보여야 합니다.
 * - 외부 요청 차단: localhost 밖으로 나가는 요청을 모두 막고, 그런 요청이 아예 없는지 봅니다.
 * - 완전 오프라인: 브라우저 연결을 끊어도 현장 앱이 보낼함에 남기고, 설치한 뒤 다시 열면(서비스 워커) 뜨는지 봅니다.
 * - DB 끊김: 공개 데모 배포의 DB(Neon)가 끊기면 데모 데이터로 대신 보여 주고 안내하는지 봅니다.
 */
const LOCAL = ['localhost', '127.0.0.1'];

async function blockExternal(page: Page): Promise<string[]> {
  const external: string[] = [];
  await page.context().route(
    (url) => !LOCAL.includes(url.hostname),
    async (route) => {
      external.push(route.request().url());
      await route.abort('internetdisconnected');
    },
  );
  return external;
}

/** 화면 제목과 내용을 확인하고 axe·가로 넘침을 검사합니다. */
async function expectScreen(page: Page, heading: string | RegExp, content: () => Promise<void>) {
  await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  await content();
  await expectAccessibleLayout(page);
}

/** 백오피스 모든 화면(로그인 뒤). 출고 지시 상세는 목록의 첫 지시로 들어갑니다. */
async function visitBackofficeScreens(page: Page): Promise<void> {
  const screens: [string, string | RegExp, (page: Page) => Promise<void>][] = [
    ['/', '운영 현황', (p) => expect(p.getByRole('link', { name: /재고/ }).first()).toBeVisible()],
    [
      '/inventory',
      '재고',
      (p) => expect(p.getByRole('link', { name: '산업용 USB-C 케이블 1m' })).toBeVisible(),
    ],
    [
      '/inventory/sku-10201',
      '산업용 USB-C 케이블 1m',
      (p) => expect(p.getByRole('spinbutton', { name: '안전 재고' })).toBeVisible(),
    ],
    [
      '/labels?sku=sku-10201',
      '바코드 라벨',
      (p) => expect(p.getByRole('img', { name: '바코드 8800102010004' })).toBeVisible(),
    ],
    [
      '/counts',
      '재고 실사',
      (p) => expect(p.getByRole('link', { name: /A구역 2통로/ })).toBeVisible(),
    ],
    [
      '/counts/ct-003',
      'A구역 2통로 순환 실사',
      (p) => expect(p.locator('tbody tr').first()).toBeVisible(),
    ],
    [
      '/orders',
      '출고 지시',
      (p) => expect(p.locator('a[href^="/orders/so-"]').first()).toBeVisible(),
    ],
    [
      '/orders/so-001',
      /./,
      (p) => expect(p.getByRole('progressbar', { name: /피킹 진행률/ })).toBeVisible(),
    ],
    [
      '/deliveries',
      '배송',
      (p) => expect(p.getByRole('img', { name: /해외 \d+개 도시로 가는 배송/ })).toBeVisible(),
    ],
    [
      '/deliveries/customs',
      '통관',
      (p) => expect(p.getByRole('row', { name: /런던 편집 매장/ })).toBeVisible(),
    ],
    [
      '/deliveries/trips',
      '운송편',
      (p) => expect(p.getByRole('row', { name: /인천행 11톤 트럭/ })).toBeVisible(),
    ],
    [
      '/returns',
      '반품',
      (p) => expect(p.getByRole('button', { name: /검수하기/ }).first()).toBeVisible(),
    ],
    [
      '/transfers',
      '창고 이동',
      (p) => expect(p.getByRole('button', { name: /받기$/ }).first()).toBeVisible(),
    ],
    [
      '/map',
      '창고 도면',
      (p) => expect(p.getByRole('button', { name: /^A-02-02-1\b/ })).toBeVisible(),
    ],
    [
      '/activity',
      '활동 기록',
      (p) =>
        expect(
          p
            .getByRole('region', { name: /활동 기록/ })
            .locator('tbody tr')
            .first(),
        ).toBeVisible(),
    ],
    ['/no-such-page', '페이지를 찾을 수 없습니다', async () => undefined],
  ];
  for (const [path, heading, content] of screens) {
    await test.step(path, async () => {
      await page.goto(path);
      await expectScreen(page, heading, () => content(page));
    });
  }
}

/** 현장 앱 모든 화면(로그인 뒤): 작업 목록 → 작업 → 바코드로 품목 → 피킹 목록 → 피킹 동선 → 보낼함·설정 → 없는 주소 */
async function visitCountScreens(page: Page): Promise<void> {
  await test.step('작업 목록', () =>
    expectScreen(page, '오늘의 실사', () =>
      expect(page.getByRole('link', { name: /A구역 2통로/ })).toBeVisible(),
    ));
  await test.step('작업', async () => {
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expectScreen(page, 'A구역 2통로 순환 실사', () =>
      expect(page.locator('a.line').first()).toBeVisible(),
    );
  });
  await test.step('바코드 스캔으로 품목 실사', async () => {
    const line = page.locator('a.line').first();
    const name = (await line.locator('.line__name').textContent())!.trim();
    const code = (await line.locator('.caption').first().textContent())!.trim();
    await page.getByRole('textbox', { name: '바코드 스캔' }).fill(code);
    await page.getByRole('button', { name: '찾기' }).click();
    await expectScreen(page, name, () =>
      expect(page.getByRole('button', { name: '1 더하기' })).toBeVisible(),
    );
  });
  await test.step('피킹 목록과 동선', async () => {
    await page.getByRole('link', { name: '피킹' }).click();
    const card = page.locator('a.card[href*="/picks/"]').first();
    await expectScreen(page, '피킹', () => expect(card).toBeVisible());
    const customer = (await card.locator('.card__title').textContent())!.trim();
    await card.click();
    await expectScreen(page, customer, () => expect(page.locator('.stop').first()).toBeVisible());
  });
  await test.step('포장·상차 목록과 포장, 상차', async () => {
    const tab = page.getByRole('link', { name: '포장·상차', exact: true });
    await tab.click();
    const pack = page.getByRole('link', { name: /부산 조명 상회/ });
    await expectScreen(page, '포장·상차', () => expect(pack).toBeVisible());
    await pack.click();
    await expectScreen(page, '부산 조명 상회', () =>
      expect(page.getByLabel('물건 바코드를 찍으세요')).toBeVisible(),
    );
    await tab.click();
    await page.getByRole('link', { name: /인천행 11톤 트럭/ }).click();
    await expectScreen(page, '인천행 11톤 트럭', () =>
      expect(page.getByLabel('상자 송장을 찍으세요')).toBeVisible(),
    );
  });
  await test.step('보낼함·설정', async () => {
    await page.getByRole('link', { name: '보낼함·설정' }).click();
    await expectScreen(page, /보낼함/, () =>
      expect(page.getByRole('switch', { name: '오프라인 모의' })).toBeVisible(),
    );
  });
  await test.step('없는 주소', async () => {
    await page.goto('/count/no-such-page');
    await expectScreen(page, '페이지를 찾을 수 없습니다', async () => undefined);
  });
}

test.describe('외부 요청을 모두 막은 상태', () => {
  // 브라우저 안 데모 서버 모드(.env·DB 없이 로컬에서 도는 모드)입니다. 실제 서버 모드는 아래 DB 끊김에서 봅니다.
  test.beforeEach(() => {
    test.skip(test.info().project.name === 'remote', '데모 모드 전용');
  });

  test('백오피스: 로그인과 모든 화면이 데이터와 함께 열리고 접근성 검사를 통과한다', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const external = await blockExternal(page);
    await resetDemo(page);
    await page.goto('/login');
    await expectScreen(page, '백오피스 로그인', () =>
      expect(page.getByRole('radio', { name: /김하늘/ })).toBeVisible(),
    );
    await loginBackoffice(page);
    await visitBackofficeScreens(page);
    expect(external).toEqual([]);
  });

  test('백오피스: 새 출고 지시 대화상자, 검색 결과 없음, 안전 재고 알림이 뜬다', async ({
    page,
  }) => {
    const external = await blockExternal(page);
    await resetDemo(page);
    await loginBackoffice(page, '김하늘', '/orders');
    await page.getByRole('button', { name: '새 출고 지시' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('option', { name: /OPP 테이프 48mm/ })).toBeAttached();
    await expectAccessibleLayout(page);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    await page.goto('/inventory');
    await page.getByLabel('검색').fill('없는품목이름xyz');
    await expect(page.getByRole('link', { name: '산업용 USB-C 케이블 1m' })).toHaveCount(0);
    await expect(page.getByRole('status').filter({ hasText: /0/ }).first()).toBeVisible();
    await expectAccessibleLayout(page);

    await page.goto('/inventory/sku-10201');
    await page.getByRole('spinbutton', { name: '안전 재고' }).fill('5000');
    await page.getByRole('button', { name: '저장', exact: true }).click();
    await expect(
      page
        .getByRole('status')
        .getByText(/재고가 안전 재고 아래로/)
        .first(),
    ).toBeVisible();
    await expectAccessibleLayout(page);
    expect(external).toEqual([]);
  });

  test('실사 앱: 작업자 선택과 모든 화면이 데이터와 함께 열리고 접근성 검사를 통과한다', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const external = await blockExternal(page);
    await resetDemo(page);
    await page.goto('/count/start');
    await expectScreen(page, '누가 실사하나요?', () =>
      expect(page.getByRole('button', { name: /이서준/ })).toBeVisible(),
    );
    await loginCount(page);
    await visitCountScreens(page);
    expect(external).toEqual([]);
  });
});

test.describe('브라우저 연결을 끊은 상태(완전 오프라인)', () => {
  test.beforeEach(() => {
    test.skip(test.info().project.name === 'remote', '데모 모드 전용');
  });

  test('실사 앱: 오프라인에서 센 수량은 보낼함에 남았다가 다시 연결되면 보내진다', async ({
    page,
    context,
  }) => {
    await blockExternal(page);
    await resetDemo(page);
    await loginCount(page);
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expect(page.locator('a.line').first()).toBeVisible();

    await context.setOffline(true);
    await expect(page.getByRole('link', { name: /^오프라인/ })).toBeVisible();
    await page.locator('a.line', { hasText: '미실사' }).first().click();
    await page.getByRole('button', { name: /기기에 저장하고 다음/ }).click();
    const pending = page.getByRole('link', { name: /오프라인 · 대기 1/ });
    await expect(pending).toBeVisible();
    await pending.click();
    await expect(page.getByRole('heading', { level: 1, name: /보낼함/ })).toBeVisible();
    await expect(page.getByText('보낼 기록이 없습니다.')).toHaveCount(0);
    await expectAccessibleLayout(page);

    await context.setOffline(false);
    await expect(page.getByText('보낼 기록이 없습니다.')).toBeVisible();
    await expect(page.getByRole('link', { name: /동기화됨/ })).toBeVisible();
  });

  test('실사 앱: 설치한 뒤 연결 없이 다시 열어도(서비스 워커) 화면과 데이터가 뜬다', async ({
    page,
    context,
  }) => {
    test.setTimeout(90_000);
    await blockExternal(page);
    await resetDemo(page);
    await loginCount(page);
    // 연결된 곳에서 작업을 한 번 열어 기기에 사본을 받아 둡니다(처음 한 번은 연결이 필요).
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expect(page.locator('a.line').first()).toBeVisible();
    await page.goto('/count/');
    await expect(page.getByRole('link', { name: /A구역 2통로/ })).toBeVisible();
    // 서비스 워커가 앱 파일을 모두 받아 이 화면을 맡을 때까지 기다립니다.
    await page.waitForFunction(
      async () => {
        const registration = await navigator.serviceWorker.getRegistration('/count/');
        return registration?.active?.state === 'activated';
      },
      undefined,
      { timeout: 40_000 },
    );
    await page.reload();
    await expect(page.getByRole('link', { name: /A구역 2통로/ })).toBeVisible();
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    // 서비스 워커가 미리 받는 묶음(prefetch)을 다 받을 때까지 기다립니다.
    await page.waitForFunction(async () => {
      const response = await fetch('/count/ngsw/state');
      return (await response.text()).includes('Driver state: NORMAL');
    });

    await context.setOffline(true);
    for (const [path, heading] of [
      ['/count/', '오늘의 실사'],
      ['/count/picks', '피킹'],
      ['/count/settings', /보낼함/],
    ] as const) {
      await test.step(path, async () => {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
        await expectAccessibleLayout(page);
      });
    }
    await page.goto('/count/');
    await page.getByRole('link', { name: /A구역 2통로/ }).click();
    await expect(page.locator('a.line').first()).toBeVisible();
    await context.setOffline(false);
  });
});

/** 운영 Worker는 DB에 닿지 않으면 상태 확인(tRPC health)에 503과 DB_UNAVAILABLE로 답합니다. */
const DB_UNAVAILABLE = {
  status: 503,
  json: {
    error: {
      code: -32603,
      message: 'DB에 연결할 수 없습니다.',
      data: { code: 'SERVICE_UNAVAILABLE', httpStatus: 503, reason: 'DB_UNAVAILABLE' },
    },
  },
};

/** DB가 끊긴 공개 데모: 상태 확인은 DB_UNAVAILABLE, 나머지 API는 DB 오류(500)로 답합니다. */
async function cutDatabase(page: Page): Promise<void> {
  await page.context().route('**/api/**', (route) =>
    new URL(route.request().url()).pathname === '/api/trpc/health'
      ? route.fulfill(DB_UNAVAILABLE)
      : route.fulfill({
          status: 500,
          json: { code: 'INTERNAL', message: '서버에서 문제가 생겼습니다.' },
        }),
  );
}

const fallbackNotice = (page: Page) =>
  page.getByRole('status').filter({ hasText: '서버 DB에 연결되지 않아' });

test.describe('공개 데모에서 서버 DB가 끊겼을 때', () => {
  test('백오피스: 모든 화면을 데모 데이터로 대신 보여 주고 상태 안내를 띄운다', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await resetDemo(page);
    await cutDatabase(page);
    await loginBackoffice(page, '김하늘', '/inventory');
    await expect(fallbackNotice(page)).toBeVisible();
    await visitBackofficeScreens(page);
    await expect(fallbackNotice(page)).toBeVisible();
  });

  test('실사 앱: 모든 화면을 데모 데이터로 대신 보여 주고 상태 안내를 띄운다', async ({ page }) => {
    test.setTimeout(120_000);
    await resetDemo(page);
    await cutDatabase(page);
    await loginCount(page);
    await expect(fallbackNotice(page)).toBeVisible();
    await visitCountScreens(page);
    await expect(fallbackNotice(page)).toBeVisible();
  });

  test('쓰던 중에 DB가 끊기면 데모 데이터로 바꾸고 다시 로그인하게 안내한다', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'remote', '실제 서버 모드 전용');
    await resetDemo(page);
    await loginBackoffice(page, '김하늘', '/inventory');
    await expect(page.getByRole('link', { name: '산업용 USB-C 케이블 1m' })).toBeVisible();
    await expect(fallbackNotice(page)).toHaveCount(0);

    await cutDatabase(page);
    await page.getByRole('link', { name: '산업용 USB-C 케이블 1m' }).click();
    // 실패한 요청 뒤 상태 확인이 DB 끊김을 알리면 데모 데이터로 다시 엽니다(실제 서버의 로그인은 데모 서버에서 통하지 않음).
    await expect(page.getByRole('heading', { level: 1, name: '백오피스 로그인' })).toBeVisible({
      timeout: 15_000,
    });
    await expect(fallbackNotice(page)).toBeVisible();
    await loginBackoffice(page, '김하늘', '/inventory/sku-10201');
    await expect(
      page.getByRole('heading', { level: 1, name: '산업용 USB-C 케이블 1m' }),
    ).toBeVisible();
    await expect(fallbackNotice(page)).toBeVisible();
    await expectAccessibleLayout(page);
  });
});
