import { HttpClient } from '@angular/common/http';
import { inject, Injectable, type ResourceStreamItem, type Signal, signal } from '@angular/core';
import type { CountTask, CountTaskDetail, CountTaskSummary, Schema } from '@sog/domain';
import { firstValueFrom } from 'rxjs';
import { ifMatch, toApiError } from '@/shared/api';
import { KeyValueStore, LOCAL_DB_NAME } from '@/shared/lib';

export interface Cached<T> {
  data: T;
  /** 네트워크가 안 돼 기기에 남은 사본을 보여 주는지 */
  fromCache: boolean;
  savedAt: string;
}

interface CacheEntry {
  data: unknown;
  savedAt: string;
}

/**
 * 실사 작업 저장소. 받은 내용은 기기에 남겨 오프라인에서도 작업을 열 수 있게 합니다.
 * 화면은 `watchList`·`watchDetail`로 기기 사본을 먼저 보여 주고 네트워크 응답이 오면 바꿉니다
 * (작업 → 품목으로 갈 때마다 서버 왕복을 기다리지 않게).
 */
@Injectable({ providedIn: 'root' })
export class TaskRepository {
  private readonly http = inject(HttpClient);
  private readonly cache = new KeyValueStore<CacheEntry>(inject(LOCAL_DB_NAME), 'cache', () =>
    stores().then((m) => m.cacheEntrySchema()),
  );
  /** 이번에 연 앱에서 받은 사본. IndexedDB까지 가지 않고 바로 보여 줍니다. */
  private readonly memory = new Map<string, CacheEntry>();

  constructor() {
    void stores();
  }

  async list(assigneeId: string): Promise<Cached<CountTaskSummary[]>> {
    const result = await this.networkFirst(
      `list:${assigneeId}`,
      () => this.fetchList(assigneeId),
      listSchema,
    );
    if (!result.fromCache) void this.prefetch(result.data);
    return result;
  }

  /** 배정된 진행 중 작업을 미리 받아 두어, 창고 음영 지역에서 처음 여는 작업도 열리게 합니다. */
  private async prefetch(tasks: CountTaskSummary[]): Promise<void> {
    for (const task of tasks.filter((t) => t.status === 'open' || t.status === 'in_progress')) {
      await this.detail(task.id).catch(() => undefined);
    }
  }

  detail(taskId: string): Promise<Cached<CountTaskDetail>> {
    return this.networkFirst(`task:${taskId}`, () => this.fetchDetail(taskId), detailSchema);
  }

  /** 작업 목록: 사본을 먼저 내보내고 새로 받습니다(resource의 stream으로 씀). */
  watchList(assigneeId: string): Promise<Signal<ResourceStreamItem<Cached<CountTaskSummary[]>>>> {
    return this.revalidate(
      `list:${assigneeId}`,
      () => this.fetchList(assigneeId),
      listSchema,
      (tasks) => void this.prefetch(tasks),
    );
  }

  /** 작업 상세: 사본을 먼저 내보내고 새로 받습니다(resource의 stream으로 씀). */
  watchDetail(taskId: string): Promise<Signal<ResourceStreamItem<Cached<CountTaskDetail>>>> {
    return this.revalidate(`task:${taskId}`, () => this.fetchDetail(taskId), detailSchema);
  }

  private async fetchList(assigneeId: string): Promise<CountTaskSummary[]> {
    const page = await firstValueFrom(
      this.http.get<{ items: CountTaskSummary[] }>('/api/counts', { params: { assigneeId } }),
    );
    return page.items;
  }

  private fetchDetail(taskId: string): Promise<CountTaskDetail> {
    return firstValueFrom(this.http.get<CountTaskDetail>(`/api/counts/${taskId}`));
  }

  submit(taskId: string, version: number): Promise<CountTask> {
    return firstValueFrom(
      this.http.post<CountTask>(`/api/counts/${taskId}/submit`, null, {
        headers: ifMatch(version),
      }),
    );
  }

