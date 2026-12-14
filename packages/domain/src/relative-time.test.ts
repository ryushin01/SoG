import { describe, expect, it } from 'vitest';

import { relativeTime } from './relative-time';

const now = Date.parse('2026-12-14T03:00:00Z');
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

describe('relativeTime', () => {
  it('가까운 단위로 읽기 쉽게 보여 준다', () => {
    expect(relativeTime(ago(10), now)).toBe('방금');
    expect(relativeTime(ago(5 * 60), now)).toBe('5분 전');
    expect(relativeTime(ago(2 * 3600), now)).toBe('2시간 전');
    expect(relativeTime(ago(3 * 86_400), now)).toBe('3일 전');
  });

  it('반올림하면 다음 단위가 되는 경계에서 "60분 전"·"24시간 전"이라고 하지 않는다', () => {
    expect(relativeTime(ago(59 * 60 + 40), now)).toBe('1시간 전');
    expect(relativeTime(ago(23 * 3600 + 40 * 60), now)).toBe('어제');
  });

  it('앞으로 올 시각도 같은 규칙으로 보여 준다', () => {
    expect(relativeTime(new Date(now + 59 * 60_000 + 40_000).toISOString(), now)).toBe('1시간 후');
  });

  it('olderThanDays를 넘으면 older가 만든 글자(날짜 등)로 바꾼다', () => {
    const older = (date: Date) => `날짜:${date.toISOString().slice(0, 10)}`;
    expect(relativeTime(ago(29 * 86_400), now, { olderThanDays: 30, older })).toBe('29일 전');
    expect(relativeTime(ago(31 * 86_400), now, { olderThanDays: 30, older })).toBe(
      '날짜:2026-11-13',
    );
  });
});
