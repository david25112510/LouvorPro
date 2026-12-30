import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  applyBackup,
  backupContentChecksum,
  createBackup,
  parseBackup,
  serializeBackup,
  summarizeBackup,
  type BackupData,
} from "../lib/backup";
import { pixKeyChangeMessage } from "../lib/pix-event";
import { createSong } from "../lib/library";
import { parseLyrics } from "../lib/lyrics";
import {
  addRestorePoint,
  backupReminderDecision,
  canonicalJson,
  checksumContent,
  defaultBackupSettings,
  normalizeBackupSettings,
  normalizeRestorePoints,
  pruneRestorePoints,
  recordBackupExport,
  resolveOperatorSession,
  snoozeBackupReminder,
  verifyFileChecksum,
  type RestorePoint,
} from "../lib/recovery";
import { clampSettings, DEFAULT_SETTINGS, parseLocalStateMessage, parseStoredSnapshot } from "../lib/schemas";
import {
  createPlanItem,
  createServicePlan,
  parseServicePlanExport,
  serializeServicePlan,
  songPlanItem,
} from "../lib/service-plan";
import { parseSongFile, serializeSongFile } from "../lib/song-io";
import {
  BUILTIN_THEMES,
  createCustomThemeFrom,
  parseThemesPackage,
  serializeThemesPackage,
} from "../lib/theme-studio";
import type { CustomTheme, ServicePlan, Settings, Song } from "../lib/types";

/**
 * Fase 19 — backup, exportação e recuperação (decisão D28).
 * Ida e volta idêntica, arquivo adulterado recusado, mescla sem
 * duplicação, versão antiga importada, ponto de restauração antes
 * do destrutivo (retenção/dedupe) e recuperação de estado
 * interrompido. A persistência no navegador (repository) e a tela
 * são conferidas por leitura de código, como nas fases anteriores.
 */

const NOW = "2026-12-14T09:00:00.000Z";
const LATER = "2026-12-14T12:00:00.000Z";

function song(overrides: Partial<Song> = {}): Song {
  return createSong(
    {
      id: "musica-a",
      title: "Manhã raiando",
      artist: "Ministério Exemplo",
      phrases: parseLyrics("[Verso]\nQuando a noite tentou\n[Refrão]\nLevanta, minha alma"),
      ...overrides,
    },
    NOW,
  );
}

function theme(overrides: Partial<CustomTheme> = {}): CustomTheme {
  const base = createCustomThemeFrom(BUILTIN_THEMES[2], {
    id: "tema-igreja",
    name: "Tema da igreja",
    now: NOW,
  });
  return { ...base, ...overrides };
}

function service(overrides: Partial<ServicePlan> = {}): ServicePlan {
  return createServicePlan(
    {
      id: "culto-domingo",
      name: "Culto de domingo",
      date: "2026-12-20",
      items: [songPlanItem(song())],
      ...overrides,
    },
    NOW,
  );
}

