import { afterEach, describe, expect, it, vi } from 'vitest';
import { createLock } from './lock';

/** 쓰기 직렬화(낙관적 잠금과 함께 재고가 어긋나지 않게 하는 잠금) */
describe('createLock', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('Web Locks가 있으면 같은 이름의 배타 잠금으로 일을 돌린다', async () => {
    const request = vi.fn(
      async (_name: string, _options: { mode: string }, work: () => Promise<unknown>) => work(),
    );
    vi.stubGlobal('navigator', { locks: { request } });
    const lock = createLock('wms-test');
    expect(await lock(async () => 7)).toBe(7);
    expect(request).toHaveBeenCalledWith('wms-test', { mode: 'exclusive' }, expect.any(Function));
  });

  it('Web Locks가 없으면 탭 안의 큐로 차례대로 돌리고, 앞의 실패가 뒤를 막지 않는다', async () => {
    vi.stubGlobal('navigator', undefined);
    const lock = createLock('queue-test');
    const order: string[] = [];
    let release!: () => void;
    const first = lock(
      () =>
        new Promise<void>((resolve) => {
          order.push('1 시작');
          release = () => {
            order.push('1 끝');
            resolve();
          };
        }),
    );
    const failing = lock(async () => {
      order.push('2');
      throw new Error('실패');
    });
    const third = lock(async () => {
      order.push('3');
      return 'ok';
    });
    await Promise.resolve();
    expect(order).toEqual(['1 시작']);
    release();
    await first;
    await expect(failing).rejects.toThrow('실패');
    expect(await third).toBe('ok');
    expect(order).toEqual(['1 시작', '1 끝', '2', '3']);
  });
});
