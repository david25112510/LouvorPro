import assert from "node:assert/strict";
import { test } from "node:test";
import { backupFileName, parseBackup, serializeBackup } from "../lib/backup";
import {
  createSong,
  filterSongs,
  findDuplicates,
  trashDaysLeft,
} from "../lib/library";
import { foldText, parseLyrics, phrasesToLyrics } from "../lib/lyrics";
import { resolveConnectionState } from "../lib/offline";
import { audioStatusLabel } from "../lib/operator";
import { buildPhraseKey, clampRevealed, phraseSizeTier } from "../lib/phraseKey";
import { shouldAcceptProjectionState } from "../lib/projection";
import { backupReminderDecision, defaultBackupSettings } from "../lib/recovery";
import { DEFAULT_SETTINGS, parseProjectionState } from "../lib/schemas";
import {
  completedServices,
  countdownEndsAt,
  countdownRemainingSec,
  createServicePlan,
  formatCountdown,
  songPlanItem,
  upcomingServices,
} from "../lib/service-plan";
import { pruneSetlist, reorderSetlist } from "../lib/setlist";
import type { ProjectionState, Song } from "../lib/types";

/**
 * Fase 21 — regressões e robustez sobre a lógica pura: backups e
 * estados de projeção antigos, biblioteca grande, letras longas,
 * caracteres especiais, viradas de data e ausência de microfone/
 * rede/conta. Equipamento real continua sendo o piloto
 * (docs/PILOT.md) — aqui nada é afirmado sobre hardware.
 */

const NOW = "2026-12-20T18:00:00.000Z";

function song(id: string, title: string, overrides: Partial<Song> = {}): Song {
  return createSong(
    {
      id,
      title,
      artist: "Ministério Exemplo",
      phrases: parseLyrics("[Verso]\nFrase de exemplo\n[Refrão]\nOutra frase"),
      ...overrides,
    },
    NOW,
  );
}

// ------------------------------------------------ backups antigos

for (let version = 1; version <= 10; version += 1) {
  test(`backup antigo v${version} importa migrando, sem soma e sem perder a música`, () => {
    const base = song("musica-a", "Manhã raiando");
    const file = JSON.parse(
      serializeBackup(
        {
          songs: [base],
          setlist: ["musica-a"],
          settings: DEFAULT_SETTINGS,
          services: [
            createServicePlan(
              { id: "culto-1", name: "Culto", items: [songPlanItem(base)] },
              NOW,
            ),
          ],
          activeServiceId: "culto-1",
        },
        NOW,
      ),
    ) as Record<string, unknown>;
    file.version = version;
    delete file.checksum;
    delete file.origin;
    delete file.kind;
    const settings = file.settings as Record<string, unknown>;
    // Áreas que só nasceram depois: o backup da época não as tinha.
    if (version < 6) delete settings.bible;
    if (version < 8) {
      delete settings.stageMonitor;
      delete settings.remote;
    }
    if (version < 9) delete settings.stream;
    if (version < 10) delete settings.sync;
    delete settings.backup;
    if (version <= 2) {
      delete file.services;
      delete file.activeServiceId;
    }
    const parsed = parseBackup(JSON.stringify(file));
    assert.equal(parsed.ok, true, `v${version}`);
    if (!parsed.ok) return;
    assert.equal(parsed.version, version);
    assert.equal(parsed.checksumValid, null);
    assert.equal(parsed.data.songs[0]?.title, "Manhã raiando");
    assert.deepEqual(parsed.data.setlist, ["musica-a"]);
    assert.ok(parsed.data.services.length >= 1);
    assert.equal(parsed.data.backupAbsent, true);
    if (version < 6) assert.equal(parsed.data.bibleAbsent, true);
    if (version < 8) {
      assert.equal(parsed.data.stageAbsent, true);
      assert.equal(parsed.data.remoteAbsent, true);
    }
    if (version < 9) assert.equal(parsed.data.streamAbsent, true);
    if (version < 10) assert.equal(parsed.data.syncAbsent, true);
  });
}

test("backup de versão futura é recusado com orientação, sem importar metade", () => {
  const file = JSON.parse(
    serializeBackup(
      { songs: [], setlist: [], settings: DEFAULT_SETTINGS, services: [], activeServiceId: null },
      NOW,
    ),
  ) as Record<string, unknown>;
  file.version = 99;
  const parsed = parseBackup(JSON.stringify(file));
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.match(parsed.error, /não suportada \(99\)/);
});

// ------------------------------------------- projeção antiga/ordenação

for (let version = 1; version <= 10; version += 1) {
  test(`estado de projeção antigo v${version} lê e normaliza para v12 com padrões seguros`, () => {
    const parsed = parseProjectionState({
      version,
      phrase: "Frase antiga",
      nextPhrase: "",
      songTitle: "Música antiga",
      themeIndex: 0,
      wordMs: 420,
      emergency: false,
      phraseKey: "k-antiga",
      updatedAt: 1000,
    });
    assert.ok(parsed, `v${version}`);
    assert.equal(parsed.version, 14); // adendo D33: estado normaliza para v14
    assert.equal(parsed.phrase, "Frase antiga");
    assert.equal(parsed.displayMode, "content");
    assert.equal(parsed.frozen, false);
    assert.ok(parsed.stage);
    assert.ok(parsed.stream);
    assert.ok(parsed.outputs);
  });
}

