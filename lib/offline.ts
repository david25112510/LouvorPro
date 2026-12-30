import type { ServicePlan, Settings, Song, SyncMeta, SyncSettings } from "./types";
import type { SyncSnapshot } from "./sync";

/**
 * Núcleo puro do offline-first e da sincronização profissional
 * (Fase 14 da evolução, decisão D23).
 *
 * Princípio: o Wi-Fi da igreja cai no meio do culto e nada pode parar
 * nem se perder. Biblioteca, plano, Bíblia, temas, projeção em todas
 * as saídas, retorno, transmissão local e controle na mesma máquina
 * funcionam sem nenhuma rede; a nuvem é sincronização, não requisito.
 *
 * Este módulo concentra a lógica testável sem navegador/servidor:
 * - fila de operações persistida, com ordem, idempotência (id único
 *   por operação — reenvio não duplica) e retry com backoff
 *   exponencial com teto;
 * - detecção de edição simultânea item a item contra a base comum da
 *   última sincronização (impressões digitais de conteúdo) e
 *   mesclagem segura — conflito nunca sobrescreve silenciosamente;
 * - estado de conexão honesto (online × offline × servidor
 *   inacessível × nuvem desligada × sem conta);
 * - modo culto: trava atualização do app e avisos intrusivos durante
 *   o uso ao vivo;
 * - atualização segura do PWA (banner discreto, nunca reload forçado)
 *   e limpeza de caches antigos sem apagar dados do usuário;
 * - plano de migração de armazenamento localStorage → IndexedDB sem
 *   perda (a execução mora em lib/repository.ts + lib/platform/idb.ts).
 *
 * A estratégia antiga "última escrita vence" sobre o estado inteiro
 * (lib/sync.ts, decisão D6) continua como reserva para cliente
 * antigo sem metadados; com metadados, a mesclagem é item a item.
 */

// ---- PWA: cache versionado e atualização segura ----

/**
 * Nome do cache atual do service worker. `public/sw.js` usa o mesmo
 * valor (não pode importar daqui); um teste confere os dois lados.
 * Trocar a versão aqui + no sw.js faz o navegador baixar a nova
 * versão em segundo plano — ela só assume com confirmação do usuário
 * (ou na próxima abertura fora do culto), nunca no meio do culto.
 */
export const APP_CACHE_NAME = "louvorpro-v11";
export const APP_CACHE_PREFIX = "louvorpro-";

/** Rotas do app que precisam abrir sem rede (shell do PWA). */
export const APP_SHELL_URLS = [
  "/",
  "/projecao",
  "/projecao/palco",
  "/projecao/transmissao",
  "/projecao/celular",
  "/remoto",
  "/plano/imprimir",
  "/manifest.webmanifest",
  "/icons/icon.svg",
  "/icons/icon-maskable.svg",
  "/brand/simbolo.svg",
] as const;

/**
 * URLs para "Preparar para offline" (preparo antes do culto): shell
 * completo + os 66 livros da Bíblia Livre embutida. Temas, logo e
 * traduções importadas já moram no armazenamento local; o que falta
 * baixar é isto. Sem duplicados, ordem estável.
 */
export function buildOfflinePrecacheUrls(bookCodes: string[]): string[] {
  const urls = new Set<string>(APP_SHELL_URLS);
  for (const code of bookCodes) {
    const clean = code.trim().toLowerCase();
    if (/^[a-z0-9]{2,4}$/.test(clean)) urls.add(`/biblia/${clean}.json`);
  }
  return [...urls];
}

/**
 * Limpeza segura de caches: só caches antigos do próprio LouvorPro.
 * Nunca apaga o cache atual, caches de outros apps, nem dados do
 * usuário (localStorage/IndexedDB não são caches do service worker).
 */
export function shouldDeleteCache(
  cacheName: string,
  currentCache: string = APP_CACHE_NAME,
): boolean {
  return cacheName.startsWith(APP_CACHE_PREFIX) && cacheName !== currentCache;
}

export function cachesToDelete(
  cacheNames: string[],
  currentCache: string = APP_CACHE_NAME,
): string[] {
  return cacheNames.filter((name) => shouldDeleteCache(name, currentCache));
}

/**
 * O service worker nunca cacheia a API (conta/sync são sempre rede)
 * nem a página pública da letra no celular (D31: o endereço carrega
 * a sala da igreja e a letra é sempre rede — cache aqui guardaria
 * o token e mostraria letra velha).
 */
export function isCacheablePath(pathname: string): boolean {
  return !pathname.startsWith("/api/") && pathname !== "/acompanhar";
}

/**
 * Regra única do que pode entrar no cache (Fases 17 + 18): nunca
 * API, nunca URL com token/código (link de e-mail/convite guardaria
 * o segredo no Cache Storage), nunca origem externa. O public/sw.js
 * espelha esta regra (não pode importar daqui); teste confere os
 * dois lados por leitura do arquivo.
 */
export function shouldCacheUrl(url: URL, ownOrigin: string): boolean {
  if (url.origin !== ownOrigin) return false;
  if (!isCacheablePath(url.pathname)) return false;
  if (url.searchParams.has("token") || url.searchParams.has("codigo")) {
    return false;
  }
  return true;
}

/**
 * Extrai os arquivos estáticos (/_next/static/…) referenciados pelo
 * HTML do shell (Fase 18): o preparo offline guarda também os
 * pedaços de código das rotas (operador, projeção, remoto), não só
 * o HTML — sem isso, abrir offline depois de atualizar o app podia
 * pedir um chunk que nunca foi baixado. Só caminhos próprios e
 * estáticos; nada de API/token.
 */
