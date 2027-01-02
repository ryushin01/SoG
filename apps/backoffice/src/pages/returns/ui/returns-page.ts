import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { ReturnList, ReturnRow } from '@sog/domain';
import { lateText } from '@sog/domain/deliveries';
import { RETURN_REASON_LABEL, returnLabel, returnOutcome, returnPlace } from '@sog/domain/returns';
import { WmsHost } from '@/shared/api';
import { downloadCsv, NumPipe, today } from '@/shared/lib';
import { Dialog, PageHeader, StateMessage } from '@/shared/ui';
import { ReturnBadge } from '@/entities/goods-return';
import { CreateReturnForm } from '@/features/create-return';
import { ProcessReturn } from '@/features/process-return';

const SEOUL = { timeZone: 'Asia/Seoul' } as const;
const day = new Intl.DateTimeFormat('ko-KR', { ...SEOUL, month: 'long', day: 'numeric' });
const time = new Intl.DateTimeFormat('ko-KR', {
  ...SEOUL,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** 반품: 돌아오는 물건의 입고 확인과 검수 */
@Component({
  selector: 'sog-returns-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NumPipe,
    Dialog,
    PageHeader,
    StateMessage,
    ReturnBadge,
    CreateReturnForm,
    ProcessReturn,
  ],
  templateUrl: './returns-page.html',
  styleUrl: './returns-page.css',
})
export class ReturnsPage {
  protected readonly createOpen = signal(false);
  protected readonly openId = signal<string | null>(null);

  protected readonly list = httpResource<ReturnList>(() => '/api/returns');
  // 다시 받는 동안에도 앞의 목록을 보여 줍니다.
  protected readonly data = linkedSignal<ReturnList | undefined, ReturnList | undefined>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  /** 창에 연 반품. 목록에서 찾으므로 다른 탭이 고치면 창의 내용도 바뀝니다. */
  protected readonly opened = computed(() =>
    this.data()?.items.find((item) => item.id === this.openId()),
  );

  protected readonly reason = RETURN_REASON_LABEL;
  protected readonly place = returnPlace;
  protected readonly outcome = returnOutcome;
  protected readonly waited = lateText;

  constructor() {
    inject(WmsHost).onChange(['*', 'returns'], () => this.list.reload());
  }

  protected percent(value: number | null): string {
    return value === null ? '—' : `${Math.round(value * 100)}%`;
  }

  /** 오늘 들어온 것만 시각까지 적습니다. */
  protected when(item: ReturnRow): string {
    const at = new Date(item.arrivedAt ?? item.expectedAt);
    const date = day.format(at);
    return item.arrivedAt && date === day.format(new Date()) ? `오늘 ${time.format(at)}` : date;
  }

  protected exportCsv(): void {
    downloadCsv(
      `sog-returns-${today()}.csv`,
      ['반품', '보낸 곳', '품목', '상태', '까닭', '수량', '단위', '지금 위치', '입고', '처리'],
      (this.data()?.items ?? []).map((item) => [
        item.code,
        item.sender,
        item.skuName,
        returnLabel(item),
        RETURN_REASON_LABEL[item.reason],
        item.qty,
        item.unit,
        returnPlace(item),
        item.arrivedAt ?? item.expectedAt,
        returnOutcome(item, item.unit),
      ]),
    );
  }
}
