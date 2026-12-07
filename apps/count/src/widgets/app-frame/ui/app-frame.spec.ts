import { Component } from '@angular/core';
import { Router, provideRouter } from '@angular/router';
import { provideServiceWorker } from '@angular/service-worker';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { provideWmsClient, seedTestSession } from '@/shared/api';
import { AppFrame } from './app-frame';

@Component({ template: '<h1 id="page-title" tabindex="-1">빈 화면</h1>' })
class Blank {}

async function setup() {
  await seedTestSession(
    { id: 'u-park', name: '박현장', role: 'operator', team: '현장 1팀' },
    'local',
  );
  const view = await render(AppFrame, {
    providers: [
      provideRouter([
        { path: '', component: Blank },
        { path: 'picks', component: Blank },
        { path: 'settings', component: Blank },
        { path: 'start', component: Blank },
      ]),
      provideServiceWorker('ngsw-worker.js', { enabled: false }),
      provideWmsClient(
        { dbName: `frame-${crypto.randomUUID()}`, latency: [0, 0] },
        '현장 앱',
        'local',
      ),
    ],
  });
  const router = view.fixture.debugElement.injector.get(Router);
  return { view, router };
}

describe('AppFrame', () => {
  afterEach(() => localStorage.clear());

  // 데모 서버(IndexedDB)를 띄우고 세 번 이동해, 다른 테스트와 함께 돌면 기본 5초를 넘길 수 있습니다.
  it('주소에 맞는 아래쪽 탭을 현재 화면으로 표시한다', { timeout: 20_000 }, async () => {
    const { view, router } = await setup();
    await router.navigateByUrl('/picks');
    view.detectChanges();
    expect(screen.getByRole('link', { name: '피킹' }).getAttribute('aria-current')).toBe('page');
    expect(screen.getByRole('link', { name: '실사 작업' }).getAttribute('aria-current')).toBeNull();

    await router.navigateByUrl('/settings');
    view.detectChanges();
    expect(screen.getByRole('link', { name: '보낼함·설정' }).getAttribute('aria-current')).toBe(
      'page',
    );

    await router.navigateByUrl('/');
    view.detectChanges();
    expect(screen.getByRole('link', { name: '실사 작업' }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('본문 바로가기를 누르면 본문으로 초점을 옮긴다', { timeout: 20_000 }, async () => {
    await setup();
    await userEvent.click(screen.getByRole('link', { name: '본문 바로가기' }));
    expect(document.activeElement).toBe(screen.getByRole('main'));
  });
});
