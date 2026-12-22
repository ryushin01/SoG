import type { Schema } from '@sog/domain';

/**
 * 작은 IndexedDB 키-값 저장소. 현장 앱의 보낼함과 오프라인용 작업 사본을 둡니다.
 * 데모 서버의 DB와 따로 두어, 서버 데이터를 초기화해도 보내지 못한 실사 기록은 남습니다.
 * 기기에 남은 값은 외부 입력처럼 다룹니다. 읽을 때 스키마로 확인하고, 깨졌거나 옛 형식이면 없는 것으로 봅니다.
 * 스키마는 첫 화면 묶음을 늘리지 않도록 처음 읽을 때 받습니다(`schema`가 `import()`를 감쌈).
 */
export class KeyValueStore<T> {
  private dbPromise: Promise<IDBDatabase> | null = null;

  constructor(
    private readonly dbName: string,
    private readonly storeName: string,
    private readonly schema: () => Promise<Schema<T>>,
  ) {}

  private db(): Promise<IDBDatabase> {
    this.dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(this.dbName, 1);
      request.onupgradeneeded = () => {
        for (const name of ['outbox', 'cache']) {
          if (!request.result.objectStoreNames.contains(name))
            request.result.createObjectStore(name);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.dbPromise;
  }

  // 저장된 값은 any로 오므로 unknown으로 돌려 스키마로 확인하게 합니다.
  private async run(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => IDBRequest,
  ): Promise<unknown> {
    const db = await this.db();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(this.storeName, mode);
      const request = work(tx.objectStore(this.storeName));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      // 요청 오류 없이 커밋 단계에서 취소되면(예: 저장 공간 초과) onerror가 오지 않습니다.
      tx.onabort = () =>
        reject(tx.error ?? new DOMException('트랜잭션이 취소되었습니다.', 'AbortError'));
    });
  }

  async get(key: string): Promise<T | undefined> {
    const value = await this.run('readonly', (store) => store.get(key));
    if (value === undefined) return undefined;
    const result = (await this.schema()).safeParse(value);
    return result.success ? result.data : undefined;
  }

  async all(): Promise<T[]> {
    const values = await this.run('readonly', (store) => store.getAll());
    if (!Array.isArray(values)) return [];
    const schema = await this.schema();
    // 모양이 맞는 값만 돌려줍니다(깨진 기록 하나 때문에 나머지를 잃지 않게).
    return values.flatMap((value) => {
      const result = schema.safeParse(value);
      return result.success ? [result.data] : [];
    });
  }

  async set(key: string, value: T): Promise<void> {
    await this.run('readwrite', (store) => store.put(value, key));
  }

  async delete(key: string): Promise<void> {
    await this.run('readwrite', (store) => store.delete(key));
  }

  /** 한 트랜잭션으로 removeKey를 지우고 key에 씁니다. 하나라도 실패하면 둘 다 되돌립니다. */
  async replace(removeKey: string, key: string, value: T): Promise<void> {
    await this.run('readwrite', (store) => {
      store.delete(removeKey);
      return store.put(value, key);
    });
  }
}
