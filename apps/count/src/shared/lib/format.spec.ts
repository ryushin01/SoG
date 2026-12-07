import { AgoPipe, DayPipe } from './format';

describe('날짜 표시 파이프', () => {
  const ago = new AgoPipe();
  const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

  it('지난 시간을 가까운 단위로 읽기 쉽게 보여 준다', () => {
    expect(ago.transform(minutesAgo(0))).toBe('방금');
    expect(ago.transform(minutesAgo(5))).toBe('5분 전');
    expect(ago.transform(minutesAgo(120))).toBe('2시간 전');
    expect(ago.transform(minutesAgo(60 * 24 * 3))).toBe('3일 전');
  });

  it('값이 없으면 줄표를 보여 준다', () => {
    expect(ago.transform(null)).toBe('—');
    expect(new DayPipe().transform(undefined)).toBe('—');
  });

  it('날짜를 월·일·요일로 보여 준다', () => {
    expect(new DayPipe().transform('2026-12-08T03:00:00Z')).toBe('12월 8일 (화)');
  });
});
