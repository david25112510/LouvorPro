import { isActiveSong } from "./library";
import { LOCAL_MEDIA_SCHEME, parseLocalMediaRef } from "./media-library";
import { moveItem, newId } from "./lyrics";
import { parseServices, resolveActiveServiceId } from "./schemas";
import { verifyFileChecksum, withFileChecksum } from "./recovery";
import { pruneSetlist } from "./setlist";
import type {
  PlanItem,
  PlanItemType,
  ServicePlan,
  ServiceType,
  Song,
} from "./types";

/**
 * Lógica pura do plano do culto (Fase 6 da evolução, decisão D15).
 *
 * O culto nomeado é a entidade principal; o setlist antigo vira um
 * culto sem data na migração e continua como espelho legado do culto
 * ativo (ids das músicas, sem repetir) para backup/sync/nuvem antigos.
 * Nada aqui toca navegador, rede ou relógio sem receber o instante —
 * tudo é testável em tests/service-plan.test.ts.
 */

export const SERVICE_TYPE_LABELS: Record<ServiceType, string> = {
  "domingo-manha": "Domingo — manhã",
  "domingo-noite": "Domingo — noite",
  quarta: "Quarta-feira",
  vigilia: "Vigília",
  conferencia: "Conferência",
  "culto-jovem": "Culto jovem",
  "santa-ceia": "Santa ceia",
  batismo: "Batismo",
  ensaio: "Ensaio",
  personalizado: "Personalizado",
};

export const PLAN_ITEM_TYPE_LABELS: Record<PlanItemType, string> = {
  song: "Música",
  bible: "Versículo bíblico",
  text: "Texto / aviso",
  image: "Imagem",
  video: "Vídeo",
  audio: "Áudio",
  countdown: "Contagem regressiva",
  clock: "Relógio",
  black: "Tela preta",
  logo: "Logotipo",
  offering: "Oferta / campanha (Pix)",
  event: "Evento (QR de agenda)",
  custom: "Item personalizado",
};

/** Blocos sugeridos do culto (o campo aceita texto livre). */
export const PLAN_GROUPS = [
  "Abertura",
  "Louvor",
  "Palavra",
  "Ceia",
  "Encerramento",
] as const;

function nowIso(now?: string): string {
  return now ?? new Date().toISOString();
}

export function createPlanItem(
  input: Partial<PlanItem> & { type: PlanItemType; title: string },
): PlanItem {
  return { ...input, id: input.id ?? newId("item") };
}

export function createServicePlan(
  input: Partial<ServicePlan> & { name: string },
  now?: string,
): ServicePlan {
  const at = nowIso(now);
  return {
    id: input.id ?? newId("culto"),
    name: input.name,
    date: input.date,
    time: input.time,
    type: input.type ?? "personalizado",
    leader: input.leader,
    notes: input.notes,
    isTemplate: input.isTemplate ?? false,
    completedAt: input.completedAt,
    themeId: input.themeId,
    items: input.items ?? [],
    createdAt: input.createdAt ?? at,
    updatedAt: at,
  };
}

/** Item de música a partir do cadastro (título/duração acompanham a música). */
export function songPlanItem(song: Song, group?: string): PlanItem {
  return createPlanItem({
    type: "song",
    title: song.title,
    songId: song.id,
    durationSec: song.durationSec,
    group,
  });
}

function cloneItems(items: readonly PlanItem[]): PlanItem[] {
  return items.map((item) => ({
    ...item,
    id: newId("item"),
    transition: item.transition ? { ...item.transition } : undefined,
  }));
}

/** Duplica o culto com ids novos; cópia nunca nasce "realizada". */
export function duplicateServicePlan(
  service: ServicePlan,
  now?: string,
): ServicePlan {
  return createServicePlan(
    {
      ...service,
      id: undefined,
      name: `${service.name} (cópia)`,
      completedAt: undefined,
      items: cloneItems(service.items),
      createdAt: undefined,
    },
    now,
  );
}

/** Salva o culto como modelo reutilizável (sem data/horário/realização). */
export function serviceAsTemplate(
  service: ServicePlan,
  now?: string,
): ServicePlan {
  return createServicePlan(
    {
      ...service,
      id: undefined,
      date: undefined,
      time: undefined,
      isTemplate: true,
      completedAt: undefined,
      items: cloneItems(service.items),
      createdAt: undefined,
    },
    now,
  );
}

