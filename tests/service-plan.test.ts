import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBackup, serializeBackup } from "../lib/backup";
import { createSong } from "../lib/library";
import { resolveLiveState, DEFAULT_LIVE_COMMANDS } from "../lib/operator";
import { DEFAULT_SETTINGS } from "../lib/repository";
import {
  parseProjectionState,
  parseServices,
  resolveActiveServiceId,
} from "../lib/schemas";
import {
  adjacentPlanIndex,
  completedServices,
  countdownEndsAt,
  countdownRemainingSec,
  createPlanItem,
  createServicePlan,
  deriveSetlist,
  duplicatePlanItem,
  duplicateServicePlan,
  ensureServices,
  firstAvailablePlanIndex,
  formatCountdown,
  formatPlanDuration,
  groupPlanItems,
  isPlanItemAvailable,
  markServiceCompleted,
  migrateSetlistToService,
  movePlanItemById,
  parseServicePlanExport,
  planItemDurationSec,
  removePlanItem,
  reorderPlanItems,
  serializeServicePlan,
  serviceAsTemplate,
  serviceFromTemplate,
  servicePlanToText,
  songPlanItem,
  totalDurationSec,
  upcomingServices,
  validateMediaRef,
} from "../lib/service-plan";
import type { ServicePlan, Song } from "../lib/types";

const NOW = "2026-12-13T12:00:00.000Z";

function song(id: string, overrides: Partial<Song> = {}): Song {
  return {
    ...createSong({ title: `Música ${id}`, phrases: [] }, NOW),
    id,
    ...overrides,
  };
}

function plan(overrides: Partial<ServicePlan> = {}): ServicePlan {
  return createServicePlan(
    {
      id: "culto-1",
      name: "Culto de domingo",
      date: "2026-12-20",
      time: "18:00",
      type: "domingo-noite",
      leader: "Pr. Exemplo",
      items: [
        createPlanItem({ id: "i1", type: "countdown", title: "Contagem", countdownSec: 300, group: "Abertura" }),
        createPlanItem({ id: "i2", type: "song", title: "Música a", songId: "a", group: "Louvor" }),
        createPlanItem({ id: "i3", type: "bible", title: "Leitura", bibleReference: "João 3:16", group: "Palavra", durationSec: 600 }),
        createPlanItem({ id: "i4", type: "text", title: "Aviso", body: "Ceia no próximo domingo", group: "Encerramento", durationSec: 120 }),
      ],
      ...overrides,
    },
    NOW,
  );
}

const songs = [song("a", { durationSec: 240 }), song("b", { durationSec: 180 })];

// ---- Migração do setlist antigo ----

test("setlist antigo vira culto sem data, mesmos itens, sem perda", () => {
  const migrated = migrateSetlistToService(["b", "a"], songs, NOW);
  assert.ok(migrated);
  assert.equal(migrated.name, "Culto sem data");
  assert.equal(migrated.date, undefined);
  assert.deepEqual(
    migrated.items.map((item) => item.songId),
    ["b", "a"],
  );
  assert.ok(migrated.items.every((item) => item.type === "song"));
});

test("migração poda órfãos/arquivadas e setlist vazio não cria culto", () => {
  const archived = song("c", { archived: true });
  const migrated = migrateSetlistToService(
    ["a", "orfao", "c", "a"],
    [...songs, archived],
    NOW,
  );
  assert.deepEqual(
    migrated?.items.map((item) => item.songId),
    ["a"],
  );
  assert.equal(migrateSetlistToService([], songs, NOW), null);
});

test("ensureServices: com cultos usa os cultos; sem cultos migra", () => {
  const existing = plan();
  const kept = ensureServices({
    services: [existing],
    activeServiceId: existing.id,
    setlist: ["a"],
    songs,
    now: NOW,
  });
  assert.equal(kept.migrated, false);
  assert.equal(kept.activeServiceId, existing.id);

  const migrated = ensureServices({
    services: [],
    activeServiceId: null,
    setlist: ["a", "b"],
    songs,
    now: NOW,
  });
  assert.equal(migrated.migrated, true);
  assert.equal(migrated.services.length, 1);
  assert.equal(migrated.activeServiceId, migrated.services[0].id);
});

