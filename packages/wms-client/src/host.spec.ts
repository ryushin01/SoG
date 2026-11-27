import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WmsHost } from './host';
import { wmsInterceptor } from './interceptor';
import { LiveSync } from './live';

function hostWith(response: Response | Error): WmsHost {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response;
    }),
  );
  TestBed.configureTestingModule({ providers: [provideHttpClient()] });
  return TestBed.inject(WmsHost);
}

describe('WmsHost.ready', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it('실제 서버가 응답하면 remote로 정하고 기억한다', async () => {
    const host = hostWith(Response.json({ result: { data: { mode: 'remote' } } }));
    expect(await host.ready()).toBe('remote');
    expect(localStorage.getItem('sog:mode')).toBe('remote');
    expect(vi.mocked(fetch)).toHaveBeenCalledWith(
      '/api/trpc/health',
      expect.objectContaining({ method: 'GET', cache: 'no-store' }),
    );
  });

  it('처음 열 때 API가 없거나(404 화면) DB가 없으면(503) 데모 모드로 정한다', async () => {
    const host = hostWith(
      new Response('<!doctype html><title>404</title>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    );
    expect(await host.ready()).toBe('local');
    expect(localStorage.getItem('sog:mode')).toBe('local');
    TestBed.resetTestingModule();
    localStorage.clear();
    const noDb = hostWith(
      Response.json(
        { error: { code: -32603, message: '', data: { httpStatus: 503, reason: 'NETWORK' } } },
        { status: 503 },
      ),
    );
    expect(await noDb.ready()).toBe('local');
    expect(noDb.fallback()).toBe(false);
  });

  it('공개 데모에서 DB가 끊겼다고(503, DB_UNAVAILABLE) 알리면 데모 모드로 대신 보여 주며 표시한다', async () => {
    const host = hostWith(
      Response.json(
        {
          error: {
            code: -32603,
            message: 'DB에 연결할 수 없습니다.',
            data: { code: 'SERVICE_UNAVAILABLE', httpStatus: 503, reason: 'DB_UNAVAILABLE' },
          },
        },
        { status: 503 },
      ),
    );
    expect(await host.ready()).toBe('local');
    expect(host.fallback()).toBe(true);
  });

  it('DB를 붙이지 않은 배포(503, 본문 없음)는 대신 보여 주는 중으로 표시하지 않는다', async () => {
    const host = hostWith(new Response(null, { status: 503 }));
    expect(await host.ready()).toBe('local');
    expect(host.fallback()).toBe(false);
  });

  it('기억한 모드가 있으면 상태 확인을 기다리지 않고 바로 시작한다', async () => {
    localStorage.setItem('sog:mode', 'remote');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => undefined)),
    );
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const host = TestBed.inject(WmsHost);
    expect(await host.ready()).toBe('remote');
    expect(host.mode()).toBe('remote');
  });

  it('뒤에서 확인한 모드가 기억한 모드와 다르면 기억하고 다시 연다', async () => {
    localStorage.setItem('sog:mode', 'remote');
    const host = hostWith(new Response(null, { status: 503 }));
    const reload = vi
      .spyOn(host as unknown as { reload(): void }, 'reload')
      .mockImplementation(() => undefined);
    expect(await host.ready()).toBe('remote');
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(localStorage.getItem('sog:mode')).toBe('local');
  });

  it('새 모드를 기기에 저장하지 못하면 다시 열지 않는다(새로 고침 반복 방지)', async () => {
    localStorage.setItem('sog:mode', 'local');
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('가득 참', 'QuotaExceededError');
    });
    const host = hostWith(Response.json({ result: { data: { mode: 'remote' } } }));
    const reload = vi
      .spyOn(host as unknown as { reload(): void }, 'reload')
      .mockImplementation(() => undefined);
    expect(await host.ready()).toBe('local');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    setItem.mockRestore();
  });

  it('서버 일시 오류(500)면 마지막 모드를 쓰고 덮어쓰지 않는다', async () => {
    localStorage.setItem('sog:mode', 'remote');
    const host = hostWith(new Response(null, { status: 500 }));
    const reload = vi
      .spyOn(host as unknown as { reload(): void }, 'reload')
      .mockImplementation(() => undefined);
    expect(await host.ready()).toBe('remote');
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(localStorage.getItem('sog:mode')).toBe('remote');
    expect(reload).not.toHaveBeenCalled();
  });

  it('연결이 안 되면(오프라인) 마지막 모드를 쓰고, 처음이면 데모 모드다', async () => {
    localStorage.setItem('sog:mode', 'remote');
    const host = hostWith(new TypeError('Failed to fetch'));
    expect(await host.ready()).toBe('remote');
    TestBed.resetTestingModule();
    localStorage.clear();
    const fresh = hostWith(new TypeError('Failed to fetch'));
    expect(await fresh.ready()).toBe('local');
  });
});

