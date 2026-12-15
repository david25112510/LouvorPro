"use client";

import { useCallback, useState } from "react";
import { BIBLE_BOOKS } from "@/lib/bible";
import {
  buildOfflinePrecacheUrls,
  describePrecacheReport,
  type SyncHistoryKind,
} from "@/lib/offline";
import {
  clearOldAppCaches,
  precacheForOffline,
} from "@/lib/platform/sw-update";
import { storageUsage } from "@/lib/repository";

/**
 * Preparo offline e uso de armazenamento (extraído do useAppState no
 * saneamento P2-10, sem mudar comportamento): "pronto" só após a
 * confirmação real de todos os arquivos (P1-5).
 */
export interface StorageInfo {
  usageBytes: number | null;
  quotaBytes: number | null;
  localBytes: number;
  indexedDbAvailable: boolean;
}

export function useOfflinePreparation(
  recordHistory: (kind: SyncHistoryKind, message: string, id?: string) => void,
) {
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);

  const refreshStorageInfo = useCallback(async () => {
    setStorageInfo(await storageUsage());
  }, []);

  const prepareOffline = useCallback(async () => {
    const urls = buildOfflinePrecacheUrls(BIBLE_BOOKS.map((book) => book.code));
    const report = await precacheForOffline(urls);
    recordHistory("armazenamento", describePrecacheReport(report));
    void refreshStorageInfo();
    return report.ready;
  }, [recordHistory, refreshStorageInfo]);

  const clearOldCaches = useCallback(async () => {
    const removed = await clearOldAppCaches();
    recordHistory(
      "armazenamento",
      removed > 0
        ? `Caches antigos limpos (${removed}). Seus dados não foram tocados.`
        : "Nenhum cache antigo para limpar. Seus dados não foram tocados.",
    );
    void refreshStorageInfo();
    return removed;
  }, [recordHistory, refreshStorageInfo]);

  return { storageInfo, refreshStorageInfo, prepareOffline, clearOldCaches };
}