function settings(overrides: Partial<Settings> = {}): Settings {
  return {
    ...DEFAULT_SETTINGS,
    customThemes: [theme()],
    backup: { reminderEnabled: true, reminderIntervalDays: 14, restorePointLimit: 3 },
    bible: {
      ...DEFAULT_SETTINGS.bible,
      favorites: [
        { id: "fav-1", reference: "João 3:16", createdAt: NOW },
      ],
      notes: [
        {
          id: "nota-1",
          reference: "Salmos 23:1",
          text: "Nota original de exemplo.",
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      lists: [
        {
          id: "plano-1",
          name: "Leitura de exemplo",
          kind: "plano",
          items: [
            { id: "item-1", reference: "Gênesis 1", day: 1, createdAt: NOW },
          ],
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    },
    ...overrides,
  };
}

function data(overrides: Partial<BackupData> = {}): BackupData {
  const songs = [song(), song({ id: "musica-b", title: "Outra canção" })];
  const services = [service()];
  return {
    songs,
    setlist: ["musica-a"],
    settings: settings(),
    services,
    activeServiceId: "culto-domingo",
    ...overrides,
  };
}

// ------------------------------------------------ formato v11 e soma

test("backup v11: versão, origem, data e soma no arquivo", () => {
  const file = createBackup(data(), NOW);
  assert.equal(file.app, "louvorpro");
  assert.equal(file.kind, "backup-completo");
  assert.equal(file.version, 11);
  assert.equal(file.exportedAt, NOW);
  assert.equal(file.origin, "exportacao-manual");
  assert.match(file.checksum, /^[0-9a-f]{16}$/);
  assert.equal(verifyFileChecksum({ ...file }), true);
});

test("ida e volta exportar→restaurar é idêntica (conteúdo e soma)", () => {
  const original = data();
  const text = serializeBackup(original, NOW);
  const parsed = parseBackup(text);
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  assert.equal(parsed.checksumValid, true);
  assert.equal(parsed.version, 11);
  // Idêntica em conteúdo (JSON não guarda chave undefined).
  assert.equal(canonicalJson(parsed.data.songs), canonicalJson(original.songs));
  assert.equal(
    canonicalJson(parsed.data.services),
    canonicalJson(original.services),
  );
  assert.equal(
    canonicalJson(parsed.data.settings),
    canonicalJson(original.settings),
  );
  assert.equal(parsed.data.activeServiceId, original.activeServiceId);
  // Reexportar o restaurado com a mesma data gera o mesmo arquivo.
  assert.equal(serializeBackup(parsed.data, NOW), text);
  assert.equal(backupContentChecksum(parsed.data), backupContentChecksum(original));
});

test("arquivo adulterado é recusado sem tocar nos dados", () => {
  const text = serializeBackup(data(), NOW);
  const tampered = text.replace("Manhã raiando", "Manhã adulterada");
  assert.notEqual(tampered, text);
  const parsed = parseBackup(tampered);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.match(parsed.error, /soma de verificação/);

  const truncated = parseBackup(text.slice(0, text.length - 40));
  assert.equal(truncated.ok, false);

  const withoutChecksum = JSON.parse(text) as Record<string, unknown>;
  delete withoutChecksum.checksum;
  const missing = parseBackup(JSON.stringify(withoutChecksum));
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.match(missing.error, /soma de verificação/);
});

test("exportação parcial no importador completo aponta o caminho certo", () => {
  const partial = serializeSongFile([song()], "biblioteca", NOW);
  const parsed = parseBackup(partial);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.match(parsed.error, /exportação parcial/);
});

test("versão antiga (v10 sem soma/origem) importa com aviso e ausência", () => {
  const old = JSON.parse(serializeBackup(data(), NOW)) as Record<string, unknown>;
  old.version = 10;
  delete old.checksum;
  delete old.origin;
  delete old.kind;
  delete (old.settings as Record<string, unknown>).backup;
  const parsed = parseBackup(JSON.stringify(old));
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  assert.equal(parsed.checksumValid, null);
  assert.equal(parsed.data.backupAbsent, true);
  assert.deepEqual(parsed.data.settings.backup, defaultBackupSettings());
  const summary = summarizeBackup(parsed);
  assert.ok(summary.warnings.some((warning) => warning.includes("sem soma")));
});

test("pré-visualização resume conteúdo, origem e avisos", () => {
  const withMedia = data({
    settings: settings({
      customThemes: [
        theme({
          background: {
            ...theme().background,
            kind: "image",
            mediaName: "fundo-exemplo.jpg",
            mediaRef: undefined,
          },
        }),
      ],
    }),
    songs: [
      song(),
      song({ id: "musica-arq", title: "Arquivada", archived: true }),
      song({ id: "musica-lixo", title: "Na lixeira", deletedAt: NOW }),
    ],
  });
  const parsed = parseBackup(serializeBackup(withMedia, NOW, "antes-de-restaurar"));
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  const summary = summarizeBackup(parsed);
  assert.equal(summary.songs, 3);
  assert.equal(summary.archivedSongs, 1);
  assert.equal(summary.trashedSongs, 1);
  assert.equal(summary.services, 1);
  assert.equal(summary.customThemes, 1);
  assert.equal(summary.bibleFavorites, 1);
  assert.equal(summary.bibleNotes, 1);
  assert.equal(summary.bibleLists, 1);
  assert.equal(summary.origin, "antes-de-restaurar");
  assert.ok(summary.warnings.some((warning) => warning.includes("fundo local")));
});

test("soma canônica ignora ordem das chaves e detecta mudança", () => {
  assert.equal(
    checksumContent({ b: 1, a: [1, { d: 2, c: 3 }] }),
    checksumContent({ a: [1, { c: 3, d: 2 }], b: 1 }),
  );
  assert.notEqual(checksumContent({ a: 1 }), checksumContent({ a: 2 }));
  assert.equal(canonicalJson({ b: undefined, a: 1 }), '{"a":1}');
});

// ------------------------------------------------ substituir × mesclar

test("substituir troca tudo e preserva área ausente de backup antigo", () => {
  const current = data();
  const incoming = data({
    songs: [song({ id: "musica-nova", title: "Nova" })],
    services: [],
    activeServiceId: null,
    setlist: [],
    settings: settings({ bpm: 120 }),
    bibleAbsent: true,
    backupAbsent: true,
  });
  const { data: applied } = applyBackup(current, incoming, "substituir");
  assert.deepEqual(applied.songs.map((entry) => entry.id), ["musica-nova"]);
  assert.equal(applied.settings.bpm, 120);
  // Bíblia e preferência de backup atuais não são apagadas.
  assert.equal(applied.settings.bible.favorites.length, 1);
  assert.deepEqual(applied.settings.backup, current.settings.backup);
});

test("mesclar une sem duplicar: novo entra, igual fica, duplicada não repete", () => {
  const current = data();
  const incoming = data({
    songs: [
      song(), // idêntica
      song({ id: "musica-copia", title: "Manhã raiando" }), // duplicada por título+artista
      song({ id: "musica-nova", title: "Canção nova", artist: "Outro" }),
    ],
    services: [
      service({
        id: "culto-novo",
        name: "Culto novo",
        items: [
          createPlanItem({ type: "song", title: "Manhã raiando", songId: "musica-copia" }),
          createPlanItem({ type: "song", title: "Canção nova", songId: "musica-nova" }),
        ],
      }),
    ],
    activeServiceId: "culto-novo",
  });
  const { data: applied, report } = applyBackup(current, incoming, "mesclar");
  assert.equal(report.songsAdded, 1);
  assert.equal(report.songsSkipped, 2);
  assert.equal(report.servicesAdded, 1);
  assert.equal(applied.songs.length, 3);
  // Item que apontava para a duplicada foi remapeado para a existente.
  const added = applied.services.find((entry) => entry.id === "culto-novo");
  assert.equal(added?.items[0]?.songId, "musica-a");
  assert.equal(added?.items[1]?.songId, "musica-nova");
  // Culto ativo atual continua valendo na mesclagem.
  assert.equal(applied.activeServiceId, "culto-domingo");
  // Mesclar o mesmo backup de novo não duplica nada.
  const again = applyBackup(applied, incoming, "mesclar");
  assert.equal(again.report.songsAdded, 0);
  assert.equal(again.report.servicesAdded, 0);
  assert.equal(again.data.songs.length, 3);
});

test("mesclar: mesmo id fica com a versão mais nova; empate mantém a local", () => {
  const current = data({
    songs: [song({ title: "Versão local", updatedAt: LATER })],
  });
  const older = data({ songs: [song({ title: "Versão antiga", updatedAt: NOW })] });
  const keptLocal = applyBackup(current, older, "mesclar");
  assert.equal(keptLocal.data.songs[0]?.title, "Versão local");
  assert.equal(keptLocal.report.songsUpdated, 0);

  const newer = data({
    songs: [song({ title: "Versão nova", updatedAt: "2026-12-15T09:00:00.000Z" })],
  });
  const updated = applyBackup(current, newer, "mesclar");
  assert.equal(updated.data.songs[0]?.title, "Versão nova");
  assert.equal(updated.report.songsUpdated, 1);
});

test("mesclar une temas e Bíblia por id sem apagar preferência local", () => {
  const current = data();
  const incomingSettings = settings({
    bpm: 200,
    customThemes: [
      theme({ id: "tema-outro", name: "Tema da igreja" }), // mesmo nome: duplicado
      theme({ id: "tema-novo", name: "Tema novo" }),
    ],
    bible: {
      ...settings().bible,
      favorites: [
        { id: "fav-1", reference: "João 3:16", createdAt: NOW },
        { id: "fav-2", reference: "Salmos 23:1", createdAt: NOW },
      ],
      notes: [
        {
          id: "nota-1",
          reference: "Salmos 23:1",
          text: "Nota editada no outro computador.",
          createdAt: NOW,
          updatedAt: LATER,
        },
      ],
    },
  });
  const { data: applied, report } = applyBackup(
    current,
    data({ settings: incomingSettings }),
    "mesclar",
  );
  assert.equal(report.themesAdded, 1);
  assert.equal(report.themesSkipped, 1);
  assert.equal(applied.settings.customThemes.length, 2);
  assert.equal(applied.settings.bpm, current.settings.bpm);
  assert.equal(applied.settings.bible.favorites.length, 2);
  assert.equal(
    applied.settings.bible.notes[0]?.text,
    "Nota editada no outro computador.",
  );
});

// ------------------------------------------------------ preferência

test("preferência de backup saneia e viaja em snapshot/abas com ausência", () => {
  assert.deepEqual(normalizeBackupSettings(undefined), defaultBackupSettings());
  assert.deepEqual(
    normalizeBackupSettings({
      reminderEnabled: false,
      reminderIntervalDays: 9999,
      restorePointLimit: 0,
    }),
    { reminderEnabled: false, reminderIntervalDays: 365, restorePointLimit: 1 },
  );
  assert.deepEqual(clampSettings({}).backup, defaultBackupSettings());

  const snapshot = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: { ...DEFAULT_SETTINGS },
    updatedAt: NOW,
  });
  assert.equal(snapshot?.backupAbsent, false);
  const oldSnapshot = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: { themeIndex: 0, wordMs: 420, bpm: 96, sensitivity: 1, pulseMode: "off" },
    updatedAt: NOW,
  });
  assert.equal(oldSnapshot?.backupAbsent, true);

  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: { themeIndex: 0, wordMs: 420, bpm: 96, sensitivity: 1, pulseMode: "off" },
    sentAt: Date.now(),
    services: [],
    activeServiceId: null,
  });
  assert.equal(message?.backupAbsent, true);
});