test("deriveSetlist é o espelho legado: sem repetir, só ativas", () => {
  const service = plan({
    items: [
      songPlanItem(songs[0]),
      createPlanItem({ type: "text", title: "Aviso" }),
      songPlanItem(songs[0]),
      songPlanItem(songs[1]),
    ],
  });
  assert.deepEqual(deriveSetlist(service, songs), ["a", "b"]);
  assert.deepEqual(deriveSetlist(null, songs), []);
});

// ---- Schema tolerante ----

test("parseServices saneia campos errados e descarta culto/item quebrado", () => {
  const parsed = parseServices([
    {
      id: "ok",
      name: "Culto",
      date: "20/12/2026",
      time: "25:99",
      type: "tipo-inventado",
      isTemplate: "sim",
      items: [
        { id: "i1", type: "song", title: "Música", songId: "a", durationSec: -5 },
        { id: "i2", type: "inventado", title: "Quebrado" },
        { type: "text", title: "Sem id" },
        { id: "i1", type: "text", title: "Duplicado" },
      ],
    },
    { name: "Sem id" },
    "lixo",
  ]);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].date, undefined);
  assert.equal(parsed[0].time, undefined);
  assert.equal(parsed[0].type, "personalizado");
  assert.equal(parsed[0].isTemplate, false);
  assert.deepEqual(
    parsed[0].items.map((item) => item.id),
    ["i1"],
  );
  assert.equal(parsed[0].items[0].durationSec, undefined);
});

test("resolveActiveServiceId: modelo não é culto ativo", () => {
  const template = plan({ id: "modelo", isTemplate: true });
  const service = plan({ id: "culto" });
  assert.equal(resolveActiveServiceId([template, service], "modelo"), "culto");
  assert.equal(resolveActiveServiceId([template, service], "culto"), "culto");
  assert.equal(resolveActiveServiceId([], null), null);
});

// ---- Duplicar / modelo / histórico ----

test("duplicar culto gera ids novos e não nasce realizado", () => {
  const original = markServiceCompleted(plan(), true, NOW);
  const copy = duplicateServicePlan(original, NOW);
  assert.notEqual(copy.id, original.id);
  assert.equal(copy.name, "Culto de domingo (cópia)");
  assert.equal(copy.completedAt, undefined);
  assert.equal(copy.items.length, original.items.length);
  assert.ok(
    copy.items.every(
      (item, index) => item.id !== original.items[index].id,
    ),
  );
});

test("modelo: salvar como modelo e criar culto a partir dele", () => {
  const template = serviceAsTemplate(plan(), NOW);
  assert.equal(template.isTemplate, true);
  assert.equal(template.date, undefined);
  assert.equal(template.time, undefined);

  const created = serviceFromTemplate(template, NOW);
  assert.equal(created.isTemplate, false);
  assert.equal(created.date, undefined);
  assert.equal(created.items.length, template.items.length);
  assert.notEqual(created.id, template.id);
});

test("histórico e próximos: realizados fora dos próximos, ordenados", () => {
  const done = markServiceCompleted(
    plan({ id: "feito", date: "2026-12-06" }),
    true,
    NOW,
  );
  const next = plan({ id: "proximo", date: "2026-12-20" });
  const later = plan({ id: "depois", date: "2026-12-27" });
  const template = plan({ id: "modelo", isTemplate: true });
  const all = [later, done, template, next];
  assert.deepEqual(
    upcomingServices(all).map((service) => service.id),
    ["proximo", "depois"],
  );
  assert.deepEqual(
    completedServices(all).map((service) => service.id),
    ["feito"],
  );
  assert.equal(markServiceCompleted(done, false, NOW).completedAt, undefined);
});

// ---- Itens: reordenar, duplicar, remover, blocos ----

test("reordenação por índice e por id (arrastar e botões)", () => {
  const service = plan();
  const moved = reorderPlanItems(service, 0, 2, NOW);
  assert.deepEqual(
    moved.items.map((item) => item.id),
    ["i2", "i3", "i1", "i4"],
  );
  const byId = movePlanItemById(service, "i4", 0, NOW);
  assert.deepEqual(
    byId.items.map((item) => item.id),
    ["i4", "i1", "i2", "i3"],
  );
  // Fora da faixa não quebra nem perde item.
  assert.equal(reorderPlanItems(service, 0, 99, NOW).items.length, 4);
  assert.equal(movePlanItemById(service, "inexistente", 0, NOW), service);
});

