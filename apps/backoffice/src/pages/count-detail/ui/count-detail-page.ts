import { HttpClient, httpResource } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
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
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import {
  type ColumnDef,
  columnFilteringFeature,
  columnVisibilityFeature,
  type ColumnVisibilityState,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  injectTable,
  type PaginationState,
  rowPaginationFeature,
  type RowSelectionState,
  rowSelectionFeature,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
} from '@tanstack/angular-table';
import {
  COUNT_STATUS_LABEL,
  type CountLineView,
  type CountTaskDetail,
  type Reference,
  settledOnHand,
  variance,
  ZONE_LABEL,
} from '@sog/domain';
import { Presence, SubmitLock, toApiError, WmsHost } from '@/shared/api';
import { AgoPipe, DatePipe, DeltaPipe, downloadCsv, NumPipe, WonPipe } from '@/shared/lib';
import {
  applyUpdater,
  ariaSort,
  type ColumnOption,
  ColumnPicker,
  compareValues,
  sortIcon,
} from '@/shared/table';
import { Pagination, PageHeader, StateMessage, Toaster } from '@/shared/ui';
import { CountProgress, CountStatusBadge } from '@/entities/count';
import { Session, UserNamePipe } from '@/entities/user';
import { RecountButton, ReviewActions } from '@/features/review-count';
import { PresenceNotice } from '@/features/show-presence';

type LineFilter = 'all' | 'variance' | 'pending' | 'moved';

const PAGE_SIZE = 20;

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
  rowSelectionFeature,
});

const settledOf = (line: CountLineView) =>
  line.countedQty === null ? null : settledOnHand(line.countedQty, line.movedSinceCount);

/** 위의 거르기 버튼(전체·차이 있음·미실사·실사 중 이동). 차이 열의 필터 값으로 둡니다. */
function matches(line: CountLineView, filter: unknown): boolean {
  switch (filter) {
    case 'variance':
      return (variance(line) ?? 0) !== 0;
    case 'pending':
      return line.status !== 'counted';
    case 'moved':
      return line.movedSinceSnapshot !== 0;
    default:
      return true;
  }
}

type Value = (line: CountLineView) => string | number | null;
const sortable = (id: string, value: Value): ColumnDef<typeof features, CountLineView> => ({
  id,
  accessorFn: value,
  sortFn: (a, b) => compareValues(value(a.original), value(b.original)),
});

const columns: ColumnDef<typeof features, CountLineView>[] = [
  { id: 'select', enableSorting: false, enableHiding: false },
  { ...sortable('location', (line) => line.location.code), enableHiding: false },
  sortable('sku', (line) => line.sku.name),
  sortable('expected', (line) => line.expectedQty),
  sortable('counted', (line) => line.countedQty),
  {
    ...sortable('variance', (line) => variance(line)),
    filterFn: (row, _id, filter) => matches(row.original, filter),
  },
  sortable('moved', (line) => line.movedSinceSnapshot),
  sortable('settled', settledOf),
  sortable('countedBy', (line) => line.countedAt),
  { id: 'action', enableSorting: false, enableHiding: false },
];

const LABELS: Record<string, string> = {
  location: '로케이션',
  sku: '품목',
  expected: '장부',
  counted: '실사',
  variance: '차이',
  moved: '실사 중 이동',
  settled: '승인 시 재고',
  countedBy: '센 사람',
};
const NUMERIC = new Set(['expected', 'counted', 'variance', 'moved', 'settled']);

@Component({
  selector: 'sog-count-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AgoPipe,
    DatePipe,
    DeltaPipe,
    NumPipe,
    WonPipe,
    PageHeader,
    Pagination,
    StateMessage,
    ColumnPicker,
    CountProgress,
    CountStatusBadge,
    UserNamePipe,
    RecountButton,
    ReviewActions,
    PresenceNotice,
  ],
  templateUrl: './count-detail-page.html',
  styleUrl: './count-detail-page.css',
})
export class CountDetailPage {
  readonly taskId = input.required<string>();
  private readonly host = inject(WmsHost);
  private readonly session = inject(Session);
  private readonly http = inject(HttpClient);
  private readonly toaster = inject(Toaster);
  protected readonly exportLock = new SubmitLock();
  protected readonly zoneLabel = ZONE_LABEL;

