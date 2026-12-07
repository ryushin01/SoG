import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';
import { formatNumber, type HistoryChange, type HistoryEntry } from '@sog/domain';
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
  rowSortingFeature,
  type SortingState,
  tableFeatures,
} from '@tanstack/angular-table';
import { AgoPipe, DateTimePipe } from '@/shared/lib';
import {
  applyUpdater,
  ariaSort,
  type ColumnOption,
  ColumnPicker,
  compareValues,
  sortIcon,
} from '@/shared/table';
import { Pagination } from '@/shared/ui';
import { UserNamePipe } from '@/entities/user';

const PAGE_SIZE = 10;

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  columnFilteringFeature,
  filteredRowModel: createFilteredRowModel(),
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnVisibilityFeature,
});

type KindFilter = '' | 'sku' | 'stock' | 'count' | 'blocked';

const KIND_FILTERS: { value: KindFilter; label: string }[] = [
  { value: '', label: '전체' },
  { value: 'sku', label: '품목 정보' },
  { value: 'stock', label: '재고' },
  { value: 'count', label: '실사' },
  { value: 'blocked', label: '막힌 시도' },
];

/** 대상 거르기(표의 kind 열 필터와 결과 수가 같은 규칙을 씀) */
function matchesKind(entry: HistoryEntry, filter: unknown): boolean {
  return filter === 'blocked' ? entry.blocked : entry.kind === filter;
}

const columns: ColumnDef<typeof features, HistoryEntry>[] = [
  {
    id: 'at',
    accessorFn: (entry) => entry.at,
    sortFn: (a, b) => compareValues(a.original.at, b.original.at),
    sortDescFirst: true,
    enableHiding: false,
  },
  { id: 'by', accessorFn: (entry) => entry.by, enableSorting: false },
  {
    id: 'version',
    accessorFn: (entry) => entry.version,
    sortFn: (a, b) => compareValues(a.original.version, b.original.version),
  },
  {
    id: 'kind',
    accessorFn: (entry) => entry.kind,
    sortFn: (a, b) => compareValues(a.original.kind, b.original.kind),
    filterFn: (row, _id, filter) => matchesKind(row.original, filter),
  },
  { id: 'changes', enableSorting: false, enableHiding: false },
  { id: 'reason', accessorFn: (entry) => entry.reason, enableSorting: false },
  { id: 'action', enableSorting: false, enableHiding: false },
];

const LABELS: Record<string, string> = {
  at: '시각',
  by: '사람',
  version: '버전',
  kind: '대상',
  changes: '바뀐 값',
  reason: '내용',
};

/**
 * 품목의 변경 이력 표. 누가 언제 무엇을 바꿨는지, 버전 충돌로 막힌 시도는 무엇이었는지 보여 줍니다.
 * 품목 정보 기록은 그때의 값을 수정 폼에 불러올 수 있습니다. 다른 탭의 변경으로 이력을 다시 받으면
 * 표가 바로 바뀌고 정렬·거르기·페이지는 그대로입니다.
 */
/** 실사 품목 상태를 사람이 읽는 말로 */
const LINE_STATUS_LABEL: Record<string, string> = {
  pending: '미실사',
  counted: '완료',
  recount: '재실사 요청',
};

