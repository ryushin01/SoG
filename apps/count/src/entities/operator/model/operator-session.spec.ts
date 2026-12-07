import { TestBed } from '@angular/core/testing';
import { provideWmsClient, seedTestSession } from '@/shared/api';
import { OperatorSession } from './operator-session';

describe('OperatorSession', () => {
  afterEach(() => localStorage.clear());

  async function setup() {
    await seedTestSession(
      { id: 'u-park', name: '박현장', role: 'operator', team: '현장 1팀' },
      'local',
    );
    TestBed.configureTestingModule({
      providers: [
        provideWmsClient(
          { dbName: `op-${crypto.randomUUID()}`, latency: [0, 0] },
          '현장 앱',
          'local',
        ),
      ],
    });
    return TestBed.inject(OperatorSession);
  }

  it('기기에 남은 로그인으로 작업자를 알아보고, 로그아웃하면 지운다', async () => {
    const session = await setup();
    expect(session.operator()?.name).toBe('박현장');
    expect(session.operatorId()).toBe('u-park');

    session.signOut();
    expect(session.operator()).toBeNull();
  });

  it('사용자 이름을 찾고, 모르면 아이디를, 없으면 줄표를 보여 준다', async () => {
    const session = await setup();
    session.users.set([{ id: 'u-lee', name: '이현장', role: 'operator', team: '현장 2팀' }]);
    expect(session.nameOf('u-lee')).toBe('이현장');
    expect(session.operators()).toHaveLength(1);
    expect(session.nameOf('u-unknown')).toBe('u-unknown');
    expect(session.nameOf(null)).toBe('—');
  });
});