export function extractStaticAssetUrls(html: string): string[] {
  const urls = new Set<string>();
  const pattern = /\/_next\/static\/[A-Za-z0-9._~%/-]+\.(?:js|css|woff2?)/g;
  for (const match of html.matchAll(pattern)) {
    urls.add(match[0]);
  }
  return [...urls].sort();
}

export type UpdateAction =
  | "nada"
  | "mostrar-banner"
  | "indicador-discreto"
  | "aplicar";

/**
 * Atualização do app sem quebrar o culto: versão nova detectada vira
 * banner discreto ("atualizar quando puder"); em modo culto, só um
 * indicador discreto no painel; aplicar (recarregar) só com
 * confirmação explícita do usuário — nunca reload forçado.
 */
export function decideUpdateAction(input: {
  updateAvailable: boolean;
  serviceMode: boolean;
  userConfirmed: boolean;
  dismissed?: boolean;
}): UpdateAction {
  if (!input.updateAvailable) return "nada";
  if (input.userConfirmed) return "aplicar";
  if (input.serviceMode) return "indicador-discreto";
  if (input.dismissed) return "indicador-discreto";
  return "mostrar-banner";
}

// ---- Preferência de sincronização (Settings.sync) ----

export function defaultSyncSettings(): SyncSettings {
  return { autoSync: true, historyLimit: 50 };
}

/** Saneia `Settings.sync` campo a campo; ausente/quebrado = padrão. */
export function normalizeSyncSettings(
  value: unknown,
  defaults: SyncSettings = defaultSyncSettings(),
): SyncSettings {
  const raw =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};
  const historyLimit =
    typeof raw.historyLimit === "number" && Number.isFinite(raw.historyLimit)
      ? Math.min(200, Math.max(10, Math.round(raw.historyLimit)))
      : defaults.historyLimit;
  return {
    autoSync:
      typeof raw.autoSync === "boolean" ? raw.autoSync : defaults.autoSync,
    historyLimit,
  };
}

// ---- Impressões digitais e metadados de sync ----

/**
 * Hash de conteúdo estável (FNV-1a 32 bits, hex). Não é criptografia:
 * serve para saber se um item mudou desde a base comum, sem guardar
 * uma cópia inteira do snapshot antigo.
 */
export function hashContent(value: unknown): string {
  const text = typeof value === "string" ? value : JSON.stringify(value) ?? "";
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export const SETTINGS_FINGERPRINT_KEY = "settings";
export const ACTIVE_SERVICE_FINGERPRINT_KEY = "activeService";
export const songFingerprintKey = (id: string) => `song:${id}`;
export const serviceFingerprintKey = (id: string) => `service:${id}`;

/** Impressão digital de cada item sincronizável do snapshot. */
export function itemFingerprints(
  snapshot: Pick<SyncSnapshot, "songs" | "services" | "settings" | "activeServiceId">,
): Record<string, string> {
  const fingerprints: Record<string, string> = {};
  for (const song of snapshot.songs) {
    fingerprints[songFingerprintKey(song.id)] = hashContent(song);
  }
  for (const service of snapshot.services) {
    fingerprints[serviceFingerprintKey(service.id)] = hashContent(service);
  }
  fingerprints[SETTINGS_FINGERPRINT_KEY] = hashContent(snapshot.settings);
  fingerprints[ACTIVE_SERVICE_FINGERPRINT_KEY] = hashContent(
    snapshot.activeServiceId ?? "",
  );
  return fingerprints;
}

export function createSyncMeta(deviceId: string): SyncMeta {
  return {
    version: 1,
    deviceId,
    lastSyncedAt: null,
    baseUpdatedAt: null,
    baseFingerprints: {},
  };
}

/** Saneia metadados vindos de armazenamento/nuvem; inválido = null. */
export function normalizeSyncMeta(value: unknown): SyncMeta | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return null;
  if (typeof raw.deviceId !== "string" || raw.deviceId.length === 0 || raw.deviceId.length > 120) {
    return null;
  }
  const isoOrNull = (candidate: unknown): string | null =>
    typeof candidate === "string" &&
    candidate.length <= 40 &&
    !Number.isNaN(Date.parse(candidate))
      ? candidate
      : null;
  const fingerprints: Record<string, string> = {};
  if (raw.baseFingerprints && typeof raw.baseFingerprints === "object") {
    for (const [key, hash] of Object.entries(
      raw.baseFingerprints as Record<string, unknown>,
    )) {
      if (
        key.length <= 160 &&
        typeof hash === "string" &&
        /^[0-9a-f]{8}$/.test(hash)
      ) {
        fingerprints[key] = hash;
      }
    }
  }
  return {
    version: 1,
    deviceId: raw.deviceId,
    lastSyncedAt: isoOrNull(raw.lastSyncedAt),
    baseUpdatedAt: isoOrNull(raw.baseUpdatedAt),
    baseFingerprints: fingerprints,
    ...(typeof raw.lastOperationId === "string" &&
    raw.lastOperationId.length <= 160
      ? { lastOperationId: raw.lastOperationId }
      : {}),
    ...(typeof raw.serverVersion === "number" &&
    Number.isFinite(raw.serverVersion) &&
    raw.serverVersion >= 0
      ? { serverVersion: Math.round(raw.serverVersion) }
      : {}),
  };
}

/** Metadados depois de uma sincronização concluída com este snapshot. */
export function metaAfterSync(
  meta: SyncMeta,
  snapshot: SyncSnapshot,
  syncedAt: string,
  operationId?: string,
  serverVersion?: number,
): SyncMeta {
  return {
    ...meta,
    lastSyncedAt: syncedAt,
    baseUpdatedAt: snapshot.updatedAt,
    baseFingerprints: itemFingerprints(snapshot),
    ...(operationId ? { lastOperationId: operationId } : {}),
    ...(serverVersion !== undefined ? { serverVersion } : {}),
  };
}