@Component({
  selector: 'sog-history-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AgoPipe, DateTimePipe, UserNamePipe, ColumnPicker, Pagination],
  template: `
    <div class="table-bar">
      <div class="field">
        <label class="field__label" for="history-kind">대상</label>
        <select id="history-kind" class="select" (change)="setKind($event)">
          @for (option of kindFilters; track option.value) {
            <option [value]="option.value" [selected]="kind() === option.value">
              {{ option.label }}
            </option>
          }
        </select>
      </div>
      <p class="count" role="status">기록 {{ shown() }}건</p>
      <sog-column-picker
        label="변경 이력"
        [options]="columnOptions()"
        (columnToggle)="toggleColumn($event)"
      />
    </div>
    <div class="table-wrap" tabindex="0" role="region" aria-labelledby="history-caption">
      <table class="table">
        <caption id="history-caption" class="visually-hidden">
          변경 이력, 열 제목 버튼으로 정렬
        </caption>
        <thead>
          @for (group of table.getHeaderGroups(); track group.id) {
            <tr>
              @for (header of group.headers; track header.id) {
                @let column = header.column;
                @if (column.id === 'action') {
                  <th scope="col"><span class="visually-hidden">되돌리기</span></th>
                } @else if (column.getCanSort()) {
                  <th
                    scope="col"
                    [class.num]="column.id === 'version'"
                    [attr.aria-sort]="ariaSort(column.getIsSorted())"
                  >
                    <button type="button" class="sort" (click)="column.toggleSorting()">
                      {{ labels[column.id]
                      }}<span class="sort__icon" aria-hidden="true">{{
                        sortIcon(column.getIsSorted())
                      }}</span>
                    </button>
                  </th>
                } @else {
                  <th scope="col">{{ labels[column.id] }}</th>
                }
              }
            </tr>
          }
        </thead>
        <tbody>
          @for (row of table.getRowModel().rows; track row.id) {
            @let entry = row.original;
            <tr [class.blocked]="entry.blocked">
              @for (cell of row.getVisibleCells(); track cell.id) {
                @switch (cell.column.id) {
                  @case ('at') {
                    <td class="nowrap">
                      <time
                        class="mono muted"
                        [attr.datetime]="entry.at"
                        [title]="entry.at | dateTime"
                        >{{ entry.at | ago }}</time
                      >
                    </td>
                  }
                  @case ('by') {
                    <td class="nowrap">
                      <strong>{{ entry.by | userName }}</strong>
                    </td>
                  }
                  @case ('version') {
                    <td class="num nowrap">
                      @if (entry.blocked) {
                        <span class="badge badge--danger">막힘 · 버전 충돌</span>
                      } @else {
                        <span class="mono muted">v{{ entry.version }}</span>
                      }
                    </td>
                  }
                  @case ('kind') {
                    <td class="nowrap muted">{{ kindLabel(entry) }}</td>
                  }
                  @case ('changes') {
                    <td>
                      <ul class="changes">
                        @for (change of entry.changes; track change.field) {
                          <li>
                            <span class="changes__label">{{ change.label }}</span>
                            <span class="mono">{{ show(change, change.before) }}</span>
                            <span aria-hidden="true">→</span
                            ><span class="visually-hidden">에서</span>
                            <span class="mono changes__after">{{
                              show(change, change.after)
                            }}</span>
                            @if (entry.blocked) {
                              <span class="visually-hidden">(저장되지 않음)</span>
                            }
                          </li>
                        }
                      </ul>
                    </td>
                  }
                  @case ('reason') {
                    <td class="muted reason">{{ entry.reason }}</td>
                  }
                  @case ('action') {
                    <td>
                      @if (entry.kind === 'sku' && editable()) {
                        <button
                          type="button"
                          class="btn btn--small"
                          [attr.aria-label]="
                            (entry.blocked ? '이 값으로 다시: ' : '이전 값으로: ') +
                            changeLabels(entry)
                          "
                          (click)="restore.emit(entry)"
                        >
                          {{ entry.blocked ? '이 값으로 다시' : '이전 값으로' }}
                        </button>
                      }
                    </td>
                  }
                }
              }
            </tr>
          } @empty {
            <tr>
              <td class="muted empty" [attr.colspan]="table.getVisibleLeafColumns().length">
                @if (items().length === 0) {
                  아직 변경 이력이 없습니다. 정보를 고치거나 재고를 조정하면 여기에 남습니다.
                } @else {
                  고른 대상의 기록이 없습니다.
                }
              </td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    <sog-pagination
      [page]="pagination().pageIndex + 1"
      [total]="shown()"
      [size]="pageSize"
      label="변경 이력 페이지"
      (pageChange)="table.setPageIndex($event - 1)"
    />
  `,
  styles: `
    :host {
      display: block;
      min-width: 0;
    }
    .table-bar .field {
      min-width: 9rem;
    }
    .table-bar .count {
      margin-inline-end: auto;
    }
    .changes {
      display: grid;
      gap: 0.125rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .changes li {
      display: flex;
      flex-wrap: wrap;
      gap: 0.375rem;
    }
    .changes__label {
      min-width: 4.5rem;
      font-weight: 600;
    }
    .blocked .changes__after {
      text-decoration: line-through;
      color: var(--accent);
    }
    .reason {
      min-width: 12rem;
      font-size: 0.8125rem;
    }
    .empty {
      padding: 1rem 1.25rem;
    }
  `,
})
export class HistoryTable {
  readonly items = input.required<HistoryEntry[]>();
  readonly editable = input(true);
  readonly restore = output<HistoryEntry>();