/** Cria um culto novo a partir de um modelo (data/horário a preencher). */
export function serviceFromTemplate(
  template: ServicePlan,
  now?: string,
): ServicePlan {
  return createServicePlan(
    {
      ...template,
      id: undefined,
      date: undefined,
      time: undefined,
      isTemplate: false,
      completedAt: undefined,
      items: cloneItems(template.items),
      createdAt: undefined,
    },
    now,
  );
}

export function markServiceCompleted(
  service: ServicePlan,
  completed: boolean,
  now?: string,
): ServicePlan {
  const at = nowIso(now);
  return {
    ...service,
    completedAt: completed ? at : undefined,
    updatedAt: at,
  };
}

/** Histórico: realizados, mais recente primeiro. */
export function completedServices(
  services: readonly ServicePlan[],
): ServicePlan[] {
  return services
    .filter((service) => service.completedAt && !service.isTemplate)
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
}

/** Próximos cultos (não-modelo, não-realizados), por data/hora. */
export function upcomingServices(
  services: readonly ServicePlan[],
): ServicePlan[] {
  return services
    .filter((service) => !service.isTemplate && !service.completedAt)
    .sort((a, b) =>
      `${a.date ?? "9999-99-99"} ${a.time ?? ""}`.localeCompare(
        `${b.date ?? "9999-99-99"} ${b.time ?? ""}`,
      ),
    );
}

export function templateServices(
  services: readonly ServicePlan[],
): ServicePlan[] {
  return services.filter((service) => service.isTemplate);
}

// ------------------------------------------------------------- migração

/**
 * Setlist antigo → culto sem data, mesmos itens de música na mesma
 * ordem, sem perda. Ids órfãos/arquivados são podados como sempre foram
 * no setlist (Fase 5); música ativa repetida no setlist não existe
 * (a poda antiga já deduplicava).
 */
export function migrateSetlistToService(
  setlist: readonly string[],
  songs: readonly Song[],
  now?: string,
): ServicePlan | null {
  const ids = pruneSetlist(setlist, songs);
  if (ids.length === 0) return null;
  const byId = new Map(songs.map((song) => [song.id, song]));
  return createServicePlan(
    {
      name: "Culto sem data",
      type: "personalizado",
      notes: "Criado a partir do setlist anterior (Fase 6).",
      items: ids
        .map((id) => byId.get(id))
        .filter((song): song is Song => Boolean(song))
        .map((song) => songPlanItem(song)),
    },
    now,
  );
}

/**
 * Garante cultos a partir de dados de qualquer época: se já há cultos,
 * usa-os; se só há setlist, migra. Devolve também o culto ativo válido.
 */
export function ensureServices(input: {
  services: readonly ServicePlan[];
  activeServiceId?: string | null;
  setlist: readonly string[];
  songs: readonly Song[];
  now?: string;
}): { services: ServicePlan[]; activeServiceId: string | null; migrated: boolean } {
  const services = parseServices(input.services);
  if (services.length > 0) {
    return {
      services,
      activeServiceId: resolveActiveServiceId(services, input.activeServiceId),
      migrated: false,
    };
  }
  const migrated = migrateSetlistToService(input.setlist, input.songs, input.now);
  if (!migrated) return { services: [], activeServiceId: null, migrated: false };
  return { services: [migrated], activeServiceId: migrated.id, migrated: true };
}

/**
 * Espelho legado: ids das músicas do culto ativo, sem repetir e só
 * ativas — exatamente o formato do setlist das fases anteriores.
 */
export function deriveSetlist(
  service: ServicePlan | null | undefined,
  songs: readonly Song[],
): string[] {
  if (!service) return [];
  const ids = service.items
    .filter((item) => item.type === "song" && item.songId)
    .map((item) => item.songId as string);
  return pruneSetlist(ids, songs);
}

export function activeService(
  services: readonly ServicePlan[],
  activeServiceId: string | null,
): ServicePlan | null {
  return (
    services.find((service) => service.id === activeServiceId) ??
    services.find((service) => !service.isTemplate) ??
    services[0] ??
    null
  );
}

// ---------------------------------------------------------------- itens

