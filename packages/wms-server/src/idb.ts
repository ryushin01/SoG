/** IndexedDB를 Promise로 감싼 작은 저장소. 같은 출처의 모든 탭이 이 데이터를 함께 씁니다. */
import { parseDoc, type StoreDocs } from './docs';

export const STORES = [
  'meta',
  'users',
  'locations',
  'skus',
  'stocks',
  'movements',
  'counts',
  'countLines',
  'orders',
  'deliveries',
  'returns',
  'packs',
  'transfers',
  'depotStocks',
  'exports',
  'trips',
  'history',
  'activity',
  'idempotency',
] as const;

/** 저장소를 추가하면 올립니다. 올라가면 없는 저장소를 만들고, 서버가 시드 버전을 보고 다시 채웁니다. */
export const DB_VERSION = 8;

export type StoreName = (typeof STORES)[number];

export type WriteOp =
  | { store: StoreName; put: { id: string } }
  | { store: StoreName; delete: string }
  | { store: StoreName; clear: true };

/** IndexedDB 요청을 Promise로. 저장된 값은 any로 오므로 unknown으로 돌려 스키마로 확인하게 합니다. */
function promisify(request: IDBRequest): Promise<unknown> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export class Database {
  private constructor(private readonly db: IDBDatabase) {}

  static open(name: string): Promise<Database> {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(name, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (const store of STORES) {
          if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        // 다른 탭이 지우거나 버전을 올리면 연결을 놓아 줍니다.
        db.onversionchange = () => db.close();
        resolve(new Database(db));
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('IndexedDB가 다른 탭에 막혀 있습니다.'));
    });
  }

  async all<K extends StoreName>(store: K): Promise<StoreDocs[K][]> {
    const tx = this.db.transaction(store, 'readonly');
    const docs = await promisify(tx.objectStore(store).getAll());
    // getAll은 배열을 돌려주지만 값은 unknown이라 문서마다 스키마로 확인합니다.
    return Array.isArray(docs) ? docs.map((doc) => parseDoc(store, doc)) : [];
  }

  async get<K extends StoreName>(store: K, id: string): Promise<StoreDocs[K] | undefined> {
    const tx = this.db.transaction(store, 'readonly');
    const doc = await promisify(tx.objectStore(store).get(id));
    return doc === undefined ? undefined : parseDoc(store, doc);
  }

  /** 한 트랜잭션에서 여러 문서를 읽습니다. */
  async getMany<K extends StoreName>(store: K, ids: readonly string[]): Promise<StoreDocs[K][]> {
    if (ids.length === 0) return [];
    const objects = this.db.transaction(store, 'readonly').objectStore(store);
    const found = await Promise.all([...new Set(ids)].map((id) => promisify(objects.get(id))));
    // 없는 ID(undefined)는 빼고 나머지를 확인합니다.
    return found.filter((value) => value !== undefined).map((doc) => parseDoc(store, doc));
  }

  /** 여러 저장소의 쓰기를 한 트랜잭션으로 처리합니다. 하나라도 실패하면 모두 되돌립니다. */
  write(ops: WriteOp[]): Promise<void> {
    if (ops.length === 0) return Promise.resolve();
    const names = [...new Set(ops.map((op) => op.store))];
    const tx = this.db.transaction(names, 'readwrite');
    for (const op of ops) {
      const store = tx.objectStore(op.store);
      if ('put' in op) store.put(op.put);
      else if ('delete' in op) store.delete(op.delete);
      else store.clear();
    }
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('트랜잭션이 중단되었습니다.'));
    });
  }

  /** 기록 시각(at)이 before보다 이른 문서를 한 트랜잭션에서 지우고 지운 수를 돌려줍니다. */
  deleteOlderThan(store: StoreName, before: string): Promise<number> {
    const tx = this.db.transaction(store, 'readwrite');
    const cursor = tx.objectStore(store).openCursor();
    let deleted = 0;
    cursor.onsuccess = () => {
      const current = cursor.result;
      if (!current) return;
      // 커서 값은 저장된 문서(any)라 unknown으로 받아 시각 칸만 꺼냅니다.
      const value: unknown = current.value;
      const at =
        typeof value === 'object' && value !== null && 'at' in value ? value.at : undefined;
      if (typeof at === 'string' && at < before) {
        current.delete();
        deleted++;
      }
      current.continue();
    };
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve(deleted);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('트랜잭션이 중단되었습니다.'));
    });
  }

  close(): void {
    this.db.close();
  }
}
