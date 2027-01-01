import { DOCUMENT, inject } from '@angular/core';
import { type CanActivateFn, Router } from '@angular/router';
import { AuthSession } from '@/shared/api';

/** 소개 화면(public/intro)을 본 적이 있는지 적어 두는 이름. 소개 화면의 start.js도 같은 이름을 씁니다. */
const INTRO_SEEN = 'sog-intro-seen';

/** 처음 온 사람이 첫 주소(/)를 열었을 때만 소개 화면을 보여 줍니다. 깊은 주소로 온 사람은 하던 일을 막지 않습니다. */
function showIntro(url: string, document: Document): boolean {
  if (url !== '/') return false;
  try {
    if (localStorage.getItem(INTRO_SEEN)) return false;
    // 소개 화면이 열리지 않아도 되풀이해 보내지 않도록 먼저 적어 둡니다.
    localStorage.setItem(INTRO_SEEN, '1');
  } catch {
    // 저장소를 막아 두면 본 것을 기억할 수 없어, 들어올 때마다 막지 않도록 보여 주지 않습니다.
    return false;
  }
  document.location.assign('/intro/index.html');
  return true;
}

/** 관리자로 로그인하지 않았으면 로그인 화면으로 보냅니다. 돌아올 주소를 남깁니다. */
export const managerGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthSession);
  if (auth.user()?.role === 'manager') return true;
  if (auth.user()) auth.logout('백오피스는 관리자 계정으로 로그인합니다.');
  if (showIntro(state.url, inject(DOCUMENT))) return false;
  return inject(Router).createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
};