test("backup não carrega ponto, sessão, fila nem último export (são do aparelho)", () => {
  const text = serializeBackup(data(), NOW);
  for (const forbidden of [
    "restorePoints",
    "operatorSession",
    "lastExportAt",
    "snoozedUntil",
    "syncOperationId",
    "baseFingerprints",
  ]) {
    assert.ok(!text.includes(forbidden), forbidden);
  }
});

// ---------------------------------------------------------- lembrete

test("lembrete: nunca exportou, intervalo vencido, adiamento e desligado", () => {
  const backupSettings = defaultBackupSettings();
  const nowMs = Date.parse("2026-12-14T09:00:00.000Z");
  const never = backupReminderDecision({
    settings: backupSettings,
    state: { lastExportAt: null, snoozedUntil: null },
    hasData: true,
    nowMs,
  });
  assert.equal(never.due, true);
  assert.equal(never.daysSinceExport, null);

  const empty = backupReminderDecision({
    settings: backupSettings,
    state: { lastExportAt: null, snoozedUntil: null },
    hasData: false,
    nowMs,
  });
  assert.equal(empty.due, false);

  const recent = backupReminderDecision({
    settings: backupSettings,
    state: { lastExportAt: "2026-12-01T09:00:00.000Z", snoozedUntil: null },
    hasData: true,
    nowMs,
  });
  assert.equal(recent.due, false);
  assert.equal(recent.daysSinceExport, 13);

  const overdue = backupReminderDecision({
    settings: backupSettings,
    state: { lastExportAt: "2026-11-01T09:00:00.000Z", snoozedUntil: null },
    hasData: true,
    nowMs,
  });
  assert.equal(overdue.due, true);

  const snoozed = snoozeBackupReminder(
    { lastExportAt: "2026-11-01T09:00:00.000Z", snoozedUntil: null },
    nowMs,
  );
  assert.equal(
    backupReminderDecision({
      settings: backupSettings,
      state: snoozed,
      hasData: true,
      nowMs,
    }).due,
    false,
  );

  const exported = recordBackupExport(snoozed, nowMs);
  assert.equal(exported.snoozedUntil, null);
  assert.equal(
    backupReminderDecision({
      settings: { ...backupSettings, reminderEnabled: false },
      state: { lastExportAt: null, snoozedUntil: null },
      hasData: true,
      nowMs,
    }).due,
    false,
  );
});

