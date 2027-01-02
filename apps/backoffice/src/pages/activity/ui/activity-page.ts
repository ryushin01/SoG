import { httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Activity, ActivityGroup, ActivityPage as ActivityPageData } from '@sog/domain';
import {
  type ColumnDef,
  type ColumnFiltersState,
  columnFilteringFeature,
  columnVisibilityFeature,
  type ColumnVisibilityState,
  createPaginatedRowModel,
  createSortedRowModel,
  injectTable,
  type PaginationState,
  rowPaginationFeature,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
} from '@tanstack/angular-table';
import { WmsHost } from '@/shared/api';
import { AgoPipe, DateTimePipe, downloadCsv, today } from '@/shared/lib';
import {
  applyUpdater,
  ariaSort,
  type ColumnOption,
  ColumnPicker,
  compareValues,
  resolveUpdater,
  sortIcon,
} from '@/shared/table';
import { PageHeader, Pagination, StateMessage, Toaster } from '@/shared/ui';
import { Session } from '@/entities/user';

/** 한 번에 더 받는 건수 */
const STEP = 50;
/** 서버가 한 번에 돌려주는 최대 건수 */
const MAX = 200;

/** 표 한 페이지의 건수 */
const PAGE_SIZE = 25;

const GROUPS: { value: ActivityGroup; label: string }[] = [
  { value: 'movement', label: '입출고' },
  { value: 'count', label: '재고 실사' },
  { value: 'order', label: '출고 지시' },
  { value: 'delivery', label: '배송' },
  { value: 'return', label: '반품' },
  { value: 'transfer', label: '창고 이동' },
  { value: 'sku', label: '정보 수정' },
  { value: 'stock', label: '재고 알림' },
  { value: 'conflict', label: '막아 낸 충돌' },
];

const groupOf = (activity: Activity): ActivityGroup => {
  if (activity.kind === 'stock.low' || activity.kind === 'stock.out') return 'stock';
  if (activity.kind === 'sku.updated') return 'sku';
  if (activity.kind.startsWith('count.')) return 'count';
  if (activity.kind.startsWith('order.')) return 'order';
  if (activity.kind.startsWith('delivery.')) return 'delivery';
  if (activity.kind.startsWith('return.')) return 'return';
  if (activity.kind.startsWith('transfer.')) return 'transfer';
  return activity.kind === 'conflict' ? 'conflict' : 'movement';
};
const GROUP_LABEL = new Map(GROUPS.map((group) => [group.value, group.label]));

/** 거르기(종류·사람)는 서버가 하고(manual), 정렬·페이지는 받은 기록 안에서 표가 합니다. */
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
});

const LABELS: Record<string, string> = { at: '시각', kind: '종류', by: '사람', message: '내용' };

/** 활동 기록: 종류·사람으로 거르고, 더 오래된 기록까지 이어 봅니다(감사용). 조건은 주소에 남습니다. */
@Component({
  selector: 'sog-activity-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, AgoPipe, DateTimePipe, PageHeader, Pagination, StateMessage, ColumnPicker],
  templateUrl: './activity-page.html',
  styleUrl: './activity-page.css',
})
export class ActivityPage {
  /** 쿼리 문자열(?kind=&by=)과 연결된 입력 */
  readonly kind = input<string>('');
  readonly by = input<string>('');

  private readonly router = inject(Router);
  private readonly toaster = inject(Toaster);
  protected readonly session = inject(Session);
  protected readonly groups = GROUPS;
  protected readonly kindFilter = linkedSignal(() => this.kind() ?? '');
  protected readonly byFilter = linkedSignal(() => this.by() ?? '');
  /** 받은 묶음 수. 더 보기를 누를 때마다 50건씩 늘립니다(최대 200건). */
  protected readonly pages = signal(1);
  protected readonly limit = computed(() => Math.min(MAX, STEP * this.pages()));

  protected readonly list = httpResource<ActivityPageData>(() => ({
    url: '/api/activity',
    params: { limit: this.limit(), kind: this.kindFilter(), by: this.byFilter() },
  }));
  /** 다시 불러오는 동안 이전 목록을 그대로 둡니다. */
  protected readonly rows = linkedSignal<
    ActivityPageData | undefined,
    ActivityPageData | undefined
  >({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly total = computed(() => this.rows()?.total ?? this.rows()?.items.length ?? 0);
  protected readonly more = computed(() => {
    const shown = this.rows()?.items.length ?? 0;
    return shown < this.total() && this.limit() < MAX;
  });
  protected readonly capped = computed(() => this.limit() >= MAX && this.total() > MAX);
  protected readonly filtered = computed(() => !!(this.kindFilter() || this.byFilter()));

  protected readonly labels = LABELS;
  protected readonly ariaSort = ariaSort;
  protected readonly sortIcon = sortIcon;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorting = signal<SortingState>([{ id: 'at', desc: true }]);
  protected readonly pagination = signal<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE });
  protected readonly visibility = signal<ColumnVisibilityState>({});
  /** 종류·사람 열 필터는 위의 고르기 칸과 같은 값입니다. */
  private readonly columnFilters = computed<ColumnFiltersState>(() => [
    ...(this.kindFilter() ? [{ id: 'kind', value: this.kindFilter() }] : []),
    ...(this.byFilter() ? [{ id: 'by', value: this.byFilter() }] : []),
  ]);
  private readonly items = computed(() => this.rows()?.items ?? []);
  // 받아 둔 기록이 없으면 내보낼 것이 없어 버튼을 잠급니다(설명을 템플릿에 두면 화면 글꼴 글자로 세어져 여기에 둡니다).
  protected readonly canExport = computed(() => this.items().length > 0);
  private readonly nameOf = (id: string) =>
    this.session.users().find((user) => user.id === id)?.name ?? id;

