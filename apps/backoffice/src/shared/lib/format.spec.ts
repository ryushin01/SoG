import { AgoPipe, DatePipe, DateTimePipe, DeltaPipe, NumPipe, WonPipe } from './format';

describe('표시 파이프', () => {
  const ago = new AgoPipe();
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

  it('지난 시간을 가까운 단위로 보여 주고, 30일이 넘으면 날짜로 바꾼다', () => {
    expect(ago.transform(new Date(Date.now() - 5 * 60_000).toISOString())).toBe('5분 전');
    expect(ago.transform(daysAgo(3))).toBe('3일 전');
    // 45일 전은 "45일 전"이 아니라 연·월·일 날짜입니다.
    expect(ago.transform(daysAgo(45))).toMatch(/^\d{4}\. \d{1,2}\. \d{1,2}\.$/);
  });

  it('숫자·금액·차이를 한국어 형식으로 보여 준다', () => {
    expect(new NumPipe().transform(24988)).toBe('24,988');
    expect(new WonPipe().transform(1500)).toBe('1,500원');
    expect(new DeltaPipe().transform(3)).toBe('+3');
    expect(new DeltaPipe().transform(0)).toBe('0');
  });

  it('날짜와 시각을 보여 준다', () => {
    expect(new DatePipe().transform('2026-12-08T03:00:00Z')).toBe('2026. 12. 8.');
    expect(new DateTimePipe().transform('2026-12-08T03:05:00Z')).toMatch(/12\. 8\. .*\d{2}:05/);
  });

  it('값이 없으면 줄표를 보여 준다', () => {
    for (const pipe of [new NumPipe(), new WonPipe(), new DeltaPipe()]) {
      expect(pipe.transform(null)).toBe('—');
    }
    for (const pipe of [new DatePipe(), new DateTimePipe(), ago]) {
      expect(pipe.transform(undefined)).toBe('—');
    }
  });
});
