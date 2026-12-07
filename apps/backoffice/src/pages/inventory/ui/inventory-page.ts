import { HttpClient, httpResource } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  debounced,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  type ColumnDef,
  type ColumnFiltersState,
  columnFilteringFeature,
  columnVisibilityFeature,
  type ColumnVisibilityState,
  injectTable,
  rowPaginationFeature,
  type RowSelectionState,
  rowSelectionFeature,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
} from '@tanstack/angular-table';
import {
  CATEGORY_LABEL,
  entriesOf,
  keyOrEmpty,
  type Page,
  type SkuCategory,
  type SkuSort,
  type SkuSummary,
  STOCK_STATUS_LABEL,
  ZONE_LABEL,
} from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { SubmitLock, toApiError, WmsHost } from '@/shared/api';
import { AgoPipe, downloadCsv, NumPipe, today, WonPipe } from '@/shared/lib';
import {
  applyUpdater,
  ariaSort,
  type ColumnOption,
  ColumnPicker,
  resolveUpdater,
  sortIcon,
} from '@/shared/table';
import { Dialog, PageHeader, Pagination, StateMessage, Toaster } from '@/shared/ui';
import { LocationDirectory } from '@/entities/location';
import { SkuArt, StockStatusBadge } from '@/entities/sku';
import { MovementForm } from '@/features/record-movement';

const SIZE = 15;

/** 정렬·필터·페이지는 서버가 하고(manual), 표는 상태와 열 숨김·선택을 맡습니다. */
const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  rowPaginationFeature,
  columnVisibilityFeature,
  rowSelectionFeature,
});

const SORTABLE: readonly SkuSort[] = ['name', 'onHand', 'available', 'value', 'updatedAt'];
const isSort = (id: string): id is SkuSort => SORTABLE.some((key) => key === id);

/** 열 id → 제목. 숨길 수 없는 열(선택·품목)은 열 보기 목록에 없습니다. */
const LABELS: Record<string, string> = {
  name: '품목',
  category: '분류',
  onHand: '보유',
  available: '가용',
  safetyStock: '안전 재고',
  status: '상태',
  value: '재고 금액',
  updatedAt: '최근 수정',
};
const NUMERIC = new Set(['onHand', 'available', 'safetyStock', 'value']);

const columns: ColumnDef<typeof features, SkuSummary>[] = [
  { id: 'select', enableSorting: false, enableHiding: false },
  { id: 'name', accessorFn: (sku) => sku.name, enableHiding: false },
  { id: 'category', accessorFn: (sku) => sku.category, enableSorting: false },
  { id: 'onHand', accessorFn: (sku) => sku.onHand, sortDescFirst: true },
  { id: 'available', accessorFn: (sku) => sku.available, sortDescFirst: true },
  { id: 'safetyStock', accessorFn: (sku) => sku.safetyStock, enableSorting: false },
  { id: 'status', accessorFn: (sku) => sku.status, enableSorting: false },
  { id: 'value', accessorFn: (sku) => sku.onHand * sku.unitCost, sortDescFirst: true },
  { id: 'updatedAt', accessorFn: (sku) => sku.updatedAt, sortDescFirst: true },
];

@Component({
  selector: 'sog-inventory-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    AgoPipe,
    NumPipe,
    WonPipe,
    Dialog,
    PageHeader,
    Pagination,
    StateMessage,
    ColumnPicker,
    SkuArt,
    StockStatusBadge,
    MovementForm,
  ],
  templateUrl: './inventory-page.html',
  styleUrl: './inventory-page.css',
})
export class InventoryPage {
  /** 쿼리 문자열(?q=&status=…)과 연결된 입력. 대시보드의 "부족·품절" 링크가 여기로 옵니다. */
  readonly q = input<string>('');
  readonly status = input<string>('');
  readonly category = input<string>('');
  readonly zone = input<string>('');

  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly toaster = inject(Toaster);
  protected readonly exportLock = new SubmitLock();
  protected readonly directory = inject(LocationDirectory);
  protected readonly categories = entriesOf(CATEGORY_LABEL);
  protected readonly statuses = entriesOf(STOCK_STATUS_LABEL);

  protected readonly qFilter = linkedSignal(() => this.q() ?? '');
  // 주소의 쿼리는 아무 글자나 올 수 있으므로, 표에 있는 값만 받고 나머지는 전체('')로 봅니다.
  protected readonly statusFilter = linkedSignal(() =>
    keyOrEmpty(STOCK_STATUS_LABEL, this.status()),
  );
  protected readonly categoryFilter = linkedSignal(() =>
    keyOrEmpty(CATEGORY_LABEL, this.category()),
  );
  protected readonly zoneFilter = linkedSignal(() => keyOrEmpty(ZONE_LABEL, this.zone()));
  protected readonly sort = signal<SkuSort>('code');
  protected readonly dir = signal<'asc' | 'desc'>('asc');
  protected readonly page = signal(1);
  protected readonly movementOpen = signal(false);