// ----------------------------------------------- pontos de restauração

const POINT_DATA = data();

function point(overrides: Partial<RestorePoint> = {}): RestorePoint {
  return {
    id: "ponto-1",
    createdAt: NOW,
    reason: "manual",
    summary: { songs: 2, services: 1, customThemes: 1 },
    bytes: 1000,
    backupText: serializeBackup(POINT_DATA, NOW, "manual"),
    contentChecksum: backupContentChecksum(POINT_DATA),
    ...overrides,
  };
}

test("ponto de restauração guarda backup válido e restaurável", () => {
  const parsed = parseBackup(point().backupText);
  assert.ok(parsed.ok);
  if (parsed.ok) assert.equal(parsed.origin, "manual");
});

test("retenção de pontos: quantidade, tamanho total e mais novo sempre fica", () => {
  const points = [
    point({ id: "p1", createdAt: "2026-12-10T09:00:00.000Z", bytes: 900 }),
    point({ id: "p2", createdAt: "2026-12-11T09:00:00.000Z", bytes: 900 }),
    point({ id: "p3", createdAt: "2026-12-12T09:00:00.000Z", bytes: 900 }),
    point({ id: "p4", createdAt: "2026-12-13T09:00:00.000Z", bytes: 900 }),
  ];
  assert.deepEqual(
    pruneRestorePoints(points, 2).map((entry) => entry.id),
    ["p4", "p3"],
  );
  assert.deepEqual(
    pruneRestorePoints(points, 10, 2000).map((entry) => entry.id),
    ["p4", "p3"],
  );
  // Um ponto gigante sozinho continua guardado (vale mais que nenhum).
  assert.equal(pruneRestorePoints(points, 10, 100).length, 1);
});

