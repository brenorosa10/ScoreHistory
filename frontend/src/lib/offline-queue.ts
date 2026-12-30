import type { MatchPayload } from "@/lib/api";

const DB_NAME = "scorehistory";
const DB_VERSION = 1;
const OUTBOX = "match-outbox";
const KV = "kv";

export type QueuedMatch = {
  clientRequestId: string;
  payload: MatchPayload;
  createdAt: string;
};

const listeners = new Set<() => void>();

export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) {
    listener();
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(OUTBOX)) {
        db.createObjectStore(OUTBOX, { keyPath: "clientRequestId" });
      }
      if (!db.objectStoreNames.contains(KV)) {
        db.createObjectStore(KV);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function enqueueMatch(payload: MatchPayload): Promise<void> {
  const clientRequestId = payload.clientRequestId;
  if (!clientRequestId) {
    throw new Error("Partida offline sem chave de idempotência.");
  }

  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readwrite");
  const existing = await requestToPromise(
    tx.objectStore(OUTBOX).get(clientRequestId) as IDBRequest<QueuedMatch | undefined>,
  );
  if (!existing) {
    tx.objectStore(OUTBOX).put({
      clientRequestId,
      payload,
      createdAt: new Date().toISOString(),
    } satisfies QueuedMatch);
  }
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notify();
}

export async function removeQueuedMatch(clientRequestId: string): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readwrite");
  tx.objectStore(OUTBOX).delete(clientRequestId);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  notify();
}

export async function listQueuedMatches(): Promise<QueuedMatch[]> {
  const db = await openDb();
  const tx = db.transaction(OUTBOX, "readonly");
  const items = await requestToPromise(tx.objectStore(OUTBOX).getAll() as IDBRequest<QueuedMatch[]>);
  db.close();
  return items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function clearOfflineCache(): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction([OUTBOX, KV], "readwrite");
    tx.objectStore(OUTBOX).clear();
    tx.objectStore(KV).clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notify();
  } catch {
    // IndexedDB indisponível: o token já foi removido.
  }
}

export async function kvGet<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  const tx = db.transaction(KV, "readonly");
  const value = await requestToPromise(tx.objectStore(KV).get(key) as IDBRequest<T | undefined>);
  db.close();
  return value;
}

export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(KV, "readwrite");
  tx.objectStore(KV).put(value, key);
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function flushMatchQueue(
  send: (payload: MatchPayload) => Promise<unknown>,
): Promise<number> {
  const queued = await listQueuedMatches();
  let sent = 0;
  for (const item of queued) {
    try {
      await send(item.payload);
      await removeQueuedMatch(item.clientRequestId);
      sent += 1;
    } catch (error) {
      if (error instanceof TypeError) {
        break;
      }
      const status = error instanceof Error && "status" in error ? Number((error as { status: number }).status) : 0;
      if (status >= 400 && status < 500 && status !== 429) {
        await removeQueuedMatch(item.clientRequestId);
      }
      break;
    }
  }
  return sent;
}