// ---- Fila de sincronização confiável ----

/**
 * Uma operação da fila: o snapshot inteiro a enviar, com id único.
 * O servidor guarda o último id aplicado por conta — reenviar a
 * mesma operação (retry depois de timeout, por exemplo) confirma
 * sem aplicar de novo nem duplicar dados.
 */
export interface SyncOperation {
  id: string;
  kind: "snapshot";
  /** ISO de quando entrou na fila. */
  enqueuedAt: string;
  /** Tentativas de envio já feitas (0 = nunca tentou). */
  attempts: number;
  /** Epoch ms da próxima tentativa automática; null = pode já. */
  nextAttemptAt: number | null;
  /** Último erro em linguagem simples, quando houve. */
  lastError?: string;
  snapshot: SyncSnapshot;
}

export interface SyncQueueState {
  version: 1;
  operations: SyncOperation[];
}

export function emptySyncQueue(): SyncQueueState {
  return { version: 1, operations: [] };
}

export const BACKOFF_BASE_MS = 2_000;
export const BACKOFF_MAX_MS = 5 * 60_000;

/**
 * Espera entre tentativas: dobra a cada falha, com teto de 5 min.
 * Tentativa 1 → 2s, 2 → 4s, 3 → 8s … sem martelar o servidor nem
 * desistir durante o culto.
 */
export function backoffDelayMs(
  attempt: number,
  baseMs: number = BACKOFF_BASE_MS,
  maxMs: number = BACKOFF_MAX_MS,
): number {
  const safeAttempt = Math.max(1, Math.round(attempt));
  return Math.min(maxMs, baseMs * 2 ** (safeAttempt - 1));
}

export function createSyncOperation(
  snapshot: SyncSnapshot,
  id: string,
  enqueuedAt: string,
): SyncOperation {
  return {
    id,
    kind: "snapshot",
    enqueuedAt,
    attempts: 0,
    nextAttemptAt: null,
    snapshot,
  };
}

/**
 * Enfileira mantendo ordem e idempotência:
 * - mesmo id já na fila = nada muda (reenvio não duplica);
 * - snapshot completo mais novo substitui o conteúdo de uma operação
 *   ainda nunca tentada (ela contém as alterações anteriores — a
 *   fila não cresce com cada tecla digitada offline), mantendo o id
 *   e a posição dela;
 * - operação já tentada fica congelada (pode ter chegado ao servidor;
 *   o id dela é a chave de idempotência) e a alteração nova entra
 *   atrás dela, na ordem.
 */
export function enqueueOperation(
  queue: SyncQueueState,
  operation: SyncOperation,
): SyncQueueState {
  if (queue.operations.some((existing) => existing.id === operation.id)) {
    return queue;
  }
  const operations = [...queue.operations];
  const lastIndex = operations.length - 1;
  const last = operations[lastIndex];
  if (
    last &&
    last.kind === "snapshot" &&
    last.attempts === 0 &&
    Date.parse(operation.snapshot.updatedAt) >=
      Date.parse(last.snapshot.updatedAt)
  ) {
    operations[lastIndex] = { ...last, snapshot: operation.snapshot };
    return { version: 1, operations };
  }
  operations.push(operation);
  return { version: 1, operations };
}

/** Próxima operação que já pode ser tentada (respeita a ordem). */
export function nextDueOperation(
  queue: SyncQueueState,
  nowMs: number,
  force = false,
): SyncOperation | null {
  const first = queue.operations[0];
  if (!first) return null;
  if (force || first.nextAttemptAt === null || first.nextAttemptAt <= nowMs) {
    return first;
  }
  return null;
}

/** Registra uma tentativa que falhou e agenda a próxima com backoff. */
export function markOperationAttempt(
  queue: SyncQueueState,
  operationId: string,
  nowMs: number,
  errorMessage?: string,
): SyncQueueState {
  return {
    version: 1,
    operations: queue.operations.map((operation) => {
      if (operation.id !== operationId) return operation;
      const attempts = operation.attempts + 1;
      return {
        ...operation,
        attempts,
        nextAttemptAt: nowMs + backoffDelayMs(attempts),
        ...(errorMessage ? { lastError: errorMessage } : {}),
      };
    }),
  };
}

/** Servidor confirmou: a operação sai da fila. */
export function ackOperation(
  queue: SyncQueueState,
  operationId: string,
): SyncQueueState {
  return {
    version: 1,
    operations: queue.operations.filter(
      (operation) => operation.id !== operationId,
    ),
  };
}

export interface PendingSummary {
  count: number;
  /** ISO da alteração pendente mais antiga; null = nada pendente. */
  oldestEnqueuedAt: string | null;
  /** Epoch ms da próxima tentativa automática; null = pode já/nada. */
  nextAttemptAt: number | null;
  totalAttempts: number;
}

export function pendingSummary(queue: SyncQueueState): PendingSummary {
  const first = queue.operations[0];
  return {
    count: queue.operations.length,
    oldestEnqueuedAt: first?.enqueuedAt ?? null,
    nextAttemptAt: first?.nextAttemptAt ?? null,
    totalAttempts: queue.operations.reduce(
      (total, operation) => total + operation.attempts,
      0,
    ),
  };
}

