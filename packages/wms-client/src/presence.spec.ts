import { Component, inject, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { AuthSession, seedTestSession } from './auth';
import { WmsHost } from './host';
import { Presence } from './presence';

@Component({ selector: 'test-viewer', template: '' })
class Viewer {
  readonly resource = signal<string | null>('skus/sku-1');
  readonly editing = signal(false);
  constructor() {
    inject(Presence).track(
      () => this.resource(),
      () => ({ editing: this.editing() }),
    );
  }
}

const wait = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Presence', () => {
  const channels: BroadcastChannel[] = [];
  afterEach(() => {
    sessionStorage.clear();
    channels.splice(0).forEach((c) => c.close());
    TestBed.resetTestingModule();
  });

  /** 다른 탭을 흉내 내는 채널 */
  function otherTab() {
    const channel = new BroadcastChannel('sog-presence');
    const received: unknown[] = [];
    channel.onmessage = (event) => received.push(event.data);
    channels.push(channel);
    return { channel, received };
  }

  it('보는 자원과 수정 중 여부를 다른 탭에 알린다', async () => {
    const other = otherTab();
    await seedTestSession({ id: 'u-park', name: '박도윤', role: 'manager', team: '센터장' });
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    expect(TestBed.inject(AuthSession).user()?.id).toBe('u-park');
    const fixture = TestBed.createComponent(Viewer);
    TestBed.tick();
    await wait();
    expect(other.received).toContainEqual(
      expect.objectContaining({
        type: 'here',
        peer: expect.objectContaining({ resource: 'skus/sku-1', userId: 'u-park', editing: false }),
      }),
    );

    fixture.componentInstance.editing.set(true);
    TestBed.tick();
    await wait();
    expect(other.received.at(-1)).toEqual(
      expect.objectContaining({ peer: expect.objectContaining({ editing: true }) }),
    );

    fixture.destroy();
    await wait();
    expect(other.received.at(-1)).toEqual(expect.objectContaining({ type: 'leave' }));
  });

  it('로그인한 사용자가 바뀌면 이전 표시를 지우고 다른 탭 ID로 알린다', async () => {
    const other = otherTab();
    await seedTestSession({ id: 'u-park', name: '박도윤', role: 'manager', team: '센터장' });
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    TestBed.createComponent(Viewer);
    TestBed.tick();
    await wait();
    const here = (message: unknown) =>
      (message as { type: string; peer?: { tabId: string; userId: string } }).peer;
    const before = here(other.received.findLast((m) => here(m)?.userId === 'u-park'))!;

    TestBed.inject(AuthSession).logout();
    TestBed.tick();
    await wait();
    expect(other.received).toContainEqual({ type: 'leave', tabId: before.tabId });

    await seedTestSession({ id: 'u-kim', name: '김하늘', role: 'manager', team: '재고관리팀' });
    // 같은 탭에서 다른 계정으로 로그인한 것처럼 세션을 바꿉니다.
    (TestBed.inject(AuthSession) as unknown as { state: { set(v: unknown): void } }).state.set(
      JSON.parse(sessionStorage.getItem('sog:auth')!),
    );
    TestBed.tick();
    await wait();
    const after = here(other.received.findLast((m) => here(m)?.userId === 'u-kim'))!;
    expect(after.tabId).not.toBe(before.tabId);
  });

  it('다른 탭이 같은 자원을 보면 목록에 나타나고, 떠나면 사라진다', async () => {
    const presence = TestBed.inject(Presence);
    const peers = TestBed.runInInjectionContext(() => presence.peers(() => 'counts/ct-3'));
    const other = otherTab();
    other.channel.postMessage({
      type: 'here',
      peer: {
        tabId: 't2',
        userId: 'u-lee',
        app: 'count',
        resource: 'counts/ct-3/lines/l1',
        editing: false,
        detail: '주방세제',
        at: 0,
      },
    });
    await wait();
    expect(peers().map((p) => p.userId)).toEqual(['u-lee']);
    expect(peers()[0]!.detail).toBe('주방세제');

    other.channel.postMessage({ type: 'leave', tabId: 't2' });
    await wait();
    expect(peers()).toEqual([]);
  });

  it('모양이 잘못된 메시지는 무시한다', async () => {
    const presence = TestBed.inject(Presence);
    const peers = TestBed.runInInjectionContext(() => presence.peers(() => 'skus/sku-1'));
    const other = otherTab();
    other.channel.postMessage({ type: 'here' });
    other.channel.postMessage({ type: 'here', peer: { tabId: 1, resource: null } });
    other.channel.postMessage('hello');
    other.channel.postMessage(null);
    other.channel.postMessage({ type: 'here', peer: null });
    other.channel.postMessage({ type: 'leave', tabId: 3 });
    other.channel.postMessage({
      type: 'here',
      peer: {
        tabId: 't3',
        userId: 'u-kim',
        app: '백오피스',
        resource: 'skus/sku-1',
        editing: 'yes',
      },
    });
    await wait();
    expect(peers().map((p) => [p.tabId, p.editing])).toEqual([['t3', false]]);
  });

  /** 서버 모드인지 늦게 알려 주는 호스트. 서버 모드의 접속 표시는 로그인 토큰이 있어야 보냅니다. */
  async function slowHost() {
    await seedTestSession({ id: 'u-kim', name: '김하늘', role: 'manager', team: '재고관리팀' });
    let resolve!: (mode: 'remote' | 'local') => void;
    const ready = new Promise<'remote' | 'local'>((r) => (resolve = r));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: WmsHost, useValue: { ready: () => ready, mode: signal(null) } },
      ],
    });
    return (mode: 'remote' | 'local') => resolve(mode);
  }

  it('서버 모드면 실시간 반영 한 요청으로 다른 기기의 접속 정보를 받아 온다', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({
        result: {
          data: {
            cursor: '7',
            items: [],
            peers: [
              {
                tabId: 'far',
                userId: 'u-lee',
                app: '현장 앱',
                resource: 'skus/sku-1',
                editing: false,
                detail: '',
              },
            ],
          },
        },
      }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    const answer = await slowHost();
    const presence = TestBed.inject(Presence);
    const peers = TestBed.runInInjectionContext(() => presence.peers(() => 'skus/sku-1'));
    answer('remote');
    await vi.waitFor(() => expect(peers().map((peer) => peer.tabId)).toEqual(['far']));
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/trpc/live',
      expect.objectContaining({
        method: 'POST',
        cache: 'no-store',
        headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }),
      }),
    );
    // 따로 부르던 접속 표시 받기(/api/presence)는 더 부르지 않고, 모든 호출이 묶음 없는 tRPC 요청 하나씩입니다.
    expect(fetchSpy.mock.calls.every(([url]) => url === '/api/trpc/live')).toBe(true);
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('서버 모드에서 떠나면 다음 차례를 기다리지 않고 keepalive로 바로 지운다', async () => {
    const fetchSpy = vi.fn(async (_url: string, _init?: RequestInit) =>
      Response.json({ result: { data: null } }),
    );
    vi.stubGlobal('fetch', fetchSpy);
    await seedTestSession({ id: 'u-kim', name: '김하늘', role: 'manager', team: '재고관리팀' });
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: WmsHost,
          useValue: { ready: () => new Promise(() => undefined), mode: signal('remote') },
        },
      ],
    });
    TestBed.inject(Presence).leave();
    await vi.waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        '/api/trpc/presence.leave',
        expect.objectContaining({
          method: 'POST',
          keepalive: true,
          headers: expect.objectContaining({ Authorization: expect.stringMatching(/^Bearer /) }),
        }),
      ),
    );
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(JSON.parse(String(init?.body))).toEqual({ tabId: expect.any(String) });
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
  });

  it('서버 모드인지 알기 전에 정리되면 폴링을 시작하지 않는다', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ items: [] })));
    vi.stubGlobal('fetch', fetchSpy);
    const answer = await slowHost();
    TestBed.inject(Presence);
    // 루트 주입기를 정리하면 Presence의 정리 함수가 불린다.
    TestBed.resetTestingModule();
    answer('remote');
    await wait();
    expect(fetchSpy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
