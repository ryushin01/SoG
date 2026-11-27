import {
  HttpErrorResponse,
  HttpHeaders,
  type HttpEvent,
  type HttpInterceptorFn,
  HttpResponse,
} from '@angular/common/http';
import { inject } from '@angular/core';
import type { ApiError } from '@sog/domain';
import { Observable, tap } from 'rxjs';
import { AuthSession } from './auth';
import { WmsHost } from './host';
import { NetworkState } from './network';

/**
 * /api 요청의 행선지를 정합니다.
 * - 실제 서버 모드: 사용자·탭 헤더를 붙여 그대로 서버로 보냅니다.
 * - 데모 모드: 브라우저 안의 데모 서버로 보냅니다. 응답은 실제 HTTP처럼 HttpResponse/HttpErrorResponse입니다.
 * 어느 쪽이든 화면 코드는 서버 위치를 모릅니다.
 */
export const wmsInterceptor: HttpInterceptorFn = (request, next) => {
  const path = request.url.replace(/^https?:\/\/[^/]+/, '');
  if (!path.startsWith('/api/')) return next(request);

  const host = inject(WmsHost);
  const network = inject(NetworkState);
  const auth = inject(AuthSession);
  const isLogin = path.startsWith('/api/auth/login');

  const call = new Observable<HttpEvent<unknown>>((subscriber) => {
    let cancelled = false;
    if (!network.online()) {
      const body: ApiError = { code: 'NETWORK', message: '네트워크에 연결되어 있지 않습니다.' };
      subscriber.error(
        new HttpErrorResponse({ status: 0, statusText: 'Offline', error: body, url: request.url }),
      );
      return;
    }
    const headers: Record<string, string> = {};
    const token = auth.token();
    if (token) headers['Authorization'] = `Bearer ${token}`;
    for (const key of request.headers.keys()) headers[key] = request.headers.get(key) ?? '';
    const query = request.params.toString();
    let inner: { unsubscribe(): void } | null = null;

    void host.ready().then((mode) => {
      if (cancelled) return;
      if (mode === 'remote') {
        inner = next(
          request.clone({
            setHeaders: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
              'x-sog-origin': host.origin(),
            },
          }),
        ).subscribe(subscriber);
        return;
      }
      runLocal();
    });

    const runLocal = () =>
      host
        .server()
        .then((server) =>
          server.handle({
            method: request.method,
            url: query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path,
            headers,
            body: request.body,
          }),
        )
        .then((response) => {
          if (cancelled) return;
          const responseHeaders = new HttpHeaders(response.headers);
          if (response.status >= 200 && response.status < 300) {
            subscriber.next(
              new HttpResponse({
                status: response.status,
                body: response.body,
                headers: responseHeaders,
                url: request.url,
              }),
            );
            subscriber.complete();
          } else {
            subscriber.error(
              new HttpErrorResponse({
                status: response.status,
                error: response.body,
                headers: responseHeaders,
                url: request.url,
              }),
            );
          }
        })
        .catch((error: unknown) => {
          if (cancelled) return;
          subscriber.error(
            new HttpErrorResponse({
              status: 500,
              // 브라우저 안 데모 서버(IndexedDB)가 실패한 경우라 같은 사용자에게 원인을 그대로 보여 줍니다.
              error: {
                code: 'INTERNAL',
                message: error instanceof Error ? error.message : String(error),
              },
              url: request.url,
            }),
          );
        });

    // 구독을 끊으면(예: 검색어가 바뀌어 이전 요청 취소) 결과를 버립니다.
    return () => {
      cancelled = true;
      inner?.unsubscribe();
    };
  });
  // 토큰이 만료되었거나 서명 키가 바뀌었으면(401) 세션을 비워 로그인 화면으로 보냅니다.
  return call.pipe(
    tap({
      error: (error: unknown) => {
        if (!(error instanceof HttpErrorResponse)) return;
        if (!isLogin && error.status === 401) {
          auth.logout('로그인이 만료되었습니다. 다시 로그인해 주세요.');
        }
        // 실제 서버가 오류로 답하거나 닿지 않으면, 공개 데모의 DB가 쓰던 중에 끊겼는지 다시 확인합니다.
        if ((error.status >= 500 || error.status === 0) && network.online()) host.recheck();
      },
    }),
  );
};
