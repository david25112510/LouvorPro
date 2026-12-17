/**
 * Isolamento de armazenamento local por identidade (Saneamento P0-2).
 *
 * Antes, todas as chaves locais eram globais: trocar de conta no
 * mesmo navegador mesclava biblioteca/planos/configurações/fila da
 * conta anterior com a nova. Agora cada contexto tem namespace
 * próprio, derivado de ids imutáveis:
 *
 * - modo local sem autenticação: chaves legadas (`louvorpro.*.v1`) —
 *   são os dados históricos sem dono; continuam sendo o modo local e
 *   NUNCA são mesclados automaticamente numa conta (importação é
 *   explícita, pelo fluxo de oferta já existente);
 * - conta: `louvorpro.ns.v2.u.<userId>.<chave legada>`;
 * - conta + igreja: `louvorpro.ns.v2.u.<userId>.c.<churchId>.<chave>`;
 * - aparelho (id do dispositivo, geometria de janelas, modo de
 *   desempenho, modo culto): chave global, é do computador, não da
 *   conta.
 *
 * Nada é excluído na troca: os dados da conta anterior ficam
 * preservados no namespace dela, isolados, inclusive offline.
 */

export type StorageContext =
  | { kind: "local" }
  | { kind: "user"; userId: string; churchId?: string };

export const LOCAL_CONTEXT: StorageContext = { kind: "local" };

/** Chaves do aparelho (não da conta): nunca ganham namespace. */
export const DEVICE_STORAGE_KEYS: ReadonlySet<string> = new Set([
  "louvorpro.device-id.v1",
  "louvorpro.performance-mode.v1",
  "louvorpro.output-windows.v1",
  "louvorpro.service-mode.v1",
  // Chave de API do Vagalume (D32): credencial pessoal do operador,
  // só neste aparelho — sem namespace de conta, fora de backup/sync.
  "louvorpro.vagalume-api-key.v1",
  // Dono histórico da fila (legado pré-namespace): registro global.
  "louvorpro.sync-owner.v1",
]);

function encodeId(id: string): string {
  return encodeURIComponent(id);
}

/** Identidade estável do contexto (comparação e canal entre abas). */
export function storageContextId(context: StorageContext): string {
  if (context.kind === "local") return "local";
  return context.churchId
    ? `user:${context.userId}:church:${context.churchId}`
    : `user:${context.userId}`;
}

export function sameStorageContext(
  a: StorageContext,
  b: StorageContext,
): boolean {
  return storageContextId(a) === storageContextId(b);
}

/** Chave física no localStorage/IndexedDB para uma chave lógica. */
export function scopedStorageKey(
  baseKey: string,
  context: StorageContext,
): string {
  if (context.kind === "local" || DEVICE_STORAGE_KEYS.has(baseKey)) {
    return baseKey;
  }
  const prefix = context.churchId
    ? `louvorpro.ns.v2.u.${encodeId(context.userId)}.c.${encodeId(context.churchId)}.`
    : `louvorpro.ns.v2.u.${encodeId(context.userId)}.`;
  return `${prefix}${baseKey}`;
}

/** A chave física pertence ao contexto ativo e à chave lógica dada? */
export function isScopedKeyFor(
  physicalKey: string | null,
  baseKey: string,
  context: StorageContext,
): boolean {
  return physicalKey !== null && physicalKey === scopedStorageKey(baseKey, context);
}

/**
 * Plano de troca de conta/contexto (lógica pura, testável): suspender
 * o sync anterior, cancelar requisições em voo, preservar os dados
 * anteriores isolados, limpar o estado ativo, carregar só o novo
 * contexto e reiniciar o sync nele. Nunca mesclar contextos.
 */
export interface ContextSwitchPlan {
  changed: boolean;
  suspendPreviousSync: boolean;
  cancelInFlight: boolean;
  preservePreviousData: boolean;
  loadOnlyNewContext: boolean;
  restartSyncInNewContext: boolean;
  /** Dados legados sem dono só entram por importação explícita. */
  legacyImportExplicitOnly: boolean;
}

export function planContextSwitch(
  previous: StorageContext,
  next: StorageContext,
): ContextSwitchPlan {
  const changed = !sameStorageContext(previous, next);
  return {
    changed,
    suspendPreviousSync: changed,
    cancelInFlight: changed,
    preservePreviousData: true,
    loadOnlyNewContext: changed,
    restartSyncInNewContext: changed && next.kind === "user",
    legacyImportExplicitOnly: true,
  };
}

/**
 * Geração de sessão: resposta atrasada de uma sessão/contexto
 * anterior (sync, reconcile) é descartada se a geração já avançou.
 */
export interface SessionGeneration {
  current: number;
  advance: () => number;
  isCurrent: (generation: number) => boolean;
}

export function createSessionGeneration(): SessionGeneration {
  let current = 0;
  return {
    get current() {
      return current;
    },
    advance() {
      current += 1;
      return current;
    },
    isCurrent(generation: number) {
      return generation === current;
    },
  };
}