  /** 글자를 칠 때마다 요청하지 않도록 0.3초 기다립니다. 이전 요청은 httpResource가 취소합니다. */
  private readonly qDebounced = debounced(() => this.qFilter(), 300);

  protected readonly list = httpResource<Page<SkuSummary>>(() => ({
    url: '/api/skus',
    params: {
      q: this.qDebounced.value() ?? '',
      status: this.statusFilter(),
      category: this.categoryFilter(),
      zone: this.zoneFilter(),
      sort: this.sort(),
      dir: this.dir(),
      page: this.page(),
      size: SIZE,
    },
  }));
  protected readonly rows = linkedSignal<
    Page<SkuSummary> | undefined,
    Page<SkuSummary> | undefined
  >({
    source: () => (this.list.hasValue() ? this.list.value() : undefined),
    computation: (value, previous) => value ?? previous?.value,
  });
  protected readonly size = SIZE;
  /** 라벨 인쇄로 넘기는 지금 필터. 빈 값(null)은 주소에서 빠집니다. */
  protected readonly labelParams = computed(() => ({
    q: this.qFilter() || null,
    status: this.statusFilter() || null,
    category: this.categoryFilter() || null,
    zone: this.zoneFilter() || null,
  }));
  protected readonly filtered = computed(
    () => !!(this.qFilter() || this.statusFilter() || this.categoryFilter() || this.zoneFilter()),
  );

  protected readonly labels = LABELS;
  protected readonly numeric = NUMERIC;
  protected readonly ariaSort = ariaSort;
  protected readonly sortIcon = sortIcon;
  protected readonly visibility = signal<ColumnVisibilityState>({});
  protected readonly selection = signal<RowSelectionState>({});
  /** 고른 품목(고른 뒤 목록을 다시 받아도 CSV는 고른 그 행으로 내보냄) */
  private readonly picked = new Map<string, SkuSummary>();
  /** 표의 정렬 상태는 요청의 sort·dir과 같은 값입니다(서버가 정렬). */
  private readonly sorting = computed<SortingState>(() => [
    { id: this.sort(), desc: this.dir() === 'desc' },
  ]);
  /** 분류·상태 열 필터는 위의 고르기 칸과 같은 값입니다(서버가 거름). */
  private readonly columnFilters = computed<ColumnFiltersState>(() => [
    ...(this.categoryFilter() ? [{ id: 'category', value: this.categoryFilter() }] : []),
    ...(this.statusFilter() ? [{ id: 'status', value: this.statusFilter() }] : []),
  ]);
  private readonly items = computed(() => this.rows()?.items ?? []);

  protected readonly table = injectTable(() => ({
    features,
    columns,
    data: this.items(),
    getRowId: (sku) => sku.id,
    manualSorting: true,
    manualFiltering: true,
    manualPagination: true,
    enableSortingRemoval: false,
    rowCount: this.rows()?.total ?? 0,
    state: {
      sorting: this.sorting(),
      columnFilters: this.columnFilters(),
      pagination: { pageIndex: this.page() - 1, pageSize: SIZE },
      columnVisibility: this.visibility(),
      rowSelection: this.selection(),
    },
    onSortingChange: (updater) => {
      const next = resolveUpdater(updater, this.sorting());
      const first = next[0];
      if (first && isSort(first.id)) {
        this.sort.set(first.id);
        this.dir.set(first.desc ? 'desc' : 'asc');
      }
    },
    onColumnFiltersChange: (updater) => {
      const next = resolveUpdater(updater, this.columnFilters());
      const value = (id: string) => String(next.find((filter) => filter.id === id)?.value ?? '');
      const category = value('category');
      const status = value('status');
      this.categoryFilter.set(this.categories.find(([key]) => key === category)?.[0] ?? '');
      this.statusFilter.set(this.statuses.find(([key]) => key === status)?.[0] ?? '');
    },
    onPaginationChange: (updater) => {
      const next = resolveUpdater(updater, { pageIndex: this.page() - 1, pageSize: SIZE });
      this.page.set(next.pageIndex + 1);
    },
    onColumnVisibilityChange: (updater) => applyUpdater(this.visibility, updater),
    onRowSelectionChange: (updater) => applyUpdater(this.selection, updater),
  }));

  /** 열 보기 목록(숨길 수 있는 열만) */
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
  private readonly queryKey = computed(() =>
    JSON.stringify([
      this.qDebounced.value() ?? '',
      this.statusFilter(),
      this.categoryFilter(),
      this.zoneFilter(),
      this.sort(),
      this.dir(),
      this.page(),
    ]),
  );
  protected readonly selectedCount = computed(() => Object.keys(this.selection()).length);

