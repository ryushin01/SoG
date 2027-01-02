import { inject, Injectable } from '@angular/core';
import type { Schema } from '@sog/domain';
import { toApiError } from '@sog/wms-client';
import { KeyValueStore } from '../lib/kv';
import { LOCAL_DB_NAME } from '../lib/local-db';

/** 받은 내용. 네트워크가 안 되면 기기에 남은 사본을 씁니다. */
export interface LocalCopy<T> {
  data: T;
  /** 네트워크가 안 돼 기기에 남은 사본을 보여 주는지 */
  fromCache: boolean;
  savedAt: string;
}

interface CacheEntry {
  data: unknown;
  savedAt: string;
}

/** 서버에서 받은 것을 기기에 남겨 두고, 연결이 끊기면 그 사본을 줍니다. */
@Injectable({ providedIn: 'root' })
export class LocalCopies {
  private readonly cache = new KeyValueStore<CacheEntry>(inject(LOCAL_DB_NAME), 'cache', () =>
    import('@sog/domain/copies').then((m) => m.cacheEntrySchema()),
  );

  async networkFirst<T>(
    key: string,
    fetcher: () => Promise<T>,
    schema: () => Promise<Schema<T>>,
  ): Promise<LocalCopy<T>> {
    try {
      const data = await fetcher();
      const savedAt = new Date().toISOString();
      void this.write(key, data, savedAt);
      return { data, fromCache: false, savedAt };
    } catch (error) {
      if (toApiError(error).code !== 'NETWORK') throw error;
      const saved = await this.read(key, schema);
      if (!saved) throw error;
      return { ...saved, fromCache: true };
    }
  }

  /** 사본의 데이터는 키에 맞는 스키마로 확인합니다. 깨졌거나 옛 형식이면 없는 것으로 봅니다. */
  async read<T>(
    key: string,
    schema: () => Promise<Schema<T>>,
  ): Promise<{ data: T; savedAt: string } | undefined> {
    const cached = await this.cache.get(key).catch(() => undefined);
    if (!cached) return undefined;
    const result = (await schema()).safeParse(cached.data);
    return result.success ? { data: result.data, savedAt: cached.savedAt } : undefined;
  }

  async write(key: string, data: unknown, savedAt = new Date().toISOString()): Promise<void> {
    await this.cache.set(key, { data, savedAt }).catch(() => undefined);
  }

  async drop(key: string): Promise<void> {
    await this.cache.delete(key).catch(() => undefined);
  }
}
