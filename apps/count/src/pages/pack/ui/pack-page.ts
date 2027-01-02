import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import type { BoxSize } from '@sog/domain';
import { BOX_SIZES, boxLabel, findLine, packedKg, sizeText } from '@sog/domain/shipping';
import { NetworkState, WmsHost } from '@/shared/api';
import { offlineNote, PullToRefresh, StateMessage } from '@/shared/ui';
import { ShippingApi } from '@/entities/shipping';
import { boxKey, BoxQueue } from '@/features/queue-box';
import { CodeField } from '@/features/scan-barcode';

/** 포장: 상자에 담을 물건을 하나씩 찍고, 다 담으면 상자와 무게를 확인해 닫습니다. */
@Component({
  selector: 'cnt-pack-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, CodeField, PullToRefresh, StateMessage],
  templateUrl: './pack-page.html',
  styleUrl: './pack-page.css',
})
export class PackPage {
  readonly packId = input.required<string>();
  private readonly api = inject(ShippingApi);
  private readonly queue = inject(BoxQueue);
  protected readonly network = inject(NetworkState);
  protected readonly sizes = BOX_SIZES.map((id) => ({ id, text: sizeText(id) }));

  protected readonly list = resource({
    params: () => ({ online: this.network.online() }),
    loader: () => this.api.packs(),
  });
  // 다 담은 포장은 목록에서 빠지므로, 마지막으로 본 내용을 남겨 끝났다는 안내를 보여 줍니다.
  protected readonly pack = linkedSignal<
    { id: string; items: Awaited<ReturnType<ShippingApi['packs']>>['data'] | undefined },
    Awaited<ReturnType<ShippingApi['packs']>>['data'][number] | undefined
  >({
    source: () => ({
      id: this.packId(),
      items: this.list.hasValue() ? this.list.value().data : undefined,
    }),
    computation: ({ id, items }, previous) =>
      items?.find((item) => item.id === id) ??
      (previous?.value?.id === id ? previous.value : undefined),
  });

  /** 이 화면에서 닫은 상자. 보낸 뒤 목록을 다시 받기 전까지 닫힌 것으로 봅니다. */
  private readonly closed = signal<ReadonlySet<string>>(new Set());
  protected readonly refusal = computed(() => this.queue.refusal(this.packId()));
  protected readonly box = computed(() => {
    const pack = this.pack();
    return pack?.boxes.find((box) => {
      const key = boxKey(pack.id, box.no);
      return (
        !box.closedAt && !this.queue.queued(key) && !(this.closed().has(key) && !this.refusal())
      );
    });
  });

  /** 지금 상자에 담은 수량(품목마다). 화면을 나갔다 와도 이어지게 기기에 남깁니다. */
  protected readonly counts = signal<Record<string, number>>({});
  protected readonly lines = computed(() =>
    (this.box()?.lines ?? []).map((line) => {
      const packed = Math.min(line.qty, this.counts()[line.sku.id] ?? 0);
      return { ...line, packed, left: line.qty - packed };
    }),
  );
  protected readonly left = computed(() => this.lines().reduce((sum, line) => sum + line.left, 0));

  protected readonly size = linkedSignal<BoxSize>(() => this.box()?.size ?? 'medium');
  /** 저울이 없어도 되게 품목 무게로 채워 두고, 저울에 올려 본 값으로 고칠 수 있습니다. */
  protected readonly weight = linkedSignal(() =>
    String(
      packedKg(
        this.lines().map(({ packed, sku }) => ({ sku, qty: packed })),
        this.size(),
      ),
    ),
  );

  protected readonly alert = signal<string | null>(null);
  protected readonly notice = signal('');
  protected readonly saving = signal(false);
  private filledAt = -Infinity;

  constructor() {
    const title = inject(Title);
    effect(() => {
      const pack = this.pack();
      if (pack) title.setTitle(`${pack.recipient} 포장 · SoG 재고 실사`);
    });
    // 상자가 바뀌면 그 상자에 담던 수량을 기기에서 읽습니다.
    const key = computed(() => `${this.packId()}:${this.box()?.no ?? ''}`);
    effect(() => {
      const current = key();
      const no = untracked(() => this.box()?.no);
      this.counts.set({});
      if (no === undefined) return;
      void this.api.packed(this.packId(), no).then((saved) => {
        // 읽는 사이에 찍은 것이 있으면 그쪽이 최신입니다.
        if (key() === current && Object.keys(this.counts()).length === 0) this.counts.set(saved);
      });
    });
    inject(WmsHost).onChange(['*', 'packs'], () => this.list.reload());
  }

  protected scan(code: string): void {
    const box = this.box();
    if (!box) return;
    const found = findLine(box, code);
    const line = this.lines().find((item) => item.sku.id === found?.sku.id);
    if (!line) return this.refuse(`이 상자에 담을 물건이 아닙니다: ${code}`);
    if (line.left === 0) return this.refuse(`${line.sku.name}은(는) 다 담았습니다.`);
    this.put(line.sku.id, line.packed + 1);
    navigator.vibrate?.(40);
    this.notice.set(`${line.sku.name} ${line.packed + 1} / ${line.qty}`);
  }

  /** 숫자를 누르면 나머지를 한 번에 담고, 다 담은 줄이면 다시 셉니다. */
  protected fill(skuId: string, at: number): void {
    // 장갑 낀 손으로 두 번 눌려도 담은 것이 바로 취소되지 않게 합니다.
    if (at - this.filledAt < 600) return;
    this.filledAt = at;
    const line = this.lines().find((item) => item.sku.id === skuId);
    if (line) this.put(skuId, line.left ? line.qty : 0);
  }

  private put(skuId: string, qty: number): void {
    const no = this.box()?.no;
    if (no === undefined) return;
    this.alert.set(null);
    this.counts.update((counts) => ({ ...counts, [skuId]: qty }));
    void this.api.setPacked(this.packId(), no, this.counts());
  }

  private refuse(message: string): void {
    this.alert.set(message);
    this.notice.set('');
    navigator.vibrate?.([60, 60, 60]);
  }

  protected async close(): Promise<void> {
    const pack = this.pack();
    const box = this.box();
    if (!pack || !box || this.left() > 0 || this.saving()) return;
    const kg = Number(this.weight());
    if (!(kg >= 0.1 && kg <= 1000)) {
      this.alert.set('무게는 0.1kg부터 1,000kg까지 적어 주세요.');
      return;
    }
    this.saving.set(true);
    try {
      await this.queue.closeBox(pack, box.no, this.size(), kg);
      this.closed.update((keys) => new Set(keys).add(boxKey(pack.id, box.no)));
      this.alert.set(null);
      this.notice.set(`상자 ${box.no} 닫음. 붙일 송장: ${boxLabel(pack.deliveryCode, box.no)}`);
    } catch {
      this.alert.set('기기에 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 눌러 주세요.');
    } finally {
      this.saving.set(false);
    }
  }

  protected readonly refresh = async (): Promise<string | undefined> => {
    const result = await this.api.packs();
    this.list.set(result);
    return offlineNote(result);
  };
}
