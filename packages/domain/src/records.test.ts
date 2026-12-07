import { describe, expect, it } from 'vitest';
import { entriesOf, isKeyOf, keyOrEmpty } from './records';
import { STOCK_STATUS_LABEL } from './rules';

describe('표(Record) 키 다루기', () => {
  it('표의 키인지 알아본다', () => {
    expect(isKeyOf(STOCK_STATUS_LABEL, 'low')).toBe(true);
    expect(isKeyOf(STOCK_STATUS_LABEL, 'toString')).toBe(false);
    expect(isKeyOf(STOCK_STATUS_LABEL, 3)).toBe(false);
  });

  it('[키, 값] 목록을 표의 순서대로 돌려준다', () => {
    expect(entriesOf({ a: 1, b: 2 })).toEqual([
      ['a', 1],
      ['b', 2],
    ]);
  });

  it('키가 아닌 쿼리 값은 빈 글자로 바꾼다', () => {
    expect(keyOrEmpty(STOCK_STATUS_LABEL, 'out')).toBe('out');
    expect(keyOrEmpty(STOCK_STATUS_LABEL, 'nope')).toBe('');
    expect(keyOrEmpty(STOCK_STATUS_LABEL, null)).toBe('');
  });
});
