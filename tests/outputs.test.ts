import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aspectRatio,
  chromaColor,
  defaultOutputConfig,
  fitAspectBox,
  geometryForScreen,
  isKeyedBackground,
  messageOutputRole,
  normalizeOutputConfig,
  normalizeOutputSettings,
  normalizeWindowGeometries,
  normalizeWindowGeometry,
  outputConnectionStatus,
  outputNeedsAttention,
  outputRoleFromSlug,
  outputWindowName,
  parseScreenDetails,
  phraseFontSizePx,
  safeAreaBox,
  windowFeatures,
  withOutputConfig,
} from "../lib/outputs";
import { DEFAULT_LIVE_COMMANDS, resolveLiveState } from "../lib/operator";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseProjectionMessage,
  parseProjectionState,
  settingsSchema,
} from "../lib/schemas";
import { parseBackup, serializeBackup } from "../lib/backup";
import type { ProjectionState } from "../lib/types";

// ---- Papéis e rotas ----

test("papéis de saída têm rota própria e slug desconhecido é recusado", () => {
  assert.equal(outputRoleFromSlug("palco"), "stage");
  assert.equal(outputRoleFromSlug("transmissao"), "stream");
  assert.equal(outputRoleFromSlug("celular"), "mobile");
  assert.equal(outputRoleFromSlug("telão"), null);
  assert.equal(outputRoleFromSlug(undefined), null);
  assert.equal(outputWindowName("main"), "louvorpro-projecao");
  assert.equal(outputWindowName("stage"), "louvorpro-projecao-stage");
  // Mensagem antiga sem papel conta como telão principal.
  assert.equal(messageOutputRole(undefined), "main");
  assert.equal(messageOutputRole("stream"), "stream");
  assert.equal(messageOutputRole("roxo"), "main");
});

test("padrões por papel: telão como sempre, transmissão lower-third transparente", () => {
  const main = defaultOutputConfig("main");
  assert.equal(main.aspect, "auto");
  assert.equal(main.fontScale, 1);
  assert.equal(main.showNextPhrase, true);
  assert.equal(main.background, "theme");

  const stream = defaultOutputConfig("stream");
  assert.equal(stream.aspect, "16:9");
  assert.equal(stream.background, "transparent");
  assert.equal(stream.verticalAlign, "bottom");
  assert.equal(stream.showNextPhrase, false);

  const stage = defaultOutputConfig("stage");
  assert.equal(stage.showNextPhrase, true);
  assert.equal(defaultOutputConfig("mobile").aspect, "auto");
});

// ---- Migração/clamp da configuração ----

test("configuração antiga ou corrompida migra para padrões por papel", () => {
  assert.deepEqual(normalizeOutputSettings(undefined), {
    main: defaultOutputConfig("main"),
    stage: defaultOutputConfig("stage"),
    stream: defaultOutputConfig("stream"),
    mobile: defaultOutputConfig("mobile"),
  });
  assert.deepEqual(normalizeOutputSettings("lixo").main, defaultOutputConfig("main"));

  const partial = normalizeOutputSettings({
    main: { aspect: "4:3", fontScale: 99, safeMarginXPercent: -5, align: "roxo" },
    stream: { background: "chroma-green", mirror: "sim" },
  });
  assert.equal(partial.main.aspect, "4:3");
  assert.equal(partial.main.fontScale, 2); // clamp
  assert.equal(partial.main.safeMarginXPercent, 0); // clamp
  assert.equal(partial.main.align, "center"); // inválido volta ao padrão
  assert.equal(partial.stream.background, "chroma-green");
  assert.equal(partial.stream.mirror, false); // tipo errado volta ao padrão
  assert.equal(partial.stage.aspect, "auto"); // papel ausente ganha padrão
});

test("withOutputConfig troca uma saída saneando e sem tocar nas outras", () => {
  const next = withOutputConfig(DEFAULT_SETTINGS.outputs, "main", {
    aspect: "custom",
    customWidth: 32,
    customHeight: 9,
    fontScale: 0.1,
  });
  assert.equal(next.main.aspect, "custom");
  assert.equal(next.main.customWidth, 32);
  assert.equal(next.main.fontScale, 0.5);
  assert.deepEqual(next.stream, DEFAULT_SETTINGS.outputs.stream);
});

test("settings antigas ganham saídas padrão; schema aceita e saneia", () => {
  const clamped = clampSettings({
    themeIndex: 1,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.deepEqual(clamped.outputs, normalizeOutputSettings(undefined));

  const parsed = settingsSchema.safeParse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
    outputs: { main: { aspect: "21:9", fontScale: 1.5 } },
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.outputs.main.aspect, "21:9");
    assert.equal(parsed.data.outputs.main.fontScale, 1.5);
    assert.equal(parsed.data.outputs.stream.background, "transparent");
  }
});