  constructor() {
    inject(WmsHost).onChange(['*', 'skus'], () => this.list.reload());
    // 필터를 바꾸면 첫 페이지로 가고, 주소에도 남겨 새로 고침·뒤로 가기 때 유지합니다.
    effect(() => {
      const queryParams = {
        q: this.qDebounced.value() || null,
        status: this.statusFilter() || null,
        category: this.categoryFilter() || null,
        zone: this.zoneFilter() || null,
      };
      this.page.set(1);
      void this.router.navigate([], { queryParams, replaceUrl: true });
    });
    // 조건이나 페이지가 실제로 바뀌면 선택을 비웁니다(선택은 지금 보이는 행에서만).
    // 같은 값으로 다시 계산되는 경우(검색어 대기 끝남 등)에는 비우지 않도록 조건을 글자 하나로 묶어 비교합니다.
    let lastQuery: string | null = null;
    effect(() => {
      const query = this.queryKey();
      if (lastQuery !== null && query !== lastQuery) {
        this.picked.clear();
        this.selection.set({});
      }
      lastQuery = query;
    });
  }

  /** 행 고르기. 표의 선택 상태(rowSelection, 고른 id만 true)와 고른 행을 함께 바꿉니다. */
  protected pick(sku: SkuSummary, on: boolean): void {
    this.pickAll([sku], on);
  }

  /** 이 페이지의 행 모두 고르기·풀기 */
  protected pickPage(on: boolean): void {
    this.pickAll(this.items(), on);
  }

  private pickAll(skus: readonly SkuSummary[], on: boolean): void {
    for (const sku of skus) {
      if (on) this.picked.set(sku.id, sku);
      else this.picked.delete(sku.id);
    }
    const next: RowSelectionState = {};
    for (const id of this.picked.keys()) next[id] = true;
    this.table.setRowSelection(next);
  }

  protected toggleColumn(id: string): void {
    this.table.getColumn(id)?.toggleVisibility();
  }

  protected setCategory(value: string): void {
    this.categoryFilter.set(keyOrEmpty(CATEGORY_LABEL, value));
  }

  protected setStatus(value: string): void {
    this.statusFilter.set(keyOrEmpty(STOCK_STATUS_LABEL, value));
  }

  protected setZone(value: string): void {
    this.zoneFilter.set(keyOrEmpty(ZONE_LABEL, value));
  }

  protected reset(): void {
    this.qFilter.set('');
    this.statusFilter.set('');
    this.categoryFilter.set('');
    this.zoneFilter.set('');
  }

  protected categoryLabel(category: SkuCategory): string {
    return CATEGORY_LABEL[category];
  }

  /** 지금 필터·정렬 그대로 모든 페이지를 받아 CSV로 내려받습니다. 행을 고르면 고른 행만 내보냅니다. */
  protected exportCsv(): void {
    void this.exportLock.run(async () => {
      try {
        const selected = [...this.picked.values()];
        const rows: SkuSummary[] = selected.length > 0 ? [...selected] : await this.allRows();
        this.writeCsv(rows);
        this.toaster.show(`품목 ${rows.length}개를 CSV로 내보냈습니다.`, 'success');
      } catch (error) {
        this.toaster.show(toApiError(error).message, 'error');
      }
    });
  }

  private async allRows(): Promise<SkuSummary[]> {
    const rows: SkuSummary[] = [];
    // 시작할 때의 필터를 한 번만 읽어, 내보내는 도중 필터를 바꿔도 두 조건의 행이 섞이지 않게 합니다.
    const query = {
      q: this.qDebounced.value() ?? '',
      status: this.statusFilter(),
      category: this.categoryFilter(),
      zone: this.zoneFilter(),
      sort: this.sort(),
      dir: this.dir(),
    };
    for (let page = 1; ; page++) {
      const result = await firstValueFrom(
        this.http.get<Page<SkuSummary>>('/api/skus', {
          params: { ...query, page, size: 100 },
        }),
      );
      rows.push(...result.items);
      if (rows.length >= result.total || result.items.length === 0) break;
    }
    return rows;
  }

  private writeCsv(rows: SkuSummary[]): void {
    downloadCsv(
      `sog-재고-${today()}.csv`,
      [
        '품목 코드',
        '바코드',
        '품목명',
        '분류',
        '단위',
        '보유',
        '출고 지시',
        '가용',
        '안전 재고',
        '상태',
        '단가',
        '재고 금액',
        '로케이션 수',
      ],
      rows.map((sku) => [
        sku.code,
        sku.barcode,
        sku.name,
        CATEGORY_LABEL[sku.category],
        sku.unit,
        sku.onHand,
        sku.reserved,
        sku.available,
        sku.safetyStock,
        STOCK_STATUS_LABEL[sku.status],
        sku.unitCost,
        sku.onHand * sku.unitCost,
        sku.locationCount,
      ]),
    );
  }
}
