import type { HistoryEntry } from '@sog/domain';
import { render, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { provideWmsClient } from '@/shared/api';
import { HistoryTable } from './history-table';

const base = {
  docId: 'sku-1',
  skuId: 'sku-1',
  at: new Date().toISOString(),
  reason: '',
  locationCode: null,
};
const items: HistoryEntry[] = [
  {
    ...base,
    id: 'h2',
    kind: 'sku',
    version: 2,
    by: 'u-park',
    blocked: true,
    changes: [{ field: 'safetyStock', label: '안전 재고', before: 11, after: 99 }],
  },
  {
    ...base,
    id: 'h1',
    kind: 'sku',
    version: 2,
    by: 'u-kim',
    blocked: false,
    changes: [{ field: 'safetyStock', label: '안전 재고', before: 30, after: 11 }],
  },
  {
    ...base,
    id: 'h0',
    kind: 'stock',
    version: 3,
    by: 'u-kim',
    blocked: false,
    locationCode: 'A-01-01-1',
    changes: [{ field: 'onHand', label: '보유', before: 5, after: 7 }],
  },
];

describe('HistoryTable', () => {
  it('막힌 시도를 표시하고, 품목 정보 기록만 되돌리기 버튼을 둔다', async () => {
    const restore = vi.fn();
    await render(HistoryTable, {
      inputs: { items },
      on: { restore },
      providers: [provideWmsClient({ dbName: `ht-${crypto.randomUUID()}`, latency: [0, 0] })],
    });
    expect(screen.getByText('막힘 · 버전 충돌')).toBeTruthy();
    expect(screen.getByText('재고 A-01-01-1')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /^(이전 값으로|이 값으로 다시):/ })).toHaveLength(
      2,
    );
    await userEvent.click(screen.getByRole('button', { name: '이전 값으로: 안전 재고' }));
    expect(restore).toHaveBeenCalledWith(items[1]);
  });

  it('시각 열로 정렬하고(aria-sort), 대상으로 거르면 결과 수를 알린다', async () => {
    await render(HistoryTable, {
      inputs: { items },
      providers: [provideWmsClient({ dbName: `ht-${crypto.randomUUID()}`, latency: [0, 0] })],
    });
    const time = screen.getByRole('columnheader', { name: /시각/ });
    expect(time.getAttribute('aria-sort')).toBe('descending');
    await userEvent.click(screen.getByRole('button', { name: /시각/ }));
    expect(time.getAttribute('aria-sort')).toBe('ascending');
    expect(screen.getByRole('status').textContent).toContain('기록 3건');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: '대상' }), 'stock');
    expect(screen.getByRole('status').textContent).toContain('기록 1건');
    expect(screen.queryByText('막힘 · 버전 충돌')).toBeNull();
  });

  it('열 보기에서 끈 열은 표에서 빠진다', async () => {
    await render(HistoryTable, {
      inputs: { items },
      providers: [provideWmsClient({ dbName: `ht-${crypto.randomUUID()}`, latency: [0, 0] })],
    });
    expect(screen.getByRole('columnheader', { name: '사람' })).toBeTruthy();
    await userEvent.click(screen.getByText('열 보기'));
    await userEvent.click(screen.getByRole('checkbox', { name: '사람' }));
    expect(screen.queryByRole('columnheader', { name: '사람' })).toBeNull();
  });

  it('기록이 없으면 안내한다', async () => {
    await render(HistoryTable, {
      inputs: { items: [] },
      providers: [provideWmsClient({ dbName: `ht-${crypto.randomUUID()}`, latency: [0, 0] })],
    });
    expect(screen.getByText(/아직 변경 이력이 없습니다/)).toBeTruthy();
  });
});