test("backup preserva a configuração das saídas e backup antigo importa", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    outputs: withOutputConfig(DEFAULT_SETTINGS.outputs, "stage", {
      mirror: true,
      fontScale: 1.4,
    }),
  };
  const restored = parseBackup(
    serializeBackup({
      songs: [],
      setlist: [],
      settings,
      services: [],
      activeServiceId: null,
    }),
  );
  assert.equal(restored.ok, true);
  if (restored.ok) {
    assert.equal(restored.data.settings.outputs.stage.mirror, true);
    assert.equal(restored.data.settings.outputs.stage.fontScale, 1.4);
  }

  const old = parseBackup({
    app: "louvorpro",
    version: 1,
    exportedAt: new Date(0).toISOString(),
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
  });
  assert.equal(old.ok, true);
  if (old.ok) {
    assert.deepEqual(old.data.settings.outputs, normalizeOutputSettings(undefined));
  }
});

// ---- Proporção, área segura e escala ----

test("proporção alvo cabe sem corte (letterbox/pillarbox centrado)", () => {
  const wide = { ...defaultOutputConfig("main"), aspect: "16:9" as const };
  // Janela 4:3 com alvo 16:9: barras em cima/baixo.
  assert.deepEqual(fitAspectBox(1024, 768, wide), {
    width: 1024,
    height: 576,
    offsetX: 0,
    offsetY: 96,
  });
  const classic = { ...defaultOutputConfig("main"), aspect: "4:3" as const };
  // Janela 16:9 com alvo 4:3: barras nas laterais.
  const box = fitAspectBox(1920, 1080, classic);
  assert.equal(box.height, 1080);
  assert.equal(box.width, 1440);
  assert.equal(box.offsetX, 240);
  // Auto preenche; personalizada 32:9; dimensão inválida é segura.
  assert.deepEqual(fitAspectBox(800, 600, defaultOutputConfig("main")), {
    width: 800,
    height: 600,
    offsetX: 0,
    offsetY: 0,
  });
  assert.equal(
    aspectRatio({ ...wide, aspect: "custom", customWidth: 32, customHeight: 9 }),
    32 / 9,
  );
  assert.deepEqual(fitAspectBox(Number.NaN, -1, wide), {
    width: 0,
    height: 0,
    offsetX: 0,
    offsetY: 0,
  });
});

test("área segura recua as margens configuradas sem tamanho negativo", () => {
  const config = {
    ...defaultOutputConfig("main"),
    safeMarginXPercent: 5,
    safeMarginYPercent: 10,
  };
  assert.deepEqual(
    safeAreaBox({ width: 1000, height: 500, offsetX: 100, offsetY: 50 }, config),
    { width: 900, height: 400, offsetX: 150, offsetY: 100 },
  );
  const extreme = normalizeOutputConfig("main", {
    safeMarginXPercent: 25,
    safeMarginYPercent: 25,
  });
  const safe = safeAreaBox({ width: 100, height: 100, offsetX: 0, offsetY: 0 }, extreme);
  assert.ok(safe.width >= 0 && safe.height >= 0);
});

test("escala de fonte segue a caixa e a configuração, com teto pela altura", () => {
  // Telão 16:9 grande: tamanho aprovado (teto da faixa).
  assert.equal(
    phraseFontSizePx({ boxWidth: 1920, boxHeight: 1080, tier: 0, fontScale: 1 }),
    88,
  );
  // Escala configurada multiplica.
  assert.equal(
    phraseFontSizePx({ boxWidth: 1920, boxHeight: 1080, tier: 0, fontScale: 0.5 }),
    44,
  );
  // Caixa 4:3 menor: fonte proporcional à largura da caixa.
  const classic = phraseFontSizePx({
    boxWidth: 1024,
    boxHeight: 768,
    tier: 0,
    fontScale: 1,
  });
  assert.ok(Math.abs(classic - 65.536) < 0.001);
  // Proporção larga e baixa (LED): teto pela altura evita corte
  // vertical mesmo com a largura pedindo a fonte máxima da faixa.
  const led = phraseFontSizePx({
    boxWidth: 3200,
    boxHeight: 400,
    tier: 0,
    fontScale: 1,
  });
  assert.equal(led, 400 * 0.15);
  // Frase longa desce de faixa; escala fora da faixa é saneada.
  assert.ok(
    phraseFontSizePx({ boxWidth: 1920, boxHeight: 1080, tier: 4, fontScale: 1 }) <
      phraseFontSizePx({ boxWidth: 1920, boxHeight: 1080, tier: 0, fontScale: 1 }),
  );
});

test("fundo transparente/chroma só quando configurado", () => {
  assert.equal(isKeyedBackground("theme"), false);
  assert.equal(isKeyedBackground("transparent"), true);
  assert.equal(chromaColor("chroma-green"), "#00b140");
  assert.equal(chromaColor("chroma-magenta"), "#ff00ff");
  assert.equal(chromaColor("transparent"), null);
});

// ---- Conexão/recuperação por saída ----