export function duplicatePlanItem(
  service: ServicePlan,
  itemId: string,
  now?: string,
): ServicePlan {
  const index = service.items.findIndex((item) => item.id === itemId);
  if (index < 0) return service;
  const copy: PlanItem = {
    ...service.items[index],
    id: newId("item"),
    transition: service.items[index].transition
      ? { ...service.items[index].transition }
      : undefined,
  };
  const items = [...service.items];
  items.splice(index + 1, 0, copy);
  return { ...service, items, updatedAt: nowIso(now) };
}

export function removePlanItem(
  service: ServicePlan,
  itemId: string,
  now?: string,
): ServicePlan {
  return {
    ...service,
    items: service.items.filter((item) => item.id !== itemId),
    updatedAt: nowIso(now),
  };
}

/** Reordena (arrastar e soltar ou botões ↑/↓ usam a mesma regra). */
export function reorderPlanItems(
  service: ServicePlan,
  from: number,
  to: number,
  now?: string,
): ServicePlan {
  return {
    ...service,
    items: moveItem(service.items, from, to),
    updatedAt: nowIso(now),
  };
}

export function movePlanItemById(
  service: ServicePlan,
  itemId: string,
  toIndex: number,
  now?: string,
): ServicePlan {
  const from = service.items.findIndex((item) => item.id === itemId);
  if (from < 0) return service;
  return reorderPlanItems(service, from, toIndex, now);
}

/** Itens agrupados por bloco, preservando a ordem do plano. */
export interface PlanGroup {
  group: string;
  entries: { item: PlanItem; index: number }[];
}

export function groupPlanItems(items: readonly PlanItem[]): PlanGroup[] {
  const groups: PlanGroup[] = [];
  items.forEach((item, index) => {
    const group = item.group?.trim() || "Sem bloco";
    const last = groups[groups.length - 1];
    if (last && last.group === group) {
      last.entries.push({ item, index });
    } else {
      groups.push({ group, entries: [{ item, index }] });
    }
  });
  return groups;
}

// --------------------------------------------------------------- duração

/** Duração estimada do item: a informada, senão a da música/contagem. */
export function planItemDurationSec(
  item: PlanItem,
  songs: readonly Song[],
): number {
  if (typeof item.durationSec === "number" && item.durationSec > 0) {
    return item.durationSec;
  }
  if (item.type === "countdown" && item.countdownSec) return item.countdownSec;
  if (item.type === "song" && item.songId) {
    const song = songs.find((candidate) => candidate.id === item.songId);
    if (song?.durationSec) return song.durationSec;
  }
  return 0;
}

export function totalDurationSec(
  service: ServicePlan,
  songs: readonly Song[],
): number {
  return service.items.reduce(
    (sum, item) => sum + planItemDurationSec(item, songs),
    0,
  );
}