  protected readonly labels = LABELS;
  protected readonly kindFilters = KIND_FILTERS;
  protected readonly ariaSort = ariaSort;
  protected readonly sortIcon = sortIcon;
  protected readonly pageSize = PAGE_SIZE;
  protected readonly kind = signal<KindFilter>('');
  protected readonly sorting = signal<SortingState>([{ id: 'at', desc: true }]);
  protected readonly pagination = signal<PaginationState>({ pageIndex: 0, pageSize: PAGE_SIZE });
  protected readonly visibility = signal<ColumnVisibilityState>({});

  protected readonly table = injectTable(() => ({
    features,
    columns,
    data: this.items(),
    getRowId: (entry) => entry.id,
    autoResetPageIndex: false,
    enableSortingRemoval: false,
    state: {
      sorting: this.sorting(),
      columnFilters: this.kind() ? [{ id: 'kind', value: this.kind() }] : [],
      pagination: this.pagination(),
      columnVisibility: this.visibility(),
    },
    onSortingChange: (updater) => applyUpdater(this.sorting, updater),
    onPaginationChange: (updater) => applyUpdater(this.pagination, updater),
    onColumnVisibilityChange: (updater) => applyUpdater(this.visibility, updater),
  }));

  protected readonly shown = computed(() => {
    const kind = this.kind();
    return this.items().filter((entry) => !kind || matchesKind(entry, kind)).length;
  });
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
    // 대상을 바꾸면 첫 페이지로 갑니다.
    effect(() => {
      this.kind();
      this.pagination.update((page) => ({ ...page, pageIndex: 0 }));
    });
  }

  protected setKind(event: Event): void {
    const target = event.target;
    const value = target instanceof HTMLSelectElement ? target.value : '';
    this.kind.set(KIND_FILTERS.find((option) => option.value === value)?.value ?? '');
  }

  protected toggleColumn(id: string): void {
    this.table.getColumn(id)?.toggleVisibility();
  }

  protected kindLabel(entry: HistoryEntry): string {
    if (entry.kind === 'sku') return '품목 정보';
    if (entry.kind === 'stock') return `재고 ${entry.locationCode ?? ''}`;
    return `실사 ${entry.locationCode ?? ''}`;
  }

  protected show(change: HistoryChange, value: string | number | null): string {
    if (value === null || value === '') return '(비어 있음)';
    if (change.field === 'unitCost' && typeof value === 'number') return `${formatNumber(value)}원`;
    if (typeof value === 'number') return formatNumber(value);
    if (change.field === 'status') return LINE_STATUS_LABEL[value] ?? value;
    return value.length > 40 ? `${value.slice(0, 40)}…` : value;
  }

  protected changeLabels(entry: HistoryEntry): string {
    return entry.changes.map((c) => c.label).join(', ');
  }
}
