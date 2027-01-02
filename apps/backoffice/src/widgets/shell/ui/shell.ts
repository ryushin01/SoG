import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { AuthSession, focusPageTitleOnNavigation, WmsHost } from '@/shared/api';
import { ToastOutlet } from '@/shared/ui';
import { RemoteChangeNotifier } from '@/features/notify-changes';
import { ResetDemoButton } from '@/features/reset-demo';
// 로그인 폼(Signal Forms)과 다른 슬라이스라, 로그인한 뒤 화면의 첫 묶음에 폼 코드가 들어가지 않습니다.
import { UserMenu } from '@/features/sign-out';

const NAV = [
  { index: '00', path: '/', label: '운영 현황', exact: true },
  { index: '01', path: '/inventory', label: '재고', exact: false },
  { index: '02', path: '/counts', label: '재고 실사', exact: false },
  { index: '03', path: '/orders', label: '출고 지시', exact: false },
  { index: '04', path: '/deliveries', label: '배송', exact: false },
  { index: '05', path: '/returns', label: '반품', exact: false },
  { index: '06', path: '/transfers', label: '창고 이동', exact: false },
  { index: '07', path: '/map', label: '창고 도면', exact: false },
  { index: '08', path: '/activity', label: '활동 기록', exact: false },
];

/** 화면 틀: 본문 바로가기, 번호 붙은 주 메뉴, 사용자 전환, 실시간 표시, 알림 */
@Component({
  selector: 'sog-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    RouterLinkActive,
    ToastOutlet,
    RemoteChangeNotifier,
    ResetDemoButton,
    UserMenu,
  ],
  templateUrl: './shell.html',
  styleUrl: './shell.css',
})
export class Shell {
  protected readonly nav = NAV;
  protected readonly menuOpen = signal(false);
  protected readonly host = inject(WmsHost);
  protected readonly auth = inject(AuthSession);
  private readonly document = inject(DOCUMENT);

  constructor() {
    void this.host.ready();
    // 화면이 바뀌면 메뉴를 닫고 새 화면의 제목으로 초점을 옮깁니다.
    focusPageTitleOnNavigation({ onNavigate: () => this.menuOpen.set(false) });
  }

  protected skipToMain(event: Event): void {
    event.preventDefault();
    const main = this.document.getElementById('main');
    main?.focus();
    main?.scrollIntoView();
  }
}