  protected readonly detail = httpResource<CountTaskDetail>(() => `/api/counts/${this.taskId()}`);
  protected readonly data = linkedSignal<CountTaskDetail | undefined, CountTaskDetail | undefined>({
    source: () => (this.detail.hasValue() ? this.detail.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly filter = signal<LineFilter>('all');
  /** 다른 탭에서 방금 바뀐 줄. 잠깐 강조합니다. */
  protected readonly fresh = signal<Set<string>>(new Set());
  private lastVersions = new Map<string, number>();

  protected readonly filters: { value: LineFilter; label: string }[] = [
    { value: 'all', label: '전체' },
    { value: 'variance', label: '차이 있음' },
    { value: 'pending', label: '미실사·재실사' },
    { value: 'moved', label: '실사 중 이동' },
  ];

  protected readonly labels = LABELS;
  protected readonly numeric = NUMERIC;
  protected readonly ariaSort = ariaSort;
  protected readonly sortIcon = sortIcon;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly sorting = signal<SortingState>([]);
  protected readonly pagination = signal<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE });
  protected readonly visibility = signal<ColumnVisibilityState>({});
  protected readonly selection = signal<RowSelectionState>({});
  private readonly allLines = computed(() => this.data()?.lines ?? []);

  /**
   * 실사 항목 표. 다른 기기에서 센 결과가 오면(detail 다시 받기) data가 바뀌어 표가 바로 바뀌고,
   * 정렬·페이지·선택은 그대로 둡니다(행 id = 실사 항목 id).
   */
  protected readonly table = injectTable(() => ({
    features,
    columns,
    data: this.allLines(),
    getRowId: (line) => line.id,
    autoResetPageIndex: false,
    state: {
      sorting: this.sorting(),
      columnFilters: this.filter() === 'all' ? [] : [{ id: 'variance', value: this.filter() }],
      pagination: this.pagination(),
      // 작업(재실사 요청) 열은 검토할 수 있을 때만 보입니다.
      columnVisibility: { ...this.visibility(), action: this.reviewable() },
      rowSelection: this.selection(),
    },
    onSortingChange: (updater) => applyUpdater(this.sorting, updater),
    onPaginationChange: (updater) => applyUpdater(this.pagination, updater),
    onColumnVisibilityChange: (updater) => applyUpdater(this.visibility, updater),
    onRowSelectionChange: (updater) => applyUpdater(this.selection, updater),
  }));

  /** 거른 뒤 항목 수(페이지와 관계없이) */
  protected readonly shown = computed(() => {
    this.filter();
    this.allLines();
    return this.table.getFilteredRowModel().rows.length;
  });
  protected readonly selectedCount = computed(
    () => Object.values(this.selection()).filter(Boolean).length,
  );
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

  protected readonly summary = computed(() => {
    const lines = this.data()?.lines ?? [];
    const counted = lines.filter((line) => line.countedQty !== null);
    const varianceValue = counted.reduce(
      (sum, line) => sum + (variance(line) ?? 0) * line.sku.unitCost,
      0,
    );
    return {
      shortage: counted.filter((line) => (variance(line) ?? 0) < 0).length,
      overage: counted.filter((line) => (variance(line) ?? 0) > 0).length,
      varianceValue,
      moved: lines.filter((line) => line.movedSinceSnapshot !== 0).length,
    };
  });

  protected readonly reviewable = computed(() => {
    const status = this.data()?.task.status;
    return status === 'in_progress' || status === 'submitted';
  });

  constructor() {
    // 거르기를 바꾸면 첫 페이지로 갑니다.
    effect(() => {
      this.filter();
      this.pagination.update((page) => ({ ...page, pageIndex: 0 }));
    });
    inject(Presence).track(() => `counts/${this.taskId()}`);
    const title = inject(Title);
    effect(() => {
      const task = this.data()?.task;
      if (task) title.setTitle(`${task.code} ${task.title} · 재고 실사 · SoG 백오피스`);
    });
    // 이전 응답과 버전을 비교해 바뀐 줄을 찾습니다.
    effect(() => {
      const lines = (this.detail.hasValue() ? this.detail.value() : undefined)?.lines;
      if (!lines) return;
      const changed = new Set<string>();
      for (const line of lines) {
        const before = this.lastVersions.get(line.id);
        if (before !== undefined && before !== line.version) changed.add(line.id);
      }
      this.lastVersions = new Map(lines.map((line) => [line.id, line.version]));
      if (changed.size > 0) {
        this.fresh.set(changed);
        setTimeout(() => this.fresh.set(new Set()), 2400);
      }
    });
    this.host.onChange(['*', 'counts', 'skus'], (event) => {
      if (
        event.topics.includes('*') ||
        event.topics.includes(`counts/${this.taskId()}`) ||
        event.topics.includes('skus')
      ) {
        this.detail.reload();
      }
    });
  }

  protected variance(line: CountLineView): number | null {
    return variance(line);
  }

  protected settled(line: CountLineView): number | null {
    return settledOf(line);
  }

  protected toggleColumn(id: string): void {
    this.table.getColumn(id)?.toggleVisibility();
  }

  protected setPage(page: number): void {
    this.table.setPageIndex(page - 1);
  }

  /** 실사 차이 보고서: 장부·실사·차이·차이 금액·승인 시 재고를 항목마다 */
  protected exportCsv(): void {
    void this.exportLock.run(async () => {
      try {
        await this.writeCsv();
      } catch (error) {
        this.toaster.show(toApiError(error).message, 'error');
      }
    });
  }

  private async writeCsv(): Promise<void> {
    const data = this.data();
    if (!data) return;
    // 사용자 목록을 아직 못 받았으면 먼저 받아, 센 사람 칸에 ID 대신 이름이 들어가게 합니다.
    const users = this.session.users().length
      ? this.session.users()
      : (await firstValueFrom(this.http.get<Reference>('/api/reference'))).users;
    const nameOf = (id: string | null) => users.find((user) => user.id === id)?.name ?? id ?? '';
    const { task } = data;
    // 고른 항목이 있으면 고른 항목만, 없으면 모든 항목을 내보냅니다.
    const selected = this.table.getSelectedRowModel().rows.map((row) => row.original);
    const lines = selected.length > 0 ? selected : data.lines;
    const state = { pending: '미실사', counted: '완료', recount: '재실사 요청' } as const;
    downloadCsv(
      `sog-실사-${task.code}.csv`,
      [
        '작업',
        '상태',
        '로케이션',
        '품목 코드',
        '품목명',
        '단위',
        '장부',
        '실사',
        '차이',
        '차이 금액',
        '실사 중 이동',
        '승인 시 재고',
        '항목 상태',
        '센 사람',
        '센 시각',
        '메모',
      ],
      lines.map((line) => {
        const v = variance(line);
        return [
          task.code,
          COUNT_STATUS_LABEL[task.status],
          line.location.code,
          line.sku.code,
          line.sku.name,
          line.sku.unit,
          line.expectedQty,
          line.countedQty,
          v,
          v === null ? null : v * line.sku.unitCost,
          line.movedSinceSnapshot,
          this.settled(line),
          state[line.status],
          nameOf(line.countedBy),
          line.countedAt,
          line.note,
        ];
      }),
    );
  }
}
