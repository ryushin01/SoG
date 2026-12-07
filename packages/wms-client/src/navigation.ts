import { DOCUMENT } from '@angular/common';
import { inject, Injectable, InjectionToken, type Provider } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { NavigationEnd, Router, type RouterStateSnapshot, TitleStrategy } from '@angular/router';
import { filter } from 'rxjs';

/** 문서 제목 끝에 붙일 앱 이름(예: "SoG 백오피스") */
export const APP_TITLE = new InjectionToken<string>('APP_TITLE');

/** 문서 제목을 "화면 이름 · 앱 이름"으로 바꿉니다. 화면 이름은 라우트의 title입니다. */
@Injectable()
export class PageTitleStrategy extends TitleStrategy {
  private readonly title = inject(Title);
  private readonly app = inject(APP_TITLE);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    this.title.setTitle(page ? `${page} · ${this.app}` : this.app);
  }
}

/** 두 앱이 같은 방식으로 문서 제목을 짓게 등록합니다. */
export function providePageTitles(app: string): Provider[] {
  return [
    { provide: APP_TITLE, useValue: app },
    { provide: TitleStrategy, useClass: PageTitleStrategy },
  ];
}

/**
 * 화면이 바뀔 때마다 새 화면의 제목(`#page-title`)으로 초점을 옮겨, 스크린 리더가 바뀐 화면을 읽게 합니다.
 * 처음 연 화면은 건너뜁니다. 컴포넌트 생성자처럼 주입 문맥에서 부르며, 그 컴포넌트가 사라지면 구독도 끝납니다.
 * @param onNavigate 이동이 끝날 때마다 받을 주소(아래쪽 탭 표시 등)
 * @param scroll 초점을 옮기며 제목이 보이게 스크롤할지
 */
export function focusPageTitleOnNavigation(
  options: { onNavigate?: (url: string) => void; scroll?: boolean } = {},
): void {
  const document = inject(DOCUMENT);
  let first = true;
  inject(Router)
    .events.pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(),
    )
    .subscribe((event) => {
      options.onNavigate?.(event.urlAfterRedirects);
      if (first) {
        first = false;
        return;
      }
      setTimeout(() =>
        document.getElementById('page-title')?.focus({ preventScroll: !options.scroll }),
      );
    });
}
