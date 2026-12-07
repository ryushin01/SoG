/** 값이 표(Record)의 키 중 하나인지. 맞으면 TypeScript가 그 값을 키 타입으로 좁혀 줍니다(`as` 없이). */
export function isKeyOf<K extends string>(table: Record<K, unknown>, value: unknown): value is K {
  return typeof value === 'string' && Object.hasOwn(table, value);
}

/** 표의 [키, 값] 목록. `Object.entries`는 키를 string으로 돌려주므로 키 타입을 지켜 다시 모읍니다. */
export function entriesOf<K extends string, V>(table: Record<K, V>): [K, V][] {
  return Object.keys(table)
    .filter((key) => isKeyOf(table, key))
    .map((key): [K, V] => [key, table[key]]);
}

/** 주소의 쿼리처럼 믿을 수 없는 글자를 표의 키로 바꿉니다. 키가 아니면 빈 글자(전체)로 봅니다. */
export function keyOrEmpty<K extends string>(
  table: Record<K, unknown>,
  value: string | null | undefined,
): K | '' {
  return isKeyOf(table, value) ? value : '';
}