function state(overrides: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 11,
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 1000,
    ...overrides,
  };
}

test("ordenação da projeção: seq manda na sessão, relógio entre sessões, legado não trava", () => {
  const current = state({ session: "aba-1", seq: 5, updatedAt: 5000 });
  assert.equal(
    shouldAcceptProjectionState(current, state({ session: "aba-1", seq: 4, updatedAt: 9000 })),
    false,
  );
  assert.equal(
    shouldAcceptProjectionState(current, state({ session: "aba-1", seq: 6, updatedAt: 1000 })),
    true,
  );
  assert.equal(
    shouldAcceptProjectionState(current, state({ session: "aba-2", seq: 1, updatedAt: 4000 })),
    false,
  );
  assert.equal(
    shouldAcceptProjectionState(current, state({ session: "aba-2", seq: 1, updatedAt: 6000 })),
    true,
  );
  assert.equal(shouldAcceptProjectionState(state({ updatedAt: 0 }), state({ updatedAt: 0 })), true);
});

// ------------------------------------------------ biblioteca grande

test("biblioteca com 2.500 músicas: busca sem acento, filtro e duplicadas sem travar", () => {
  const many: Song[] = Array.from({ length: 2500 }, (_, index) =>
    song(`musica-${index}`, `Cântico número ${index}`, {
      categories: [index % 2 === 0 ? "Louvor" : "Adoração"],
      favorite: index === 2499,
    }),
  );
  many.push(song("alvo", "Ação de graças no coração"));
  const found = filterSongs(many, { query: "acao coracao" });
  assert.deepEqual(found.map((entry) => entry.id), ["alvo"]);
  assert.equal(filterSongs(many, { category: "adoracao" }).length, 1250);
  assert.deepEqual(
    filterSongs(many, { view: "favoritas" }).map((entry) => entry.id),
    ["musica-2499"],
  );
  const duplicates = findDuplicates(
    [song("copia", "Acao de gracas no coracao"), song("nova", "Cântico inédito")],
    many,
  );
  assert.deepEqual(duplicates.map((entry) => entry.id), ["copia"]);
});

test("setlist com órfãos, duplicados e arquivada poda sem mover o item errado", () => {
  const songs = [song("a", "A"), song("b", "B"), song("c", "C", { archived: true })];
  assert.deepEqual(pruneSetlist(["x", "a", "a", "c", "b"], songs), ["a", "b"]);
  assert.deepEqual(reorderSetlist(["x", "a", "c", "b"], songs, 1, 0), ["b", "a"]);
});

// ------------------------------------------------ letras e caracteres

test("letra muito longa: 500 linhas e linha gigante quebram em frases projetáveis", () => {
  const lines = Array.from({ length: 500 }, (_, index) => `Linha ${index} do cântico`);
  const phrases = parseLyrics(`[Verso]\n${lines.join("\n")}`);
  assert.equal(phrases.length, 500);
  const giant = parseLyrics("palavra ".repeat(300).trim());
  assert.ok(giant.length > 10);
  assert.ok(giant.every((phrase) => phrase.text.length <= 100));
  const noSpaces = parseLyrics("a".repeat(1000));
  assert.ok(noSpaces.every((phrase) => phrase.text.length <= 100));
  assert.equal(noSpaces.map((phrase) => phrase.text).join("").length, 1000);
});

test("acentos, emoji e símbolos sobrevivem à letra, à busca e ao backup", () => {
  const title = "Coração 🎵 — ação & fé!";
  const entry = song("especial", title, {
    phrases: parseLyrics("[Refrão]\nAleluia 🙌 coração aceso — 100% Teu!"),
  });
  assert.equal(foldText("Coração 🎵"), "coracao 🎵");
  assert.deepEqual(
    filterSongs([entry], { query: "coracao acao" }).map((item) => item.id),
    ["especial"],
  );
  assert.match(phrasesToLyrics(entry.phrases), /🙌/);
  const parsed = parseBackup(
    serializeBackup(
      { songs: [entry], setlist: ["especial"], settings: DEFAULT_SETTINGS, services: [], activeServiceId: null },
      NOW,
    ),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.songs[0]?.title, title);
    assert.match(parsed.data.songs[0]?.phrases[0]?.text ?? "", /🙌/);
  }
  // Editar a frase muda a chave (animação recomeça consistente).
  const before = buildPhraseKey({ songId: "especial", phraseIndex: 0, phraseText: "Aleluia 🙌" });
  const after = buildPhraseKey({ songId: "especial", phraseIndex: 0, phraseText: "Aleluia 🙌🙌" });
  assert.notEqual(before, after);
});

