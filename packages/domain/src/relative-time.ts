/**
 * 지난(또는 올) 시각을 "5분 전"·"2시간 전"·"어제"처럼 가까운 단위로 보여 줍니다.
 * 백오피스와 실사 앱이 같은 규칙을 쓰도록 한곳에 둡니다(Angular에 기대지 않는 순수 함수).
 */
const relative = new Intl.RelativeTimeFormat('ko-KR', { numeric: 'auto' });

export interface RelativeTimeOptions {
  /** 이 일수 이상 지난(남은) 시각은 older가 만든 글자로 바꿉니다(예: 30일 뒤에는 날짜). */
  olderThanDays?: number;
  older?: (date: Date) => string;
}

export function relativeTime(
  iso: string,
  now = Date.now(),
  options: RelativeTimeOptions = {},
): string {
  const date = new Date(iso);
  // 초 단위 차이. 음수면 지난 시각, 양수면 앞으로 올 시각입니다.
  const diff = (date.getTime() - now) / 1000;
  if (Math.abs(diff) < 45) return '방금';
  // 반올림한 값으로 단위를 고릅니다. 초로 먼저 가르고 반올림하면 59분 30초가 "60분 전", 23시간 30분이 "24시간 전"이 됩니다.
  const minutes = Math.round(diff / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(diff / 3600);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  const days = Math.round(diff / 86_400);
  if (options.older && options.olderThanDays && Math.abs(days) >= options.olderThanDays)
    return options.older(date);
  return relative.format(days, 'day');
}
