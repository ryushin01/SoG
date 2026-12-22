import { fireEvent, render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { offlineNote, PullToRefresh } from './pull-to-refresh';

async function setup(refresh: () => Promise<string | undefined>) {
  await render(PullToRefresh, { inputs: { refresh } });
}

/** 화면 맨 위에서 손가락 하나로 아래(또는 옆)로 끌었다 놓습니다. */
function drag(dy: number, dx = 0): void {
  fireEvent.touchStart(document, { touches: [{ clientX: 100, clientY: 100 }] });
  fireEvent.touchMove(document, { touches: [{ clientX: 100 + dx, clientY: 100 + dy }] });
  fireEvent.touchEnd(document, { touches: [] });
}

describe('PullToRefresh', () => {
  afterEach(() => {
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });

  it('맨 위에서 임계 거리 넘게 당겼다 놓으면 새로 고치고 끝났음을 알린다', async () => {
    const refresh = vi.fn(() => Promise.resolve(undefined));
    await setup(refresh);
    drag(200);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('새로 고쳤습니다.')).toBe(screen.getByRole('status'));
  });

  it('조금만 당기거나, 화면이 내려가 있거나, 옆으로 넘기면 새로 고치지 않는다', async () => {
    const refresh = vi.fn(() => Promise.resolve(undefined));
    await setup(refresh);
    drag(60);
    drag(30, 200);
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
    drag(200);
    expect(refresh).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('"다시 불러오기" 버튼이 당김과 같은 일을 하고, 진행 중에는 한 번만 부른다', async () => {
    let finish: (note: string | undefined) => void = () => undefined;
    const refresh = vi.fn(() => new Promise<string | undefined>((resolve) => (finish = resolve)));
    await setup(refresh);
    const button = screen.getByRole('button', { name: '다시 불러오기' });
    await userEvent.click(button);
    expect(await screen.findByText('새로 고치는 중입니다…')).toBe(screen.getByRole('status'));
    expect(button.getAttribute('aria-disabled')).toBe('true');
    await userEvent.click(button);
    drag(200);
    expect(refresh).toHaveBeenCalledTimes(1);
    finish(undefined);
    expect(await screen.findByText('새로 고쳤습니다.')).toBeTruthy();
    expect(button.getAttribute('aria-disabled')).toBe('false');
  });

  it('오프라인이라 기기 사본으로 대신하면 그 안내를 알린다', async () => {
    await setup(() => Promise.resolve(offlineNote({ fromCache: true })));
    await userEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    expect(await screen.findByText('오프라인이라 기기에 받아 둔 내용을 보여 줍니다.')).toBeTruthy();
    expect(offlineNote({ fromCache: false })).toBeUndefined();
  });

  it('새로 고치지 못하면 알리고 다시 시도할 수 있다', async () => {
    const refresh = vi
      .fn<() => Promise<string | undefined>>()
      .mockRejectedValueOnce(new Error('실패'))
      .mockResolvedValueOnce(undefined);
    await setup(refresh);
    const button = screen.getByRole('button', { name: '다시 불러오기' });
    await userEvent.click(button);
    expect(await screen.findByText(/새로 고치지 못했습니다/)).toBeTruthy();
    await userEvent.click(button);
    expect(await screen.findByText('새로 고쳤습니다.')).toBeTruthy();
  });
});
