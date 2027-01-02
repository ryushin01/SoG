import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import type { TransferList, TransferRow } from '@sog/domain';
import {
  TRANSFER_GROUP,
  TRANSFER_LABEL,
  transferGap,
  WAREHOUSE_LABEL,
} from '@sog/domain/transfers';
import { WmsHost } from '@/shared/api';
import { downloadCsv, NumPipe, today } from '@/shared/lib';
import { Dialog, PageHeader, StateMessage, StatePill } from '@/shared/ui';
import { CreateTransferForm } from '@/features/transfer/create-transfer';
import { ReceiveTransfer } from '@/features/transfer/receive-transfer';

const SEOUL = { timeZone: 'Asia/Seoul' } as const;
const day = new Intl.DateTimeFormat('ko-KR', { ...SEOUL, month: 'long', day: 'numeric' });
const time = new Intl.DateTimeFormat('ko-KR', {
  ...SEOUL,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** 창고 이동: 평택 1센터와 해외 거점 사이로 옮기는 재고 */
@Component({
  selector: 'sog-transfers-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    NumPipe,
    Dialog,
    PageHeader,
    StateMessage,
    StatePill,
    CreateTransferForm,
    ReceiveTransfer,
  ],
  templateUrl: './transfers-page.html',
  styleUrl: './transfers-page.css',
})
export class TransfersPage {
  protected readonly createOpen = signal(false);
  protected readonly openId = signal<string | null>(null);

  protected readonly list = httpResource<TransferList>(() => '/api/transfers');
  // 다시 받는 동안에도 앞의 목록을 보여 줍니다.
  protected readonly data = linkedSignal<TransferList | undefined, TransferList | undefined>({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  /** 창에 연 이동. 목록에서 찾으므로 다른 탭이 받으면 창의 내용도 바뀝니다. */
  protected readonly opened = computed(() =>
    this.data()?.items.find((item) => item.id === this.openId()),
  );

  protected readonly warehouse = WAREHOUSE_LABEL;
  protected readonly label = TRANSFER_LABEL;
  protected readonly group = TRANSFER_GROUP;
  protected readonly gap = transferGap;

  constructor() {
    inject(WmsHost).onChange(['*', 'transfers'], () => this.list.reload());
  }

  /** 오늘 도착한 것만 시각까지 적습니다. */
  protected when(item: TransferRow): string {
    const eta = new Date(item.eta);
    const date = day.format(eta);
    return item.state === 'arrived' && date === day.format(new Date())
      ? `오늘 ${time.format(eta)} 도착`
      : date;
  }

  protected exportCsv(): void {
    downloadCsv(
      `sog-transfers-${today()}.csv`,
      ['이동', '보내는 창고', '받는 창고', '상태', '품목', '수량', '받은 수량', '도착 예정'],
      (this.data()?.items ?? []).map((item) => [
        item.code,
        WAREHOUSE_LABEL[item.from],
        WAREHOUSE_LABEL[item.to],
        TRANSFER_LABEL[item.state],
        item.lines.map((line) => `${line.name} ${line.qty}`).join(', '),
        item.qty,
        item.received ?? '',
        item.eta,
      ]),
    );
  }
}