test("duplicar e remover item", () => {
  const service = plan();
  const duplicated = duplicatePlanItem(service, "i2", NOW);
  assert.equal(duplicated.items.length, 5);
  assert.equal(duplicated.items[2].songId, "a");
  assert.notEqual(duplicated.items[2].id, "i2");

  const removed = removePlanItem(service, "i2", NOW);
  assert.deepEqual(
    removed.items.map((item) => item.id),
    ["i1", "i3", "i4"],
  );
});

test("blocos agrupam preservando a ordem", () => {
  const groups = groupPlanItems(plan().items);
  assert.deepEqual(
    groups.map((group) => group.group),
    ["Abertura", "Louvor", "Palavra", "Encerramento"],
  );
  const noGroup = groupPlanItems([
    createPlanItem({ type: "text", title: "Aviso" }),
  ]);
  assert.equal(noGroup[0].group, "Sem bloco");
});

// ---- Duração ----

test("duração do item: informada, contagem ou cadastro da música", () => {
  const service = plan();
  assert.equal(planItemDurationSec(service.items[0], songs), 300); // contagem
  assert.equal(planItemDurationSec(service.items[1], songs), 240); // música a
  assert.equal(planItemDurationSec(service.items[2], songs), 600); // informada
  assert.equal(totalDurationSec(service, songs), 300 + 240 + 600 + 120);
  assert.equal(formatPlanDuration(0), "—");
  assert.equal(formatPlanDuration(45 * 60), "45 min");
  assert.equal(formatPlanDuration(80 * 60), "1h20");
});

// ---- Navegação entre itens ----

test("navegação pula música indisponível e para nas pontas", () => {
  const archived = song("a", { archived: true });
  const service = plan();
  assert.equal(isPlanItemAvailable(service.items[1], [archived]), false);
  assert.equal(isPlanItemAvailable(service.items[2], [archived]), true);
  // Do item 1 (contagem), o próximo executável é a leitura (índice 2).
  assert.equal(adjacentPlanIndex(service.items, 0, 1, [archived, songs[1]]), 2);
  assert.equal(adjacentPlanIndex(service.items, 3, 1, songs), null);
  assert.equal(adjacentPlanIndex(service.items, 0, -1, songs), null);
  assert.equal(firstAvailablePlanIndex(service.items, songs), 0);
  assert.equal(
    firstAvailablePlanIndex(
      [createPlanItem({ type: "song", title: "X", songId: "sumiu" })],
      songs,
    ),
    null,
  );
});

// ---- Contagem regressiva (lógica pura) ----

test("contagem: fim, restante nunca negativo e formato", () => {
  const start = 1_000_000;
  const endsAt = countdownEndsAt(start, 300);
  assert.equal(endsAt, start + 300_000);
  assert.equal(countdownRemainingSec(endsAt, start), 300);
  assert.equal(countdownRemainingSec(endsAt, endsAt - 1500), 2);
  assert.equal(countdownRemainingSec(endsAt, endsAt + 60_000), 0);
  assert.equal(formatCountdown(299), "04:59");
  assert.equal(formatCountdown(0), "00:00");
  assert.equal(formatCountdown(3899), "1:04:59");
});

// ---- Mídia por referência ----

test("mídia: URL http(s) carrega, arquivo local guarda, esquema perigoso recusa", () => {
  assert.deepEqual(validateMediaRef("https://igreja.exemplo/video.mp4"), {
    ok: true,
    kind: "url",
    loadable: true,
  });
  const local = validateMediaRef("video-abertura.mp4");
  assert.equal(local.ok, true);
  assert.equal(local.kind, "local");
  assert.equal(local.loadable, false);
  assert.equal(validateMediaRef("/midia/abertura.mp4").loadable, true);
  for (const bad of [
    "javascript:alert(1)",
    "data:text/html;base64,PGI+",
    "file:///etc/passwd",
    "",
    undefined,
  ]) {
    assert.equal(validateMediaRef(bad).ok, false, String(bad));
  }
});

// ---- Exportação ----