/** "1h20", "45 min", "—" quando nada foi estimado. */
export function formatPlanDuration(totalSec: number): string {
  if (totalSec <= 0) return "—";
  const minutes = Math.round(totalSec / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, "0")}`;
}

// ------------------------------------------------------------- execução

/**
 * Item executável agora: música precisa existir e estar ativa
 * (arquivada/lixeira não vai ao telão — Fase 5); os demais sempre vão.
 * O item indisponível continua no plano (histórico), só é pulado na
 * navegação e sinalizado no painel.
 */
export function isPlanItemAvailable(
  item: PlanItem,
  songs: readonly Song[],
): boolean {
  if (item.type !== "song") return true;
  const song = songs.find((candidate) => candidate.id === item.songId);
  return Boolean(song && isActiveSong(song));
}

/** Título exibido: música usa o título atual do cadastro. */
export function planItemTitle(
  item: PlanItem,
  songs: readonly Song[],
): string {
  if (item.type === "song" && item.songId) {
    const song = songs.find((candidate) => candidate.id === item.songId);
    if (song) return song.title;
  }
  return item.title;
}

/** Índice do próximo/anterior item executável, ou null no fim/início. */
export function adjacentPlanIndex(
  items: readonly PlanItem[],
  fromIndex: number,
  direction: 1 | -1,
  songs: readonly Song[],
): number | null {
  for (
    let index = fromIndex + direction;
    index >= 0 && index < items.length;
    index += direction
  ) {
    if (isPlanItemAvailable(items[index], songs)) return index;
  }
  return null;
}

export function firstAvailablePlanIndex(
  items: readonly PlanItem[],
  songs: readonly Song[],
): number | null {
  const index = items.findIndex((item) => isPlanItemAvailable(item, songs));
  return index >= 0 ? index : null;
}

// ------------------------------------------------------- contagem/mídia

/** Instante final da contagem a partir do início (epoch ms). */
export function countdownEndsAt(startedAtMs: number, countdownSec: number): number {
  return startedAtMs + Math.max(0, countdownSec) * 1000;
}

/** Segundos restantes (nunca negativos), arredondados para cima. */
export function countdownRemainingSec(endsAtMs: number, nowMs: number): number {
  return Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
}

/** "04:59" ou "1:04:59". */
export function formatCountdown(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = String(minutes).padStart(2, "0");
  const ss = String(seconds).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export type MediaRefKind = "url" | "local" | "invalid";

export interface MediaRefCheck {
  ok: boolean;
  kind: MediaRefKind;
  /** A projeção consegue carregar nesta fase (URL http(s) ou caminho absoluto). */
  loadable: boolean;
  error?: string;
}

/**
 * Valida a referência de mídia informada pelo usuário. Só http(s),
 * referência da biblioteca local (D33, `louvorpro-media:<id>…`,
 * imagem fixa/em movimento ou vídeo) e
 * nome/caminho de arquivo local legado; esquemas perigosos
 * (javascript:, data:, file:…) são recusados. Nada é baixado pelo
 * produto — quem carrega é a janela de projeção, e só a URL que o
 * usuário informou ou o arquivo da biblioteca deste computador.
 */
export function validateMediaRef(ref: string | undefined): MediaRefCheck {
  const value = ref?.trim() ?? "";
  if (!value) {
    return { ok: false, kind: "invalid", loadable: false, error: "Informe a URL ou escolha uma mídia da biblioteca." };
  }
  if (value.length > 2000 || /[\u0000-\u001f\u007f]/.test(value)) {
    return { ok: false, kind: "invalid", loadable: false, error: "Referência de mídia inválida." };
  }
  // D33: referência da biblioteca local — válida no plano e no sync
  // (só o id viaja); quem resolve o arquivo é o operador, neste
  // computador, antes de publicar o estado.
  if (value.toLowerCase().startsWith(`${LOCAL_MEDIA_SCHEME}:`)) {
    return parseLocalMediaRef(value)
      ? { ok: true, kind: "local", loadable: false }
      : {
          ok: false,
          kind: "invalid",
          loadable: false,
          error: "Referência da biblioteca de mídia inválida. Escolha a imagem de novo na aba Mídia.",
        };
  }
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(value);
  if (scheme) {
    const name = scheme[1].toLowerCase();
    if (name !== "http" && name !== "https") {
      return {
        ok: false,
        kind: "invalid",
        loadable: false,
        error: "Só são aceitas URLs http(s) ou mídia da biblioteca deste computador.",
      };
    }
    try {
      new URL(value);
    } catch {
      return { ok: false, kind: "invalid", loadable: false, error: "URL de mídia inválida." };
    }
    return { ok: true, kind: "url", loadable: true };
  }
  // Nome/caminho local legado: referência guardada no plano, mas sem
  // arquivo na biblioteca o telão mostra o estado digno.
  return { ok: true, kind: "local", loadable: value.startsWith("/") };
}

export function isLoadableMediaRef(ref: string | undefined): boolean {
  return validateMediaRef(ref).loadable;
}

// ------------------------------------------------------------ exportação

export const SERVICE_PLAN_EXPORT_APP = "louvorpro";
export const SERVICE_PLAN_EXPORT_KIND = "plano-culto";
export const SERVICE_PLAN_EXPORT_VERSION = 1;

export interface ServicePlanExport {
  app: typeof SERVICE_PLAN_EXPORT_APP;
  kind: typeof SERVICE_PLAN_EXPORT_KIND;
  version: typeof SERVICE_PLAN_EXPORT_VERSION;
  exportedAt: string;
  service: ServicePlan;
  /** Soma de verificação do arquivo (Fase 19; ausente em arquivo antigo). */
  checksum: string;
}

/** JSON versionado do plano (importável de volta, ids remapeados). */
export function serializeServicePlan(
  service: ServicePlan,
  exportedAt: string = new Date().toISOString(),
): string {
  const file = withFileChecksum({
    app: SERVICE_PLAN_EXPORT_APP,
    kind: SERVICE_PLAN_EXPORT_KIND,
    version: SERVICE_PLAN_EXPORT_VERSION,
    exportedAt,
    service,
  }) as ServicePlanExport;
  return JSON.stringify(file, null, 2);
}

export type ServicePlanParseResult =
  | { ok: true; service: ServicePlan }
  | { ok: false; error: string };

/**
 * Lê um plano exportado. O culto importado ganha ids novos (nunca
 * sobrescreve um culto existente) e volta a ser culto comum, não
 * modelo nem realizado — quem importa decide o que fazer com ele.
 */
export function parseServicePlanExport(
  input: string | unknown,
  now?: string,
): ServicePlanParseResult {
  let value: unknown = input;
  if (typeof input === "string") {
    try {
      value = JSON.parse(input);
    } catch {
      return { ok: false, error: "Este arquivo não é um plano do LouvorPro (JSON ilegível)." };
    }
  }
  if (!value || typeof value !== "object") {
    return { ok: false, error: "Este arquivo não é um plano do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.app !== SERVICE_PLAN_EXPORT_APP || raw.kind !== SERVICE_PLAN_EXPORT_KIND) {
    return { ok: false, error: "Este arquivo não é um plano do LouvorPro." };
  }
  if (raw.version !== SERVICE_PLAN_EXPORT_VERSION) {
    return {
      ok: false,
      error: `Versão de plano não suportada (${String(raw.version)}). Atualize o LouvorPro e tente de novo.`,
    };
  }
  if (verifyFileChecksum(raw) === false) {
    return {
      ok: false,
      error:
        "A soma de verificação deste plano não confere: o arquivo está corrompido ou foi alterado depois de exportado. Nada foi alterado.",
    };
  }
  const [service] = parseServices([raw.service]);
  if (!service) {
    return { ok: false, error: "O plano está incompleto ou corrompido. Nada foi alterado." };
  }
  return {
    ok: true,
    service: createServicePlan(
      {
        ...service,
        id: undefined,
        isTemplate: false,
        completedAt: undefined,
        items: cloneItems(service.items),
        createdAt: undefined,
      },
      now,
    ),
  };
}

function formatServiceDate(service: ServicePlan): string {
  if (!service.date) return "Sem data";
  const [year, month, day] = service.date.split("-");
  const date = `${day}/${month}/${year}`;
  return service.time ? `${date} às ${service.time}` : date;
}

/** Plano em texto legível: imprimir, colar no WhatsApp, arquivar. */
export function servicePlanToText(
  service: ServicePlan,
  songs: readonly Song[],
): string {
  const lines: string[] = [
    service.name,
    `${SERVICE_TYPE_LABELS[service.type]} · ${formatServiceDate(service)}`,
  ];
  if (service.leader) lines.push(`Responsável: ${service.leader}`);
  const total = totalDurationSec(service, songs);
  if (total > 0) lines.push(`Duração estimada: ${formatPlanDuration(total)}`);
  if (service.notes) lines.push(`Observações: ${service.notes}`);
  lines.push("");

  let position = 0;
  for (const { group, entries } of groupPlanItems(service.items)) {
    if (service.items.some((item) => item.group?.trim())) {
      lines.push(`[${group}]`);
    }
    for (const { item } of entries) {
      position += 1;
      const parts = [
        `${position}. ${planItemTitle(item, songs)} (${PLAN_ITEM_TYPE_LABELS[item.type]})`,
      ];
      const duration = planItemDurationSec(item, songs);
      if (duration > 0) parts.push(formatPlanDuration(duration));
      if (item.responsible) parts.push(item.responsible);
      if (item.type === "bible" && item.bibleReference) {
        parts.push(item.bibleReference);
      }
      lines.push(parts.join(" · "));
      if (item.body && item.type !== "bible") lines.push(`   ${item.body}`);
      if (item.notes) lines.push(`   Obs.: ${item.notes}`);
    }
  }
  if (service.items.length === 0) lines.push("(plano vazio)");
  return lines.join("\n");
}