/** "há 5 min", "há 2 h", "agora há pouco" — para o painel do operador. */
export function describeSince(iso: string | null, nowMs: number): string {
  if (!iso) return "nunca";
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return "nunca";
  const diffMs = Math.max(0, nowMs - at);
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "agora há pouco";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "há 1 h" : `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

/** Resumo das pendências em pt-BR simples para o painel. */
export function describePending(
  queue: SyncQueueState,
  nowMs: number,
): string {
  const summary = pendingSummary(queue);
  if (summary.count === 0) return "Nada pendente de sincronização.";
  const noun =
    summary.count === 1
      ? "1 alteração aguardando envio"
      : `${summary.count} alterações aguardando envio`;
  return `${noun} (desde ${describeSince(summary.oldestEnqueuedAt, nowMs).replace(/^há /, "")} atrás).`.replace(
    "(desde agora há pouco atrás)",
    "(de agora há pouco)",
  );
}

/**
 * Lê a fila gravada, migrando o formato antigo sem perda: antes da
 * Fase 14 a fila era só o snapshot pendente (objeto com `songs`);
 * ele vira uma operação com id derivado do `updatedAt` (estável —
 * reabrir o navegador não cria operação duplicada). Os snapshots são
 * saneados por quem chama (lib/schemas.ts na borda do repositório).
 */
export function parseSyncQueue(value: unknown): SyncQueueState {
  if (!value || typeof value !== "object") return emptySyncQueue();
  const raw = value as Record<string, unknown>;
  if (Array.isArray(raw.songs) && typeof raw.updatedAt === "string") {
    return {
      version: 1,
      operations: [
        createSyncOperation(
          value as SyncSnapshot,
          `legado-${hashContent(raw.updatedAt)}`,
          raw.updatedAt,
        ),
      ],
    };
  }
  if (!Array.isArray(raw.operations)) return emptySyncQueue();
  const operations: SyncOperation[] = [];
  const seen = new Set<string>();
  for (const item of raw.operations) {
    if (!item || typeof item !== "object") continue;
    const candidate = item as Record<string, unknown>;
    const snapshot = candidate.snapshot as Record<string, unknown> | null;
    if (
      typeof candidate.id !== "string" ||
      candidate.id.length === 0 ||
      candidate.id.length > 160 ||
      seen.has(candidate.id) ||
      !snapshot ||
      typeof snapshot !== "object" ||
      !Array.isArray(snapshot.songs)
    ) {
      continue;
    }
    seen.add(candidate.id);
    operations.push({
      id: candidate.id,
      kind: "snapshot",
      enqueuedAt:
        typeof candidate.enqueuedAt === "string" &&
        !Number.isNaN(Date.parse(candidate.enqueuedAt))
          ? candidate.enqueuedAt
          : new Date(0).toISOString(),
      attempts:
        typeof candidate.attempts === "number" &&
        Number.isFinite(candidate.attempts)
          ? Math.max(0, Math.round(candidate.attempts))
          : 0,
      nextAttemptAt:
        typeof candidate.nextAttemptAt === "number" &&
        Number.isFinite(candidate.nextAttemptAt)
          ? candidate.nextAttemptAt
          : null,
      ...(typeof candidate.lastError === "string" &&
      candidate.lastError.length <= 300
        ? { lastError: candidate.lastError }
        : {}),
      snapshot: snapshot as unknown as SyncSnapshot,
    });
  }
  return { version: 1, operations };
}

// ---- Histórico de sincronizações e erros ----

export type SyncHistoryKind =
  | "enviado"
  | "recebido"
  | "mesclado"
  | "conflito"
  | "erro"
  | "fila"
  | "atualizacao"
  | "armazenamento";

export interface SyncHistoryEntry {
  id: string;
  /** ISO do registro. */
  at: string;
  kind: SyncHistoryKind;
  /** Mensagem em linguagem simples, para voluntário entender. */
  message: string;
}

const HISTORY_KINDS: SyncHistoryKind[] = [
  "enviado",
  "recebido",
  "mesclado",
  "conflito",
  "erro",
  "fila",
  "atualizacao",
  "armazenamento",
];

/** Acrescenta ao histórico (mais recente primeiro) com teto. */
export function appendHistory(
  history: SyncHistoryEntry[],
  entry: SyncHistoryEntry,
  limit: number,
): SyncHistoryEntry[] {
  const safeLimit = Math.min(200, Math.max(10, Math.round(limit) || 50));
  return [entry, ...history.filter((item) => item.id !== entry.id)].slice(
    0,
    safeLimit,
  );
}

export function parseSyncHistory(value: unknown): SyncHistoryEntry[] {
  if (!Array.isArray(value)) return [];
  const entries: SyncHistoryEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const raw = item as Record<string, unknown>;
    if (
      typeof raw.id !== "string" ||
      typeof raw.at !== "string" ||
      Number.isNaN(Date.parse(raw.at)) ||
      typeof raw.message !== "string" ||
      !HISTORY_KINDS.includes(raw.kind as SyncHistoryKind)
    ) {
      continue;
    }
    entries.push({
      id: raw.id.slice(0, 160),
      at: raw.at,
      kind: raw.kind as SyncHistoryKind,
      message: raw.message.slice(0, 500),
    });
  }
  return entries.slice(0, 200);
}

// ---- Estado de conexão honesto ----

/**
 * - `online`: rede + servidor respondendo;
 * - `offline`: sem rede neste aparelho (Wi-Fi caiu);
 * - `servidor-inacessivel`: há rede, mas o servidor do LouvorPro não
 *   respondeu (caiu, ou a nuvem ainda não foi ligada neste servidor);
 * - `nuvem-desligada`: este servidor não tem banco configurado —
 *   diferente de offline, e não é culpa da internet da igreja;
 * - `sem-conta`: modo local (sem login) — tudo salvo neste aparelho.
 */
export type ConnectionState =
  | "online"
  | "offline"
  | "servidor-inacessivel"
  | "nuvem-desligada"
  | "sem-conta"
  | "desktop-local";

export function resolveConnectionState(input: {
  navigatorOnline: boolean;
  /** O aplicativo instalado funciona localmente mesmo sem internet. */
  desktopLocal?: boolean;
  cloudConfigured: boolean | null;
  loggedIn: boolean;
  /** Última chamada ao servidor deu certo? null = ainda não tentou. */
  serverReachable: boolean | null;
}): ConnectionState {
  if (input.desktopLocal) return "desktop-local";
  if (!input.navigatorOnline) return "offline";
  if (input.cloudConfigured === false) return "nuvem-desligada";
  if (input.serverReachable === false) return "servidor-inacessivel";
  if (!input.loggedIn) return "sem-conta";
  return "online";
}

export const CONNECTION_LABELS: Record<
  ConnectionState,
  { label: string; description: string }
> = {
  online: {
    label: "Online",
    description: "Conectado — as alterações sincronizam com a nuvem.",
  },
  offline: {
    label: "Offline",
    description:
      "Sem internet neste aparelho. O culto continua normalmente; as alterações ficam na fila e sobem ao reconectar.",
  },
  "servidor-inacessivel": {
    label: "Servidor inacessível",
    description:
      "Há internet, mas o servidor do LouvorPro não respondeu. O culto continua; a sincronização tenta de novo sozinha.",
  },
  "nuvem-desligada": {
    label: "Nuvem desligada",
    description:
      "A sincronização na nuvem ainda não foi ligada neste servidor. Não é a internet da igreja: tudo fica salvo neste aparelho.",
  },
  "desktop-local": {
    label: "Neste computador",
    description: "Biblioteca, Bíblia, temas e cultos ficam neste computador. O uso no telão não depende da internet. A sincronização entre computadores é opcional e requer um serviço de nuvem configurado.",
  },
  "sem-conta": {
    label: "Modo local",
    description:
      "Sem conta conectada: tudo fica salvo neste aparelho e funciona offline.",
  },
};

// ---- Modo culto ----

export type NoticeKind =
  | "lembrete-backup"
  | "atualizacao-app"
  | "conflito-sync"
  | "erro-sync"
  | "outra-aba"
  | "importar-local"
  | "erro-armazenamento"
  | "projecao-caiu";

/**
 * Modo culto trava avisos intrusivos durante o uso ao vivo: nada de
 * banner de atualização, pedido de resolução de conflito ou aviso de
 * outra aba no meio da música — fica só o indicador discreto no
 * painel, e o pedido aparece ao sair do modo culto. Erro de
 * armazenamento (risco de perder alteração) e projeção caída
 * continuam visíveis: são do culto, não distração.
 */
export function shouldShowNotice(
  kind: NoticeKind,
  serviceMode: boolean,
): boolean {
  if (!serviceMode) return true;
  return kind === "erro-armazenamento" || kind === "projecao-caiu";
}

// ---- Conflitos: detecção e resolução item a item ----

export type ConflictKind = "song" | "service" | "settings" | "activeService";
export type ConflictChoice = "local" | "remote" | "merge";

export interface ConflictItem {
  /** Chave estável: `song:<id>`, `service:<id>`, `settings`, `activeService`. */
  key: string;
  kind: ConflictKind;
  id?: string;
  /** Nome legível em pt-BR (título da música, nome do culto…). */
  label: string;
  localUpdatedAt?: string;
  remoteUpdatedAt?: string;
  /** Excluído deste lado (e alterado do outro). */
  localDeleted: boolean;
  remoteDeleted: boolean;
}

interface ItemSides<T> {
  key: string;
  kind: ConflictKind;
  id?: string;
  label: string;
  base?: T;
  local?: T;
  remote?: T;
  baseHash?: string;
  localHash?: string;
  remoteHash?: string;
  localUpdatedAt?: string;
  remoteUpdatedAt?: string;
}

function collectSides(
  base: SyncSnapshot | null,
  local: SyncSnapshot,
  remote: SyncSnapshot,
): ItemSides<Song | ServicePlan | Settings | string>[] {
  const sides: ItemSides<Song | ServicePlan | Settings | string>[] = [];
  const collect = <T extends { id: string; updatedAt: string }>(
    kind: "song" | "service",
    baseItems: T[],
    localItems: T[],
    remoteItems: T[],
    labelOf: (item: T) => string,
  ) => {
    const ids = new Set<string>([
      ...baseItems.map((item) => item.id),
      ...localItems.map((item) => item.id),
      ...remoteItems.map((item) => item.id),
    ]);
    for (const id of ids) {
      const baseItem = baseItems.find((item) => item.id === id);
      const localItem = localItems.find((item) => item.id === id);
      const remoteItem = remoteItems.find((item) => item.id === id);
      sides.push({
        key: kind === "song" ? songFingerprintKey(id) : serviceFingerprintKey(id),
        kind,
        id,
        label: labelOf(localItem ?? remoteItem ?? baseItem!),
        base: baseItem as Song | ServicePlan | undefined,
        local: localItem as Song | ServicePlan | undefined,
        remote: remoteItem as Song | ServicePlan | undefined,
        baseHash: baseItem ? hashContent(baseItem) : undefined,
        localHash: localItem ? hashContent(localItem) : undefined,
        remoteHash: remoteItem ? hashContent(remoteItem) : undefined,
        localUpdatedAt: localItem?.updatedAt,
        remoteUpdatedAt: remoteItem?.updatedAt,
      });
    }
  };
  collect(
    "song",
    base?.songs ?? [],
    local.songs,
    remote.songs,
    (song) => `Música “${song.title}”`,
  );
  collect(
    "service",
    base?.services ?? [],
    local.services,
    remote.services,
    (service) => `Culto “${service.name}”`,
  );
  sides.push({
    key: SETTINGS_FINGERPRINT_KEY,
    kind: "settings",
    label: "Preferências do app (tema, saídas, Bíblia…)",
    base: base?.settings,
    local: local.settings,
    remote: remote.settings,
    baseHash: base ? hashContent(base.settings) : undefined,
    localHash: hashContent(local.settings),
    remoteHash: hashContent(remote.settings),
  });
  sides.push({
    key: ACTIVE_SERVICE_FINGERPRINT_KEY,
    kind: "activeService",
    label: "Culto ativo selecionado",
    base: base?.activeServiceId ?? undefined,
    local: local.activeServiceId ?? undefined,
    remote: remote.activeServiceId ?? undefined,
    baseHash: base ? hashContent(base.activeServiceId ?? "") : undefined,
    localHash: hashContent(local.activeServiceId ?? ""),
    remoteHash: hashContent(remote.activeServiceId ?? ""),
  });
  return sides;
}

function isConflict(side: ItemSides<unknown>, hasBase: boolean): boolean {
  if (side.localHash === side.remoteHash) return false;
  if (!hasBase) {
    // Sem base comum (primeira sincronização/cliente antigo): item que
    // só existe de um lado é acréscimo, não conflito; item diferente
    // dos dois lados pede decisão — nunca sobrescreve em silêncio.
    return side.localHash !== undefined && side.remoteHash !== undefined;
  }
  const localChanged = side.localHash !== side.baseHash;
  const remoteChanged = side.remoteHash !== side.baseHash;
  return localChanged && remoteChanged;
}

/**
 * Itens editados dos dois lados desde a base comum (dois aparelhos ou
 * duas abas). Músicas diferentes editadas de cada lado NÃO são
 * conflito: mesclam sozinhas.
 */
export function detectConflicts(
  base: SyncSnapshot | null,
  local: SyncSnapshot,
  remote: SyncSnapshot,
): ConflictItem[] {
  return collectSides(base, local, remote)
    .filter((side) => isConflict(side, base !== null))
    .map((side) => ({
      key: side.key,
      kind: side.kind,
      ...(side.id ? { id: side.id } : {}),
      label: side.label,
      ...(side.localUpdatedAt
        ? { localUpdatedAt: side.localUpdatedAt }
        : {}),
      ...(side.remoteUpdatedAt
        ? { remoteUpdatedAt: side.remoteUpdatedAt }
        : {}),
      localDeleted: side.local === undefined,
      remoteDeleted: side.remote === undefined,
    }));
}

export interface MergeResult {
  snapshot: SyncSnapshot;
  /** Conflitos ainda sem escolha (o snapshot mantém a versão local). */
  conflicts: ConflictItem[];
  /** Chaves mescladas automaticamente sem conflito. */
  autoMergedKeys: string[];
}

function pickSide<T>(
  side: ItemSides<T>,
  hasBase: boolean,
  choice: ConflictChoice | undefined,
): { value: T | undefined; conflict: boolean; autoMerged: boolean } {
  if (side.localHash === side.remoteHash) {
    return { value: side.local, conflict: false, autoMerged: false };
  }
  if (!isConflict(side, hasBase)) {
    if (!hasBase) {
      // Acréscimo de um lado só: entra na mesclagem.
      return {
        value: side.local ?? side.remote,
        conflict: false,
        autoMerged: true,
      };
    }
    const localChanged = side.localHash !== side.baseHash;
    return {
      value: localChanged ? side.local : side.remote,
      conflict: false,
      autoMerged: true,
    };
  }
  if (!choice) {
    // Sem escolha do operador, mantém a versão local e sinaliza:
    // nunca sobrescrever silenciosamente.
    return { value: side.local, conflict: true, autoMerged: false };
  }
  if (choice === "local") {
    return { value: side.local, conflict: false, autoMerged: false };
  }
  if (choice === "remote") {
    return { value: side.remote, conflict: false, autoMerged: false };
  }
  // "Mesclar" num item conflitante: fica a edição mais recente do
  // item (escolha explícita do operador, explicada na interface).
  // Preferências/culto ativo não têm timestamp próprio: mantém local.
  const localTime = side.localUpdatedAt
    ? Date.parse(side.localUpdatedAt)
    : Number.NaN;
  const remoteTime = side.remoteUpdatedAt
    ? Date.parse(side.remoteUpdatedAt)
    : Number.NaN;
  if (!Number.isNaN(localTime) && !Number.isNaN(remoteTime)) {
    return {
      value: remoteTime > localTime ? side.remote : side.local,
      conflict: false,
      autoMerged: false,
    };
  }
  return { value: side.local, conflict: false, autoMerged: false };
}

/**
 * Mescla local × remoto contra a base comum, item a item. O que só
 * mudou de um lado entra sozinho; o que mudou dos dois lados vira
 * conflito para o operador escolher (manter minha versão / usar a
 * outra / mesclar). A ordem local é preservada; itens novos do outro
 * lado entram no fim. Quem chama deriva o setlist do culto ativo.
 */
export function mergeSnapshots(
  base: SyncSnapshot | null,
  local: SyncSnapshot,
  remote: SyncSnapshot,
  choices: Record<string, ConflictChoice> = {},
  mergedAt?: string,
): MergeResult {
  const sides = collectSides(base, local, remote);
  const conflicts: ConflictItem[] = [];
  const autoMergedKeys: string[] = [];
  const picked = new Map<string, unknown>();
  for (const side of sides) {
    const result = pickSide(side, base !== null, choices[side.key]);
    picked.set(side.key, result.value);
    if (result.autoMerged) autoMergedKeys.push(side.key);
    if (result.conflict) {
      conflicts.push({
        key: side.key,
        kind: side.kind,
        ...(side.id ? { id: side.id } : {}),
        label: side.label,
        ...(side.localUpdatedAt
          ? { localUpdatedAt: side.localUpdatedAt }
          : {}),
        ...(side.remoteUpdatedAt
          ? { remoteUpdatedAt: side.remoteUpdatedAt }
          : {}),
        localDeleted: side.local === undefined,
        remoteDeleted: side.remote === undefined,
      });
    }
  }
  const orderOf = <T extends { id: string }>(
    localItems: T[],
    remoteItems: T[],
    kind: "song" | "service",
  ): T[] => {
    const ordered: T[] = [];
    const seen = new Set<string>();
    for (const item of [...localItems, ...remoteItems]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      const key =
        kind === "song" ? songFingerprintKey(item.id) : serviceFingerprintKey(item.id);
      const value = picked.get(key) as T | undefined;
      if (value) ordered.push(value);
    }
    return ordered;
  };
  const updatedAt =
    mergedAt ??
    (Date.parse(local.updatedAt) >= Date.parse(remote.updatedAt)
      ? local.updatedAt
      : remote.updatedAt);
  return {
    snapshot: {
      songs: orderOf(local.songs, remote.songs, "song"),
      services: orderOf(local.services, remote.services, "service"),
      settings:
        (picked.get(SETTINGS_FINGERPRINT_KEY) as Settings | undefined) ??
        local.settings,
      activeServiceId:
        (picked.get(ACTIVE_SERVICE_FINGERPRINT_KEY) as string | undefined) ??
        null,
      // Espelho legado: quem chama deriva do culto ativo mesclado.
      setlist: local.setlist,
      updatedAt,
    },
    conflicts,
    autoMergedKeys,
  };
}

/** Texto do conflito em pt-BR simples, para a tela de resolução. */
export function describeConflict(
  conflict: ConflictItem,
  otherSideLabel = "no outro aparelho",
): string {
  if (conflict.localDeleted && !conflict.remoteDeleted) {
    return `${conflict.label}: excluído aqui, mas alterado ${otherSideLabel}.`;
  }
  if (conflict.remoteDeleted && !conflict.localDeleted) {
    return `${conflict.label}: alterado aqui, mas excluído ${otherSideLabel}.`;
  }
  return `${conflict.label}: alterado aqui e ${otherSideLabel}.`;
}

// ---- Armazenamento: migração sem perda e uso de espaço ----

export interface StorageEntryInfo {
  key: string;
  /** Valor bruto no localStorage; null = ausente. */
  localValue: string | null;
  /** Epoch ms da última gravação local conhecida; null = desconhecida. */
  localSavedAt: number | null;
  /** Valor bruto no IndexedDB; null = ausente. */
  idbValue: string | null;
  /** Epoch ms da gravação no IndexedDB; null = ausente. */
  idbSavedAt: number | null;
}

export type StorageMigrationAction =
  | "nenhuma"
  | "copiar-para-idb"
  | "restaurar-do-idb"
  | "conflito-local-vence";

export interface StorageMigrationStep {
  key: string;
  action: StorageMigrationAction;
}

/**
 * Plano de migração localStorage → IndexedDB dos dados grandes
 * (biblioteca, mídia de temas/logo, traduções importadas), sem
 * perda:
 * - só existe local → copia para o IndexedDB (local continua valendo);
 * - só existe no IndexedDB (localStorage limpo/cheio) → restaura;
 * - existe nos dois e difere → vence o mais recente conhecido; sem
 *   timestamp local conhecido (dado de versão antiga), o local vence
 *   — é o que o operador está vendo — e o IndexedDB é atualizado;
 * - iguais → nada a fazer.
 * Nenhuma ação apaga dado do usuário.
 */
export function planStorageMigration(
  entries: StorageEntryInfo[],
): StorageMigrationStep[] {
  return entries.map((entry) => {
    const { key, localValue, localSavedAt, idbValue, idbSavedAt } = entry;
    if (localValue === null && idbValue === null) {
      return { key, action: "nenhuma" as const };
    }
    if (localValue !== null && idbValue === null) {
      return { key, action: "copiar-para-idb" as const };
    }
    if (localValue === null && idbValue !== null) {
      return { key, action: "restaurar-do-idb" as const };
    }
    if (localValue === idbValue) {
      return { key, action: "nenhuma" as const };
    }
    if (
      idbSavedAt !== null &&
      localSavedAt !== null &&
      idbSavedAt > localSavedAt
    ) {
      return { key, action: "restaurar-do-idb" as const };
    }
    return { key, action: "conflito-local-vence" as const };
  });
}

/** Bytes aproximados de um texto guardado (UTF-16 no navegador). */
export function storedTextBytes(text: string): number {
  return text.length * 2;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i += 1) {
    value /= 1024;
    unit = units[i];
  }
  const formatted = value >= 100 ? value.toFixed(0) : value.toFixed(1);
  return `${formatted.replace(".", ",")} ${unit}`;
}

export interface StorageUsageSummary {
  /** Uso estimado pelo navegador (navigator.storage); null = sem dado. */
  usageBytes: number | null;
  quotaBytes: number | null;
  /** Percentual da cota usado (0–100); null = sem dado. */
  percent: number | null;
  /** Perto do limite: vale avisar antes de encher no culto. */
  warning: boolean;
  label: string;
}

export function summarizeStorageUsage(input: {
  usageBytes: number | null;
  quotaBytes: number | null;
  localBytes: number;
}): StorageUsageSummary {
  const { usageBytes, quotaBytes, localBytes } = input;
  const percent =
    usageBytes !== null && quotaBytes !== null && quotaBytes > 0
      ? Math.min(100, Math.round((usageBytes / quotaBytes) * 100))
      : null;
  const warning = percent !== null && percent >= 80;
  const label =
    usageBytes !== null && quotaBytes !== null
      ? `${formatBytes(usageBytes)} de ${formatBytes(quotaBytes)} disponíveis neste aparelho (${percent}%).`
      : `Dados do LouvorPro neste aparelho: cerca de ${formatBytes(localBytes)}. O navegador não informou o limite total.`;
  return { usageBytes, quotaBytes, percent, warning, label };
}

// ---- Decisão do servidor ao receber um snapshot ----

export type ServerSyncDecision = "aplicar" | "duplicada" | "conflito";

/**
 * O que o servidor faz com um PUT /api/state (Fase 14):
 * - mesma operação já aplicada → "duplicada": confirma sem reaplicar
 *   (retry depois de timeout não duplica nada);
 * - base desatualizada escrita por outro aparelho → "conflito": nada
 *   é sobrescrito; o cliente mescla/pede decisão ao operador;
 * - cliente antigo sem operação/base → "aplicar" (comportamento
 *   anterior, última escrita vence);
 * - mesmo aparelho com base antiga (outra aba já sincronizou) →
 *   "aplicar": as abas compartilham o armazenamento local.
 */
export function decideServerSync(input: {
  currentOperationId: string | null;
  currentUpdatedAt: string | null;
  currentDeviceId: string | null;
  operationId?: string;
  baseUpdatedAt?: string;
  deviceId?: string;
}): ServerSyncDecision {
  if (
    input.operationId &&
    input.currentOperationId &&
    input.operationId === input.currentOperationId
  ) {
    return "duplicada";
  }
  if (
    input.baseUpdatedAt &&
    input.currentUpdatedAt &&
    input.currentUpdatedAt !== input.baseUpdatedAt &&
    input.deviceId !== input.currentDeviceId
  ) {
    return "conflito";
  }
  return "aplicar";
}

/**
 * Saneamento P0-3 — decisão do servidor v2 (controle otimista por
 * versão, validado atomicamente dentro da transação em
 * lib/server/data.ts):
 * - operação já aplicada (idempotência persistente) → duplicada;
 * - conta sem estado ainda → aplicar (primeira escrita/importação);
 * - base por versão: só aplica se for exatamente a versão atual;
 * - base só por timestamp (cliente anterior): só aplica se for o
 *   `updatedAt` atual;
 * - cliente antigo sem base nenhuma NÃO contorna: com estado
 *   existente, recebe conflito (409) e mescla — nunca sobrescreve
 *   em silêncio.
 */
export function decideServerSyncV2(input: {
  currentVersion: number;
  currentUpdatedAt: string | null;
  operationAlreadyApplied: boolean;
  baseVersion?: number;
  baseUpdatedAt?: string;
}): ServerSyncDecision {
  if (input.operationAlreadyApplied) return "duplicada";
  const hasState = input.currentVersion > 0 || input.currentUpdatedAt !== null;
  if (!hasState) return "aplicar";
  if (input.baseVersion !== undefined) {
    return input.baseVersion === input.currentVersion ? "aplicar" : "conflito";
  }
  if (input.baseUpdatedAt) {
    return input.baseUpdatedAt === input.currentUpdatedAt
      ? "aplicar"
      : "conflito";
  }
  return "conflito";
}

/**
 * Saneamento P0-3 — tombstone barra ressurreição: item excluído na
 * versão V só volta se a base do cliente já conhecia a exclusão
 * (base >= V, recriação/importação explícita).
 */
export function tombstoneBlocks(input: {
  tombstoneVersion: number;
  baseVersion?: number;
}): boolean {
  return input.baseVersion === undefined || input.baseVersion < input.tombstoneVersion;
}

/**
 * Saneamento P1-5 — preparo offline confiável: o resultado só é
 * "pronto" quando TODOS os arquivos obrigatórios foram confirmados
 * individualmente no cache. Falha de um livro/rota aparece nomeada;
 * conteúdo externo (URL de outro host) é identificado e nunca conta
 * como guardado.
 */
export interface PrecacheFileResult {
  url: string;
  ok: boolean;
  error?: string;
}

export interface PrecacheReport {
  /** true só com todos os obrigatórios confirmados no cache. */
  ready: boolean;
  total: number;
  succeeded: number;
  failed: PrecacheFileResult[];
  /** URLs externas identificadas (não guardadas, não contam). */
  external: string[];
}

export function isExternalPrecacheUrl(url: string): boolean {
  return /^https?:\/\//i.test(url) || url.startsWith("//");
}

export function evaluatePrecacheReport(
  requiredUrls: readonly string[],
  results: readonly PrecacheFileResult[],
): PrecacheReport {
  const external = requiredUrls.filter(isExternalPrecacheUrl);
  const required = requiredUrls.filter((url) => !isExternalPrecacheUrl(url));
  const byUrl = new Map(results.map((r) => [r.url, r]));
  const failed: PrecacheFileResult[] = [];
  let succeeded = 0;
  for (const url of required) {
    const result = byUrl.get(url);
    if (result?.ok) succeeded += 1;
    else failed.push(result ?? { url, ok: false, error: "sem confirmação" });
  }
  return {
    ready: required.length > 0 && failed.length === 0,
    total: required.length,
    succeeded,
    failed,
    external,
  };
}

export function describePrecacheReport(report: PrecacheReport): string {
  if (report.ready) {
    return `Pronto para uso offline: ${report.succeeded}/${report.total} arquivos confirmados neste aparelho (app, projeção e Bíblia).`;
  }
  const sample = report.failed
    .slice(0, 3)
    .map((f) => f.url)
    .join(", ");
  return `Preparo offline incompleto: ${report.succeeded}/${report.total} arquivos confirmados; faltaram ${report.failed.length} (${sample}${report.failed.length > 3 ? "…" : ""}). Tente de novo com internet antes do culto — não conte com o offline ainda.`;
}