const dbUnavailable = () =>
  Response.json(
    {
      error: {
        code: -32603,
        message: 'DB에 연결할 수 없습니다.',
        data: { code: 'SERVICE_UNAVAILABLE', httpStatus: 503, reason: 'DB_UNAVAILABLE' },
      },
    },
    { status: 503 },
  );

/** 응답을 차례로 돌려주는 fetch. 마지막 응답은 계속 씁니다. */
function hostWithSequence(responses: (() => Response | Error)[]): WmsHost {
  let call = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => {
      const next = responses[Math.min(call++, responses.length - 1)]!();
      if (next instanceof Error) throw next;
      return next;
    }),
  );
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([wmsInterceptor]))],
  });
  return TestBed.inject(WmsHost);
}

function spyReload(host: WmsHost) {
  return vi
    .spyOn(host as unknown as { reload(): void }, 'reload')
    .mockImplementation(() => undefined);
}

describe('WmsHost: 쓰던 중에 공개 데모의 DB가 끊겼을 때', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
    sessionStorage.clear();
    TestBed.resetTestingModule();
  });

  it('서버 오류 뒤 상태 확인이 DB 끊김을 알리면 데모 모드로 기억하고, 실제 서버 로그인을 지우고 다시 연다', async () => {
    const host = hostWithSequence([
      () => Response.json({ result: { data: { mode: 'remote' } } }),
      () =>
        Response.json(
          { code: 'INTERNAL', message: '서버에서 문제가 생겼습니다.' },
          { status: 500 },
        ),
      dbUnavailable,
    ]);
    const reload = spyReload(host);
    expect(await host.ready()).toBe('remote');
    sessionStorage.setItem(
      'sog:auth',
      JSON.stringify({ token: 'remote-token', expiresAt: 9_999_999_999, user: { id: 'u-kim' } }),
    );

    const http = TestBed.inject(HttpClient);
    await expect(firstValueFrom(http.get('/api/skus'))).rejects.toBeInstanceOf(HttpErrorResponse);

    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(localStorage.getItem('sog:mode')).toBe('local');
    expect(sessionStorage.getItem('sog:auth')).toBeNull();
  });

  it('실시간 반영이 실패한 뒤에도 상태 확인으로 DB 끊김을 알아챈다', async () => {
    const host = hostWithSequence([
      () => Response.json({ result: { data: { mode: 'remote' } } }),
      dbUnavailable,
    ]);
    const reload = spyReload(host);
    expect(await host.ready()).toBe('remote');
    TestBed.inject(LiveSync).onFailure?.();
    await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  });

  it('연결이 끊긴 것(오프라인)이거나 서버 일시 오류면 실제 서버 모드를 그대로 쓴다', async () => {
    const host = hostWithSequence([
      () => Response.json({ result: { data: { mode: 'remote' } } }),
      () => new TypeError('Failed to fetch'),
    ]);
    const reload = spyReload(host);
    expect(await host.ready()).toBe('remote');
    host.recheck();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(reload).not.toHaveBeenCalled();
    expect(localStorage.getItem('sog:mode')).toBe('remote');
  });

  it('실패가 잇따라도 상태 확인은 한 번만 묻는다(무료 한도)', async () => {
    const host = hostWithSequence([
      () => Response.json({ result: { data: { mode: 'remote' } } }),
      () => new Response(null, { status: 500 }),
    ]);
    expect(await host.ready()).toBe('remote');
    host.recheck();
    host.recheck();
    host.recheck();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(2);
  });
});