test("ponto igual ao mais recente não duplica; estado novo cria ponto", () => {
  const first = addRestorePoint([], point(), 5);
  assert.equal(first.added, true);
  const duplicate = addRestorePoint(
    first.points,
    point({ id: "ponto-2", createdAt: LATER }),
    5,
  );
  assert.equal(duplicate.added, false);
  assert.equal(duplicate.points.length, 1);

  const changed = data({ songs: [song({ title: "Mudou" })] });
  const next = addRestorePoint(
    first.points,
    point({
      id: "ponto-3",
      createdAt: LATER,
      backupText: serializeBackup(changed, LATER, "antes-de-excluir"),
      contentChecksum: backupContentChecksum(changed),
    }),
    5,
  );
  assert.equal(next.added, true);
  assert.equal(next.points.length, 2);
  assert.equal(next.points[0]?.id, "ponto-3");
});

test("lista de pontos guardada saneia ponto quebrado sem perder os bons", () => {
  const loaded = normalizeRestorePoints([
    point(),
    { id: "quebrado" },
    "lixo",
    point({ id: "ponto-2", reason: "motivo-inventado" as RestorePoint["reason"] }),
  ]);
  assert.deepEqual(loaded.map((entry) => entry.id), ["ponto-1"]);
  assert.deepEqual(normalizeRestorePoints("não-lista"), []);
});

// ------------------------------------------- sessão interrompida

test("sessão interrompida recente volta ao item/frase; velha ou órfã não", () => {
  const nowMs = Date.parse("2026-12-14T20:00:00.000Z");
  const current = data();
  const session = {
    version: 1 as const,
    savedAt: nowMs - 60_000,
    activeServiceId: "culto-domingo",
    planItemId: current.services[0]?.items[0]?.id ?? null,
    currentSongId: "musica-a",
    phraseIndex: 1,
  };
  const resolved = resolveOperatorSession(
    session,
    { songs: current.songs, services: current.services },
    nowMs,
  );
  assert.equal(resolved?.planItemId, session.planItemId);
  assert.equal(resolved?.phraseIndex, 1);

  const old = resolveOperatorSession(
    { ...session, savedAt: nowMs - 13 * 60 * 60 * 1000 },
    { songs: current.songs, services: current.services },
    nowMs,
  );
  assert.equal(old, null);

  const orphan = resolveOperatorSession(
    { ...session, planItemId: "item-sumiu", currentSongId: "musica-sumiu" },
    { songs: current.songs, services: current.services },
    nowMs,
  );
  assert.equal(orphan, null);

  const trashed = resolveOperatorSession(
    { ...session, planItemId: null, currentSongId: "musica-lixo" },
    {
      songs: [song({ id: "musica-lixo", deletedAt: NOW })],
      services: [],
    },
    nowMs,
  );
  assert.equal(trashed, null);
});

// ------------------------------------------------ exportações parciais