  private async networkFirst<T>(
    key: string,
    fetcher: () => Promise<T>,
    schema: () => Promise<Schema<T>>,
  ): Promise<Cached<T>> {
    try {
      return await this.fetchAndKeep(key, fetcher);
    } catch (error) {
      if (toApiError(error).code !== 'NETWORK') throw error;
      const cached = await this.saved(key, schema);
      if (!cached) throw error;
      return { ...cached, fromCache: true };
    }
  }

  /**
   * 사본이 있으면 바로 내보내고(오프라인 안내 없이), 네트워크 응답이 오면 바꿉니다. 네트워크가 끊겼으면 같은 사본에
   * 오프라인 안내를 붙이고, 다른 오류(로그인 만료, 없는 작업 등)는 그대로 알립니다. 사본이 없으면 지금처럼 기다립니다.
   * 저장은 그때의 버전(If-Match)으로 보내므로, 사본이 낡았으면 충돌로 안내됩니다.
   */
  private async revalidate<T>(
    key: string,
    fetcher: () => Promise<T>,
    schema: () => Promise<Schema<T>>,
    onFresh?: (data: T) => void,
  ): Promise<Signal<ResourceStreamItem<Cached<T>>>> {
    const fresh = this.fetchAndKeep(key, fetcher).then((result) => {
      onFresh?.(result.data);
      return result;
    });
    // 사본을 읽는 사이 먼저 실패해도(오프라인이면 바로 실패) 처리하지 않은 거부로 잡히지 않게 합니다.
    void fresh.catch(() => undefined);
    const cached = await this.saved(key, schema);
    if (!cached) {
      try {
        return signal({ value: await fresh });
      } catch (error) {
        const offline = toApiError(error).code === 'NETWORK';
        const late = offline ? await this.saved(key, schema) : undefined;
        return signal(late ? { value: { ...late, fromCache: true } } : { error: asError(error) });
      }
    }
    const stream = signal<ResourceStreamItem<Cached<T>>>({
      value: { ...cached, fromCache: false },
    });
    fresh.then(
      (value) => stream.set({ value }),
      (error: unknown) =>
        stream.set(
          toApiError(error).code === 'NETWORK'
            ? { value: { ...cached, fromCache: true } }
            : { error: asError(error) },
        ),
    );
    return stream;
  }

  private async fetchAndKeep<T>(key: string, fetcher: () => Promise<T>): Promise<Cached<T>> {
    const data = await fetcher();
    const savedAt = new Date().toISOString();
    this.memory.set(key, { data, savedAt });
    void this.cache.set(key, { data, savedAt }).catch(() => undefined);
    return { data, fromCache: false, savedAt };
  }

  /**
   * 기기 사본(이번에 받은 것이 있으면 그것, 없으면 IndexedDB). 사본의 데이터는 키에 맞는 스키마로 확인하고,
   * 깨졌거나 옛 형식이면 없는 것으로 봅니다.
   */
  private async saved<T>(
    key: string,
    schema: () => Promise<Schema<T>>,
  ): Promise<{ data: T; savedAt: string } | undefined> {
    const entry = this.memory.get(key) ?? (await this.cache.get(key).catch(() => undefined));
    if (!entry) return undefined;
    const result = (await schema()).safeParse(entry.data);
    return result.success ? { data: result.data, savedAt: entry.savedAt } : undefined;
  }
}

// 사본 스키마는 첫 화면 묶음에 넣지 않고 따로 받습니다. 한 번 받은 것을 다시 쓰고,
// 저장소를 만들 때 미리 받기 시작해 사본을 먼저 보여 줄 때 스키마를 기다리느라 늦어지지 않게 합니다.
let copies: Promise<typeof import('@sog/domain/copies')> | undefined;
const stores = () => (copies ??= import('@sog/domain/copies'));
const listSchema = () => stores().then((m) => m.countTaskListSchema());
const detailSchema = () => stores().then((m) => m.countTaskDetailSchema());

function asError(error: unknown): Error {
  if (error instanceof Error) return error;
  return new Error(toApiError(error).message, { cause: error });
}
