/**
 * Adaptador IndexedDB (Fase 14 da evolução, decisão D23).
 *
 * Dados grandes (biblioteca, mídia de temas/logo, traduções bíblicas
 * importadas, fila de sync) ganham uma cópia durável no IndexedDB,
 * que tem cota muito maior que o localStorage (~5 MB) e sobrevive a
 * limpeza do armazenamento síncrono. O localStorage continua sendo a
 * leitura imediata do culto (síncrona, sem esperar promessa); o
 * IndexedDB é espelho + restauração, com migração sem perda
 * planejada em lib/offline.ts e executada em lib/repository.ts.
 *
 * Fallback gracioso: navegador sem IndexedDB (ou bloqueado, ex.:
 * modo privado antigo) devolve `false`/vazio e o app segue só com
 * localStorage, declarando o limite no painel — nada quebra.
 */

const DB_NAME = "louvorpro";
const DB_VERSION = 1;
const STORE_NAME = "kv";

export interface IdbEntry {
  /** Valor bruto (mesmo texto JSON guardado no localStorage). */
  value: string;
  /** Epoch ms da gravação neste espelho. */
  savedAt: number;
}

export function isIndexedDbAvailable(): boolean {
  try {
    return typeof window !== "undefined" && "indexedDB" in window;
  } catch {
    return false;
  }
}

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (!isIndexedDbAvailable()) return Promise.resolve(null);
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const request = window.indexedDB.open(DB_NAME, DB_VERSION);
        request.onupgradeneeded = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => resolve(null);
        request.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function runTransaction<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null);
          return;
        }
        try {
          const transaction = db.transaction(STORE_NAME, mode);
          const request = work(transaction.objectStore(STORE_NAME));
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => resolve(null);
          transaction.onerror = () => resolve(null);
          transaction.onabort = () => resolve(null);
        } catch {
          resolve(null);
        }
      }),
  );
}

/** Lê várias chaves de uma vez; ausente/quebrado fica fora do mapa. */
export async function idbGetMany(
  keys: string[],
): Promise<Map<string, IdbEntry>> {
  const entries = new Map<string, IdbEntry>();
  const db = await openDb();
  if (!db) return entries;
  await Promise.all(
    keys.map(async (key) => {
      const raw = await runTransaction<unknown>("readonly", (store) =>
        store.get(key),
      );
      if (
        raw &&
        typeof raw === "object" &&
        typeof (raw as IdbEntry).value === "string" &&
        typeof (raw as IdbEntry).savedAt === "number"
      ) {
        entries.set(key, raw as IdbEntry);
      }
    }),
  );
  return entries;
}

export async function idbSet(key: string, entry: IdbEntry): Promise<boolean> {
  const result = await runTransaction<IDBValidKey>("readwrite", (store) =>
    store.put(entry, key),
  );
  return result !== null;
}

/** Lê uma entrada só (biblioteca de mídia D33); ausente/quebrada = null. */
export async function idbGetEntry(key: string): Promise<IdbEntry | null> {
  const entries = await idbGetMany([key]);
  return entries.get(key) ?? null;
}

export type IdbWriteResult =
  | { ok: true }
  | { ok: false; reason: "indisponivel" | "quota" | "erro" };

/**
 * Grava distinguindo o motivo da falha (D33): biblioteca de mídia
 * precisa dizer a verdade quando o navegador nega espaço, em vez de
 * fingir que guardou. `indisponivel` = sem IndexedDB neste navegador.
 */
export async function idbSetEntryResult(
  key: string,
  entry: IdbEntry,
): Promise<IdbWriteResult> {
  const db = await openDb();
  if (!db) return { ok: false, reason: "indisponivel" };
  return new Promise<IdbWriteResult>((resolve) => {
    try {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const request = transaction.objectStore(STORE_NAME).put(entry, key);
      request.onsuccess = () => resolve({ ok: true });
      const fail = (error: DOMException | null | undefined) =>
        resolve({
          ok: false,
          reason:
            error?.name === "QuotaExceededError" ? "quota" : "erro",
        });
      request.onerror = () => fail(request.error);
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () => fail(transaction.error);
    } catch {
      resolve({ ok: false, reason: "erro" });
    }
  });
}

/** Read/modify/write in one transaction; report success only after commit. */
export async function idbUpdateEntryResult(
  key: string,
  update: (current: IdbEntry | null) => IdbEntry,
): Promise<IdbWriteResult> {
  const db = await openDb();
  if (!db) return { ok: false, reason: "indisponivel" };
  return new Promise<IdbWriteResult>((resolve) => {
    try {
      const transaction = db.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      const get = store.get(key);
      const fail = (error: DOMException | null | undefined) =>
        resolve({ ok: false, reason: error?.name === "QuotaExceededError" ? "quota" : "erro" });
      get.onsuccess = () => {
        try {
          const raw = get.result as IdbEntry | undefined;
          const previous = raw && typeof raw.value === "string" ? raw : null;
          const put = store.put(update(previous), key);
          put.onerror = () => fail(put.error);
        } catch {
          transaction.abort();
        }
      };
      get.onerror = () => fail(get.error);
      transaction.oncomplete = () => resolve({ ok: true });
      transaction.onabort = () => fail(transaction.error);
      transaction.onerror = () => fail(transaction.error);
    } catch {
      resolve({ ok: false, reason: "erro" });
    }
  });
}

export async function idbDelete(key: string): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  await runTransaction<undefined>("readwrite", (store) => store.delete(key));
  return true;
}

// Escrita espelhada com coalescência: digitar na biblioteca grava
// localStorage a cada alteração; o espelho no IndexedDB junta as
// gravações da mesma chave e escreve só a mais recente.
const pendingWrites = new Map<string, IdbEntry | null>();
let flushTimer: number | null = null;

function flushPendingWrites(): void {
  flushTimer = null;
  const writes = [...pendingWrites.entries()];
  pendingWrites.clear();
  for (const [key, entry] of writes) {
    if (entry === null) {
      void idbDelete(key);
    } else {
      void idbSet(key, entry);
    }
  }
}

/** Agenda a cópia espelhada (null = remover do espelho). */
export function scheduleIdbMirror(key: string, entry: IdbEntry | null): void {
  if (!isIndexedDbAvailable()) return;
  pendingWrites.set(key, entry);
  if (flushTimer === null) {
    flushTimer = window.setTimeout(flushPendingWrites, 300);
  }
}

/** Estimativa de uso/cota do navegador, quando ele informa. */
export async function estimateBrowserStorage(): Promise<{
  usageBytes: number | null;
  quotaBytes: number | null;
}> {
  try {
    if (
      typeof navigator !== "undefined" &&
      navigator.storage &&
      typeof navigator.storage.estimate === "function"
    ) {
      const estimate = await navigator.storage.estimate();
      return {
        usageBytes:
          typeof estimate.usage === "number" ? estimate.usage : null,
        quotaBytes:
          typeof estimate.quota === "number" ? estimate.quota : null,
      };
    }
  } catch {
    // Sem estimativa: o painel mostra só o tamanho local calculado.
  }
  return { usageBytes: null, quotaBytes: null };
}