test("frase longa desce de faixa de fonte e palavras reveladas têm teto", () => {
  assert.equal(phraseSizeTier("Frase curta"), 0);
  assert.equal(phraseSizeTier("x".repeat(200)), 4);
  assert.equal(clampRevealed(99, 5), 5);
  assert.equal(clampRevealed(0, 5), 1);
  assert.equal(clampRevealed(Number.NaN, 5), 1);
  assert.equal(clampRevealed(3, 0), 0);
});

// ------------------------------------------------ datas e fusos

test("virada de dia/mês/ano: nome do backup, lixeira, contagem e lembrete", () => {
  // Data local construída por componentes: independe do fuso da máquina.
  assert.equal(backupFileName(new Date(2026, 11, 31, 23, 59)), "louvorpro-backup-2026-12-31.json");
  assert.equal(backupFileName(new Date(2027, 0, 1, 0, 1)), "louvorpro-backup-2027-01-01.json");
  assert.equal(backupFileName(new Date(2028, 1, 29, 12, 0)), "louvorpro-backup-2028-02-29.json");

  const trashed = song("lixo", "Na lixeira", { deletedAt: "2026-12-20T18:00:00.000Z" });
  assert.equal(trashDaysLeft(trashed, new Date("2026-12-20T18:00:00.000Z")), 30);
  assert.equal(trashDaysLeft(trashed, new Date("2027-01-19T18:00:00.000Z")), 0);
  assert.equal(trashDaysLeft(song("viva", "Viva")), null);

  // Contagem que atravessa a meia-noite é só aritmética de instante.
  const start = Date.parse("2026-12-31T23:59:30.000Z");
  const ends = countdownEndsAt(start, 60);
  assert.equal(countdownRemainingSec(ends, start + 45_000), 15);
  assert.equal(countdownRemainingSec(ends, ends + 5_000), 0);
  assert.equal(formatCountdown(3661), "1:01:01");

  const decision = backupReminderDecision({
    settings: { ...defaultBackupSettings(), reminderEnabled: true, reminderIntervalDays: 14 },
    state: { lastExportAt: "2026-12-20T18:00:00.000Z", snoozedUntil: null },
    hasData: true,
    nowMs: Date.parse("2027-01-03T18:00:00.000Z"),
  });
  assert.deepEqual(decision, { due: true, daysSinceExport: 14 });
});

test("cultos ordenam certo atravessando mês e ano; histórico do mais recente", () => {
  const services = [
    createServicePlan({ id: "jan", name: "Janeiro", date: "2027-01-03", time: "18:00" }, NOW),
    createServicePlan({ id: "dez", name: "Dezembro", date: "2026-12-27", time: "18:00" }, NOW),
    createServicePlan({ id: "sem-data", name: "Sem data" }, NOW),
    createServicePlan(
      { id: "feito-velho", name: "Velho", completedAt: "2026-12-13T20:00:00.000Z" },
      NOW,
    ),
    createServicePlan(
      { id: "feito-novo", name: "Novo", completedAt: "2027-01-03T20:00:00.000Z" },
      NOW,
    ),
  ];
  assert.deepEqual(
    upcomingServices(services).map((entry) => entry.id),
    ["dez", "jan", "sem-data"],
  );
  assert.deepEqual(
    completedServices(services).map((entry) => entry.id),
    ["feito-novo", "feito-velho"],
  );
});

// ------------------------------------- sem microfone, rede ou conta

test("sem microfone: o rótulo diz a verdade e o culto segue sem áudio", () => {
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: false, micError: "negado" }),
    "Microfone sem acesso",
  );
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: false, micError: null, inputKind: "line" }),
    "Aguardando linha da mesa",
  );
  assert.equal(audioStatusLabel({ mode: "off", micActive: false, micError: "negado" }), "Áudio desligado");
  assert.equal(audioStatusLabel({ mode: "demo", micActive: false, micError: null, bpm: 72 }), "Metrônomo · 72 BPM");
});

test("sem rede e sem conta: estado de conexão honesto em cada combinação", () => {
  assert.equal(
    resolveConnectionState({ navigatorOnline: false, cloudConfigured: false, loggedIn: false, serverReachable: null }),
    "offline",
  );
  assert.equal(
    resolveConnectionState({ navigatorOnline: true, cloudConfigured: false, loggedIn: false, serverReachable: null }),
    "nuvem-desligada",
  );
  assert.equal(
    resolveConnectionState({ navigatorOnline: true, cloudConfigured: true, loggedIn: false, serverReachable: true }),
    "sem-conta",
  );
  assert.equal(
    resolveConnectionState({ navigatorOnline: true, cloudConfigured: true, loggedIn: true, serverReachable: false }),
    "servidor-inacessivel",
  );
  assert.equal(
    resolveConnectionState({ navigatorOnline: true, cloudConfigured: true, loggedIn: true, serverReachable: true }),
    "online",
  );
});