  private readonly columns: ColumnDef<typeof features, Activity>[] = [
    {
      id: 'at',
      accessorFn: (item) => item.at,
      sortFn: (a, b) => compareValues(a.original.at, b.original.at),
      sortDescFirst: true,
      enableHiding: false,
    },
    {
      id: 'kind',
      accessorFn: (item) => groupOf(item),
      sortFn: (a, b) =>
        compareValues(
          GROUP_LABEL.get(groupOf(a.original)) ?? '',
          GROUP_LABEL.get(groupOf(b.original)) ?? '',
        ),
    },
    {
      id: 'by',
      accessorFn: (item) => item.by,
      sortFn: (a, b) => compareValues(this.nameOf(a.original.by), this.nameOf(b.original.by)),
    },
    { id: 'message', enableSorting: false, enableHiding: false },
  ];

  protected readonly table = injectTable(() => ({
    features,
    columns: this.columns,
    data: this.items(),
    getRowId: (item) => item.id,
    manualFiltering: true,
    autoResetPageIndex: false,
    enableSortingRemoval: false,
    state: {
      sorting: this.sorting(),
      columnFilters: this.columnFilters(),
      pagination: this.pagination(),
      columnVisibility: this.visibility(),
    },
    onSortingChange: (updater) => applyUpdater(this.sorting, updater),
    onColumnFiltersChange: (updater) => {
      const next = resolveUpdater(updater, this.columnFilters());
      const value = (id: string) => String(next.find((filter) => filter.id === id)?.value ?? '');
      this.kindFilter.set(value('kind'));
      this.byFilter.set(value('by'));
    },
    onPaginationChange: (updater) => applyUpdater(this.pagination, updater),
    onColumnVisibilityChange: (updater) => applyUpdater(this.visibility, updater),
  }));

  protected readonly columnOptions = computed<ColumnOption[]>(() => {
    this.visibility();
    return this.table
      .getAllLeafColumns()
      .filter((column) => column.getCanHide())
      .map((column) => ({
        id: column.id,
        label: LABELS[column.id] ?? column.id,
        visible: column.getIsVisible(),
      }));
  });

  constructor() {
    inject(WmsHost).onChange(['*', 'skus', 'counts', 'orders', 'deliveries', 'dashboard'], () =>
      this.list.reload(),
    );
    // 조건을 바꾸면 처음 50건부터 보고, 주소에도 남겨 새로 고침·공유해도 유지합니다.
    effect(() => {
      const queryParams = { kind: this.kindFilter() || null, by: this.byFilter() || null };
      this.pages.set(1);
      this.pagination.update((page) => ({ ...page, pageIndex: 0 }));
      void this.router.navigate([], { queryParams, replaceUrl: true });
    });
  }

  protected nameOfUser(id: string): string {
    return this.nameOf(id);
  }

  protected groupLabel(item: Activity): string {
    return GROUP_LABEL.get(groupOf(item)) ?? '';
  }

  protected toggleColumn(id: string): void {
    this.table.getColumn(id)?.toggleVisibility();
  }

  /** 더 보기: 오래된 기록을 더 받고, 받은 뒤 이어지는 페이지로 갑니다. */
  protected loadMore(): void {
    this.pages.set(this.pages() + 1);
  }

  protected reset(): void {
    this.kindFilter.set('');
    this.byFilter.set('');
  }

  /** 지금 필터로 받아 둔 기록을 표의 정렬 순서 그대로 CSV로 내려받습니다(감사·보고용). */
  protected exportCsv(): void {
    // 페이지로 나누기 전의 정렬된 전체 행. 화면에 보이는 25건이 아니라 받아 둔 기록 모두를 내보냅니다.
    const rows = this.table.getPrePaginatedRowModel().rows.map((row) => row.original);
    downloadCsv(
      `sog-활동기록-${today()}.csv`,
      ['시각', '종류', '사람', '내용'],
      // 시각은 기계가 읽는 ISO 8601 그대로 두어 표 계산 프로그램이 날짜로 알아보게 합니다.
      rows.map((item) => [item.at, this.groupLabel(item), this.nameOf(item.by), item.message]),
    );
    this.toaster.show(`활동 기록 ${rows.length}건을 CSV로 내보냈습니다.`, 'success');
  }
}
