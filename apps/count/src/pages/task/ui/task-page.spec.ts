import { provideRouter } from '@angular/router';
import { render, screen, waitFor } from '@testing-library/angular';
import { configure } from '@testing-library/dom';
import userEvent from '@testing-library/user-event';
import { NetworkState, provideWmsClient, seedTestSession } from '@/shared/api';
import { LOCAL_DB_NAME } from '@/shared/lib';
import { TaskRepository } from '@/entities/count-task';
import { Outbox } from '@/entities/outbox';
import { TaskPage } from './task-page';

// 데모 서버(IndexedDB)를 띄우느라 다른 테스트와 함께 돌면 기본 1초를 넘길 수 있어 기다리는 시간을 늘립니다.
configure({ asyncUtilTimeout: 15_000 });

// 시드의 작업 ct-004(이서준 배정, 품목 12개 모두 미실사)를 진짜 데모 서버(fake-indexeddb)에서 엽니다.
const TASK = 'ct-004';

async function setup() {
  await seedTestSession(
    { id: 'u-lee', name: '이서준', role: 'operator', team: '실사 1조' },
    'local',
  );
  const view = await render(TaskPage, {
    inputs: { taskId: TASK },
    providers: [
      provideRouter([]),
      provideWmsClient(
        { dbName: `tp-${crypto.randomUUID()}`, latency: [0, 0] },
        '현장 앱',
        'local',
      ),
      { provide: LOCAL_DB_NAME, useValue: `tp-local-${crypto.randomUUID()}` },
    ],
  });
  const injector = view.fixture.debugElement.injector;
  await screen.findByRole('heading', { level: 1, name: '대형 팔레트 1통로 실사' });
  const { data } = await injector.get(TaskRepository).detail(TASK);
  const line = data.lines[0]!;
  const outbox = injector.get(Outbox);
  /** 첫 품목을 3개로 세어 보낼함에 넣습니다. */
  const count = (baseVersion = line.version) =>
    outbox.enqueue({
      taskId: TASK,
      lineId: line.id,
      skuName: line.sku.name,
      locationCode: line.location.code,
      baseVersion,
      countedQty: 3,
      note: '',
    });
  return { outbox, network: injector.get(NetworkState), count };
}

const refresh = () => userEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));

describe('TaskPage 새로 고침과 보낼함', () => {
  afterEach(() => localStorage.clear());

  it(
    '오프라인에서 새로 고쳐도 보낼함의 미전송 실사가 남고, 품목은 보낼함 대기로 보인다',
    { timeout: 40_000 },
    async () => {
      const { outbox, network, count } = await setup();
      network.simulatedOffline.set(true);
      const item = await count();
      await refresh();

      expect(
        await screen.findByText('오프라인이라 기기에 받아 둔 내용을 보여 줍니다.'),
      ).toBeTruthy();
      expect(outbox.items().map((i) => i.id)).toEqual([item.id]);
      expect(outbox.items()[0]?.countedQty).toBe(3);
      expect(outbox.items()[0]?.state).toBe('pending');
      expect(screen.getAllByText('보낼함 대기')).toHaveLength(1);
      expect(screen.getAllByText('미실사')).toHaveLength(11);
    },
  );

  it(
    '다시 연결된 뒤 새로 고치면 미전송 실사를 먼저 보내고, 품목이 완료로 보인다',
    { timeout: 40_000 },
    async () => {
      const { outbox, network, count } = await setup();
      network.simulatedOffline.set(true);
      await count();
      network.simulatedOffline.set(false);
      await refresh();

      expect(await screen.findByText('새로 고쳤습니다.')).toBeTruthy();
      await waitFor(() => expect(screen.getAllByText('완료')).toHaveLength(1));
      expect(outbox.items()).toEqual([]);
      expect(screen.queryByText('보낼함 대기')).toBeNull();
    },
  );

  it(
    '충돌로 남은 기록은 새로 고쳐도 지워지지 않고 확인 필요로 보인다',
    { timeout: 40_000 },
    async () => {
      const { outbox, count } = await setup();
      // 낡은 버전으로 보내 서버가 충돌(412)로 답하게 합니다.
      const item = await count(999);
      await waitFor(() => expect(outbox.conflicts()).toHaveLength(1));
      await refresh();

      expect(await screen.findByText('새로 고쳤습니다.')).toBeTruthy();
      expect(outbox.items().map((i) => i.id)).toEqual([item.id]);
      expect(outbox.items()[0]?.countedQty).toBe(3);
      expect(screen.getAllByText('확인 필요')).toHaveLength(1);
    },
  );
});
