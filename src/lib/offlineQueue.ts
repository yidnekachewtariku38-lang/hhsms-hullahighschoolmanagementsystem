import { authFetch } from './firebase.ts';

export type QueueKind = 'attendance' | 'marks';

export interface OfflineMutation {
  id: string; // clientMutationId
  kind: QueueKind;
  payload: unknown;
  createdAt: string;
}

const DB_NAME = 'hhsms_offline_db';
const STORE_NAME = 'sync_queue';
const DB_VERSION = 1;

function openQueueDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueOfflineMutation(kind: QueueKind, payload: unknown): Promise<OfflineMutation> {
  const id = `${kind}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  const item: OfflineMutation = { id, kind, payload, createdAt: new Date().toISOString() };
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve(item);
    tx.onerror = () => reject(tx.error);
  });
}

export async function listOfflineMutations(): Promise<OfflineMutation[]> {
  try {
    const db = await openQueueDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineMutation[]) || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineMutation(id: string): Promise<void> {
  const db = await openQueueDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function flushOfflineQueue(): Promise<{ synced: number; failed: number }> {
  if (!navigator.onLine) return { synced: 0, failed: 0 };
  const items = await listOfflineMutations();
  let synced = 0;
  let failed = 0;

  for (const item of items) {
    try {
      const url = item.kind === 'attendance' ? '/api/attendance/batch' : '/api/academics/marks/batch';
      const res = await authFetch(url, {
        method: 'POST',
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        await removeOfflineMutation(item.id);
        synced++;
      } else if (res.status >= 400 && res.status < 500) {
        // Unrecoverable validation error — remove to prevent infinite retry jam
        await removeOfflineMutation(item.id);
        failed++;
      } else {
        failed++;
      }
    } catch {
      failed++;
    }
  }
  return { synced, failed };
}
