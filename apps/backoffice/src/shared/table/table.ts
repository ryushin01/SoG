/**
 * TanStack Table을 쓰는 표의 공통 도우미. 이 파일은 타입만 가져와 첫 화면 묶음에 TanStack 코드가 들어가지
 * 않습니다(표 코드는 각 화면 조각에서 지연 로딩).
 */
import type { WritableSignal } from '@angular/core';
import type { Updater } from '@tanstack/angular-table';

/** 열의 정렬 상태를 `aria-sort` 값으로 */
export function ariaSort(sorted: false | 'asc' | 'desc'): 'ascending' | 'descending' | null {
  if (sorted === 'asc') return 'ascending';
  if (sorted === 'desc') return 'descending';
  return null;
}

/** 정렬 버튼의 화살표(장식) */
export function sortIcon(sorted: false | 'asc' | 'desc'): string {
  return sorted === 'asc' ? '↑' : sorted === 'desc' ? '↓' : '↕';
}

/** 표가 보낸 상태 변경(값 또는 함수)을 signal에 반영합니다. */
export function applyUpdater<T>(target: WritableSignal<T>, updater: Updater<T>): void {
  target.set(resolveUpdater(updater, target()));
}

/** 상태 변경(값 또는 함수)을 지금 값에 적용한 결과 */
export function resolveUpdater<T>(updater: Updater<T>, current: T): T {
  return isUpdaterFn(updater) ? updater(current) : updater;
}

function isUpdaterFn<T>(updater: Updater<T>): updater is (old: T) => T {
  return typeof updater === 'function';
}

/** 정렬 비교: 빈 값(null)은 방향과 관계없이 뒤로 보내고, 글자는 한국어 순서로 비교합니다. */
export function compareValues(a: string | number | null, b: string | number | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a).localeCompare(String(b), 'ko');
}
