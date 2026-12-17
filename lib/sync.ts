import type { ServicePlan, Settings, Song, SyncMeta } from "./types";

/**
 * Lógica pura de sincronização (Fase 3, evoluída na Fase 14).
 *
 * Estratégia original, simples e declarada: **última escrita vence**
 * sobre o estado inteiro (`resolveSync` abaixo). Ela continua como
 * reserva para cliente antigo sem metadados. Desde a Fase 14
 * (decisão D23), com metadados de sync a mesclagem é item a item
 * contra a base comum (lib/offline.ts): músicas diferentes editadas
 * em dois aparelhos mesclam sozinhas e edição simultânea do mesmo
 * item vira conflito para o operador decidir — nunca sobrescrita
 * silenciosa.
 */

export interface SyncSnapshot {
  songs: Song[];
  setlist: string[];
  settings: Settings;
  /** Fase 6: cultos/modelos/histórico e o culto ativo. */
  services: ServicePlan[];
  activeServiceId: string | null;
  /** Fase 10: snapshot antigo sem dados da Bíblia (preservar locais). */
  bibleAbsent?: boolean;
  /** Fase 11: snapshot antigo sem retorno do palco (preservar o local). */
  stageAbsent?: boolean;
  /** Fase 12: snapshot antigo sem controle remoto (preservar o local). */
  remoteAbsent?: boolean;
  /** Fase 13: snapshot antigo sem transmissão (preservar a local). */
  streamAbsent?: boolean;
  /** Fase 14: snapshot antigo sem offline/sync (preservar o local). */
  syncAbsent?: boolean;
  /** Fase 19: snapshot antigo sem backup/recuperação (preservar o local). */
  backupAbsent?: boolean;
  /** D31: snapshot antigo sem letra no celular (preservar o local). */
  followAbsent?: boolean;
  /**
   * Fase 14: metadados de sincronização (aparelho, base comum,
   * impressões digitais). Opcional: cliente antigo não envia nem lê.
   */
  syncMeta?: SyncMeta;
  /**
   * Fase 14: id único da operação de envio (idempotência — o
   * servidor confirma reenvio sem aplicar de novo).
   */
  syncOperationId?: string;
  /**
   * Fase 14: `updatedAt` da base comum que este aparelho conhece;
   * se o servidor já avançou além dela, responde conflito (409)
   * em vez de sobrescrever a alteração do outro aparelho.
   */
  syncBaseUpdatedAt?: string;
  /**
   * Saneamento P0-3: versão do servidor que este aparelho conhece
   * como base. O servidor valida+incrementa atomicamente; base
   * desatualizada responde 409 sem sobrescrever.
   */
  syncBaseVersion?: number;
  /** Tombstones conhecidos (exclusões) vindos do servidor. */
  tombstones?: { entityType: string; clientId: string; version: number }[];
  /** ISO da última alteração deste snapshot. */
  updatedAt: string;
}

export type SyncDecision = "local" | "remoto" | "igual";

/** Decide qual snapshot vence. Empate de horário = nada a fazer. */
export function resolveSync(
  local: Pick<SyncSnapshot, "updatedAt">,
  remote: Pick<SyncSnapshot, "updatedAt">,
): SyncDecision {
  const localTime = Date.parse(local.updatedAt);
  const remoteTime = Date.parse(remote.updatedAt);
  if (Number.isNaN(localTime) || Number.isNaN(remoteTime)) return "igual";
  if (localTime > remoteTime) return "local";
  if (remoteTime > localTime) return "remoto";
  return "igual";
}

/** Nuvem vazia (conta nova) + dados locais = vale oferecer a importação. */
export function shouldOfferImport(
  local: Pick<SyncSnapshot, "songs">,
  remote: Pick<SyncSnapshot, "songs"> | null,
): boolean {
  return local.songs.length > 0 && (remote === null || remote.songs.length === 0);
}

/**
 * Fila offline: guarda só o snapshot mais recente pendente de envio.
 * Como a estratégia é "última escrita vence" sobre o estado inteiro,
 * snapshots intermediários não precisam ser enviados um a um.
 */
export interface OfflineQueue {
  pending: SyncSnapshot | null;
}

export function enqueueSnapshot(
  queue: OfflineQueue,
  snapshot: SyncSnapshot,
): OfflineQueue {
  if (
    queue.pending &&
    Date.parse(queue.pending.updatedAt) > Date.parse(snapshot.updatedAt)
  ) {
    return queue;
  }
  return { pending: snapshot };
}

export function dequeueSnapshot(queue: OfflineQueue): {
  snapshot: SyncSnapshot | null;
  queue: OfflineQueue;
} {
  return { snapshot: queue.pending, queue: { pending: null } };
}

/**
 * Isolamento por usuário: filtra registros pelo dono. As rotas da API usam
 * sempre `userId` da sessão nas consultas; esta função é a rede de segurança
 * testável da mesma regra para qualquer lista em memória.
 */
export function onlyOwnedBy<T extends { userId: string }>(
  records: T[],
  userId: string,
): T[] {
  return records.filter((record) => record.userId === userId);
}

export function isOwnedBy(
  record: { userId: string } | null | undefined,
  userId: string,
): boolean {
  return Boolean(record) && record!.userId === userId;
}