test("parciais têm soma: biblioteca, culto e temas recusam adulteração", () => {
  const library = serializeSongFile([song()], "biblioteca", NOW);
  assert.ok(parseSongFile(library).ok);
  assert.equal(parseSongFile(library.replace("Manhã raiando", "Adulterada")).ok, false);

  const plan = serializeServicePlan(service(), NOW);
  assert.ok(parseServicePlanExport(plan, NOW).ok);
  assert.equal(
    parseServicePlanExport(plan.replace("Culto de domingo", "Adulterado"), NOW).ok,
    false,
  );

  const themes = serializeThemesPackage([theme()], NOW);
  const parsedThemes = parseThemesPackage(themes, [], NOW);
  assert.ok(parsedThemes.ok);
  if (parsedThemes.ok) assert.equal(parsedThemes.themes[0]?.id, "tema-igreja");
  assert.equal(
    parseThemesPackage(themes.replace("Tema da igreja", "Adulterado"), [], NOW).ok,
    false,
  );
});

test("pacote de temas mescla sem sobrescrever: conflito vira cópia", () => {
  const text = serializeThemesPackage([theme()], NOW);
  const parsed = parseThemesPackage(text, [theme()], NOW);
  assert.ok(parsed.ok);
  if (!parsed.ok) return;
  assert.equal(parsed.themes.length, 1);
  assert.notEqual(parsed.themes[0]?.id, "tema-igreja");
  assert.match(parsed.themes[0]?.name ?? "", /importado/);
});

// ------------------------------------------- fiação (leitura de código)

test("fiação: ponto antes do destrutivo e lembrete fora do modo culto", () => {
  const panel = readFileSync("components/library/BackupPanel.tsx", "utf8");
  assert.match(panel, /createRestorePoint/);
  assert.match(panel, /antes-de-restaurar/);
  assert.match(panel, /antes-de-importar/);
  assert.match(panel, /Pré-visualização/);

  const app = readFileSync("components/LouvorApp.tsx", "utf8");
  assert.match(app, /antes-de-excluir/);
  assert.match(app, /lembrete-backup/);
  assert.match(app, /resolveOperatorSession/);
  assert.match(app, /saveOperatorSession/);

  const useAppState = readFileSync("hooks/useAppState.ts", "utf8");
  assert.match(useAppState, /antes-de-atualizar/);

  const repository = readFileSync("lib/repository.ts", "utf8");
  assert.match(repository, /louvorpro\.restore-points\.v1/);
  assert.match(repository, /louvorpro\.operator-session\.v1/);
  // Pontos/sessão/lembrete são locais: fora de Settings/backup/nuvem.
  assert.doesNotMatch(repository, /saveSettings\([^)]*restorePoints/);

  const schema = readFileSync("prisma/schema.prisma", "utf8");
  assert.match(schema, /backup\s+Json/);
  const migration = readFileSync(
    "prisma/migrations/20261214060000_fase19_backup_recuperacao/migration.sql",
    "utf8",
  );
  assert.match(migration, /ADD COLUMN IF NOT EXISTS "backup"/);
});

test("comparação do Pix considera o resultado de substituir/mesclar e backup antigo", () => {
  const current = data({ settings: settings({ church: { pixKey: "atual@example.invalid" } }) });
  const incoming = data({ settings: settings({ church: { pixKey: "nova@example.invalid" } }) });
  const change = (mode: "mesclar" | "substituir", backup = incoming) =>
    pixKeyChangeMessage(current.settings.church?.pixKey, applyBackup(current, backup, mode).data.settings.church?.pixKey);
  assert.match(change("substituir") ?? "", /A chave Pix muda de "atual@example.invalid" para "nova@example.invalid"/);
  assert.equal(change("mesclar"), null);
  assert.equal(change("substituir", { ...incoming, churchAbsent: true }), null);
  assert.equal(change("substituir", current), null);
  assert.match(change("substituir", data({ settings: settings({ church: {} }) })) ?? "", /para "\(sem chave\)"/);
  assert.match(pixKeyChangeMessage(undefined, "nova@example.invalid") ?? "", /de "\(sem chave\)" para "nova@example.invalid"/);
  assert.equal(pixKeyChangeMessage("atual@example.invalid", " atual@example.invalid "), null);
  assert.equal(pixKeyChangeMessage(undefined, ""), null);
});
