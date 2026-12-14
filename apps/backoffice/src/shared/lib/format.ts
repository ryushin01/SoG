import { Pipe, type PipeTransform } from '@angular/core';
import { formatDelta, formatNumber, formatWon, relativeTime } from '@sog/domain';

const dateTime = new Intl.DateTimeFormat('ko-KR', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const date = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
});
@Pipe({ name: 'num' })
export class NumPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : formatNumber(value);
  }
}

@Pipe({ name: 'won' })
export class WonPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : formatWon(value);
  }
}

@Pipe({ name: 'delta' })
export class DeltaPipe implements PipeTransform {
  transform(value: number | null | undefined): string {
    return value === null || value === undefined ? '—' : formatDelta(value);
  }
}

@Pipe({ name: 'dateTime' })
export class DateTimePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value ? dateTime.format(new Date(value)) : '—';
  }
}

@Pipe({ name: 'date' })
export class DatePipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    return value ? date.format(new Date(value)) : '—';
  }
}

@Pipe({ name: 'ago' })
export class AgoPipe implements PipeTransform {
  transform(value: string | null | undefined): string {
    // 30일이 넘으면 "45일 전"보다 날짜가 읽기 쉬워 날짜로 바꿉니다.
    return value
      ? relativeTime(value, Date.now(), {
          olderThanDays: 30,
          older: (old) => date.format(old),
        })
      : '—';
  }
}