test("exportação JSON versionada importa de volta com ids novos", () => {
  const service = markServiceCompleted(plan(), true, NOW);
  const parsed = parseServicePlanExport(serializeServicePlan(service, NOW), NOW);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.service.name, service.name);
    assert.equal(parsed.service.items.length, 4);
    assert.notEqual(parsed.service.id, service.id);
    assert.equal(parsed.service.completedAt, undefined);
    assert.equal(parsed.service.isTemplate, false);
  }
  assert.equal(parseServicePlanExport("não é json").ok, false);
  assert.equal(
    parseServicePlanExport(
      JSON.stringify({ app: "louvorpro", kind: "plano-culto", version: 99 }),
    ).ok,
    false,
  );
});

test("exportação em texto legível com blocos e duração total", () => {
  const text = servicePlanToText(plan(), songs);
  assert.match(text, /Culto de domingo/);
  assert.match(text, /Domingo — noite · 20\/12\/2026 às 18:00/);
  assert.match(text, /Responsável: Pr\. Exemplo/);
  assert.match(text, /Duração estimada: 21 min/);
  assert.match(text, /\[Louvor\]/);
  assert.match(text, /2\. Música a \(Música\)/);
  assert.match(text, /João 3:16/);
});

// ---- Backup v3 lendo v1/v2 ----

test("backup v2 (sem cultos) importa migrando o setlist", () => {
  const v2 = JSON.stringify({
    app: "louvorpro",
    version: 2,
    exportedAt: NOW,
    songs,
    setlist: ["b", "a"],
    settings: DEFAULT_SETTINGS,
  });
  const parsed = parseBackup(v2);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.services.length, 1);
    assert.equal(parsed.data.services[0].name, "Culto sem data");
    assert.deepEqual(parsed.data.setlist, ["b", "a"]);
    assert.equal(parsed.data.activeServiceId, parsed.data.services[0].id);
  }
});

test("backup v3 preserva cultos, modelo e histórico", () => {
  const service = plan();
  const template = serviceAsTemplate(plan({ id: "modelo" }), NOW);
  const done = markServiceCompleted(plan({ id: "feito" }), true, NOW);
  const parsed = parseBackup(
    serializeBackup(
      {
        songs,
        setlist: ["a"],
        settings: DEFAULT_SETTINGS,
        services: [service, template, done],
        activeServiceId: service.id,
      },
      NOW,
    ),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.services.length, 3);
    assert.equal(parsed.data.activeServiceId, service.id);
    assert.equal(
      parsed.data.services.find((item) => item.id === template.id)?.isTemplate,
      true,
    );
    assert.ok(
      parsed.data.services.find((item) => item.id === "feito")?.completedAt,
    );
    assert.deepEqual(parsed.data.setlist, ["a"]);
  }
});

// ---- ProjectionState v3 ----

test("projeção v3: item do plano válido; mídia perigosa perde a referência", () => {
  const base = {
    version: 3,
    phrase: "Aviso",
    nextPhrase: "",
    songTitle: "Aviso",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
    planItemId: "i4",
    planItem: {
      itemId: "i4",
      kind: "image",
      title: "Arte",
      mediaRef: "javascript:alert(1)",
    },
  };
  const parsed = parseProjectionState(base);
  assert.ok(parsed);
  assert.equal(parsed.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed.planItem?.mediaRef, undefined);

  const ok = parseProjectionState({
    ...base,
    planItem: {
      itemId: "i1",
      kind: "countdown",
      title: "Contagem",
      countdownSec: 300,
      countdownEndsAt: 123456,
    },
  });
  assert.equal(ok?.planItem?.countdownEndsAt, 123456);
});

test("item tela-preta/logo do plano respeita comando imediato do operador", () => {
  const preview = {
    version: 3 as const,
    phrase: "Tela preta",
    nextPhrase: "",
    songTitle: "Tela preta",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 0,
    displayMode: "black" as const,
    planItemId: "i-preta",
  };
  const live = resolveLiveState({
    preview,
    live: { ...preview, displayMode: "content" },
    mode: "direct",
    commands: DEFAULT_LIVE_COMMANDS,
  });
  assert.equal(live.displayMode, "black");

  const overridden = resolveLiveState({
    preview,
    live: preview,
    mode: "direct",
    commands: { ...DEFAULT_LIVE_COMMANDS, displayMode: "logo" },
    churchLogoDataUrl: "data:image/png;base64,AAAA",
  });
  assert.equal(overridden.displayMode, "logo");
  assert.equal(overridden.churchLogoDataUrl, "data:image/png;base64,AAAA");
});