test("status por saída: aguardando, conectada, reconectando e fechada", () => {
  assert.equal(
    outputConnectionStatus({ lastSeenAt: null, now: 1000 }),
    "aguardando",
  );
  assert.equal(
    outputConnectionStatus({ lastSeenAt: 9000, now: 10000 }),
    "conectada",
  );
  assert.equal(
    outputConnectionStatus({ lastSeenAt: 1000, now: 10000 }),
    "reconectando",
  );
  // Janela conhecida fechada manda, mesmo com heartbeat recente.
  assert.equal(
    outputConnectionStatus({ lastSeenAt: 9999, now: 10000, windowClosed: true }),
    "fechada",
  );
  assert.equal(outputNeedsAttention("fechada"), true);
  assert.equal(outputNeedsAttention("reconectando"), true);
  assert.equal(outputNeedsAttention("conectada"), false);
  assert.equal(outputNeedsAttention("aguardando"), false);
});

test("mensagens de presença carregam papel e o aviso de fechamento", () => {
  assert.equal(
    parseProjectionMessage({
      type: "heartbeat",
      at: 1,
      role: "stage",
      outputId: "saida-stage-1",
    })?.type,
    "heartbeat",
  );
  assert.equal(
    parseProjectionMessage({ type: "bye", at: 1, role: "stream" })?.type,
    "bye",
  );
  assert.equal(
    parseProjectionMessage({
      type: "request-state",
      role: "mobile",
      outputId: "saida-mobile-1",
    })?.type,
    "request-state",
  );
  // Papel inválido é descartado; mensagem antiga continua válida.
  assert.equal(
    parseProjectionMessage({ type: "heartbeat", at: 1, role: "roxo" }),
    null,
  );
  assert.equal(parseProjectionMessage({ type: "heartbeat", at: 1 })?.type, "heartbeat");
});

// ---- ProjectionState v4/v5/v6 retrocompatível ----

test("estado antigo ganha saídas padrão e normaliza para v6", () => {
  const parsed = parseProjectionState({
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
  });
  assert.ok(parsed);
  assert.equal(parsed.version, 14); // adendo D33: estado normaliza para v14
  assert.deepEqual(parsed.outputs, normalizeOutputSettings(undefined));
});

test("estado v4 carrega a configuração das saídas saneada", () => {
  const parsed = parseProjectionState({
    version: 4,
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
    outputs: { stream: { background: "chroma-magenta", fontScale: 99 } },
  });
  assert.ok(parsed);
  assert.equal(parsed.outputs?.stream.background, "chroma-magenta");
  assert.equal(parsed.outputs?.stream.fontScale, 2);
  assert.equal(parsed.outputs?.main.aspect, "auto");
});

test("configuração das saídas vale na hora, mesmo congelado e em prévia", () => {
  const preview: ProjectionState = {
    version: 4,
    phrase: "Nova",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "nova",
    updatedAt: 0,
  };
  const live: ProjectionState = { ...preview, phrase: "Atual", phraseKey: "atual" };
  const outputs = withOutputConfig(DEFAULT_SETTINGS.outputs, "main", {
    aspect: "4:3",
  });
  const resolved = resolveLiveState({
    preview,
    live,
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    outputs,
  });
  assert.equal(resolved.phrase, "Atual"); // conteúdo congelado não muda
  assert.equal(resolved.outputs?.main.aspect, "4:3"); // exibição muda já
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
});

// ---- Janela: geometria lembrada e detecção de telas ----

test("geometria lembrada é saneada e vira recursos do window.open", () => {
  assert.equal(normalizeWindowGeometry(null), null);
  assert.equal(normalizeWindowGeometry({ x: "a" }), null);
  assert.deepEqual(
    normalizeWindowGeometry({ x: 1920, y: 0, width: 1280, height: 720 }),
    { x: 1920, y: 0, width: 1280, height: 720 },
  );
  assert.deepEqual(
    normalizeWindowGeometry({ x: -99999, y: 0, width: 10, height: 99999 }),
    { x: -10000, y: 0, width: 320, height: 4320 },
  );
  assert.deepEqual(
    normalizeWindowGeometries({
      main: { x: 0, y: 0, width: 1280, height: 720 },
      stage: "lixo",
    }),
    { main: { x: 0, y: 0, width: 1280, height: 720 } },
  );
  assert.equal(
    windowFeatures("main", { x: 1920, y: 10, width: 1280, height: 720 }),
    "popup,width=1280,height=720,left=1920,top=10",
  );
  assert.equal(windowFeatures("mobile", null), "popup,width=420,height=780");
});

test("detecção de telas saneia a resposta e cai gracioso sem a API", () => {
  assert.deepEqual(parseScreenDetails(undefined), []);
  assert.deepEqual(parseScreenDetails({ screens: "lixo" }), []);
  const screens = parseScreenDetails({
    screens: [
      {
        label: "Monitor",
        availLeft: 0,
        availTop: 0,
        availWidth: 1920,
        availHeight: 1040,
        isPrimary: true,
        isInternal: true,
      },
      {
        label: "",
        left: 1920,
        top: 0,
        width: 1280,
        height: 720,
        isPrimary: false,
        isInternal: false,
      },
      { label: "Quebrada", width: 0, height: 0 },
    ],
  });
  assert.equal(screens.length, 2);
  assert.equal(screens[0].isPrimary, true);
  assert.equal(screens[1].label, "Tela 2");
  assert.deepEqual(geometryForScreen(screens[1]), {
    x: 1920,
    y: 0,
    width: 1280,
    height: 720,
  });
});
