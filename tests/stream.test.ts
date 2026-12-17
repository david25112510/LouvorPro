import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBackup, serializeBackup } from "../lib/backup";
import {
  aspectRatio,
  chromaColor,
  defaultOutputConfig,
  fitAspectBox,
  normalizeOutputConfig,
} from "../lib/outputs";
import { DEFAULT_LIVE_COMMANDS, resolveLiveState } from "../lib/operator";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parseProjectionState,
  parseStoredSnapshot,
  settingsSchema,
} from "../lib/schemas";
import {
  defaultStreamSettings,
  effectiveSafeInsets,
  isStreamMode,
  lowerThirdBox,
  lowerThirdInvadesSafeArea,
  mergeStreamProjection,
  normalizeStreamColor,
  normalizeStreamCredits,
  normalizeStreamProjection,
  normalizeStreamSettings,
  resolveStreamScene,
  STREAM_MODES,
  streamBarCss,
  streamCreditsLine,
  streamPageBackground,
  streamSafePreset,
  streamViewModel,
  withStreamSettings,
} from "../lib/stream";
import type { ProjectionState } from "../lib/types";

/**
 * Fase 13 (transmissão e streaming, decisão D22): modos da live,
 * lower-third configurável, áreas seguras/proporções, créditos,
 * isolamento (mensagem do palco fora da transmissão), migração/clamp
 * e retrocompatibilidade de Settings/backup/estado v10.
 */

function liveState(patch: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 10,
    phrase: "Grandes coisas fez o Senhor",
    nextPhrase: "Por isso estamos alegres",
    songTitle: "Grandes Coisas",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "frase-1",
    updatedAt: 1000,
    displayMode: "content",
    ...patch,
  };
}

// ------------------------------------------------------------------ modos

test("modos da transmissão: cinco modos válidos, resto recusado", () => {
  assert.deepEqual([...STREAM_MODES], [
    "lower-third",
    "fullscreen",
    "verse",
    "notice",
    "waiting",
  ]);
  for (const mode of STREAM_MODES) assert.equal(isStreamMode(mode), true);
  assert.equal(isStreamMode("telão"), false);
  assert.equal(isStreamMode(undefined), false);
});

test("padrão preserva o lower-third clássico da Fase 7", () => {
  const settings = defaultStreamSettings();
  assert.equal(settings.mode, "lower-third");
  assert.equal(settings.anchor, "bottom-center");
  assert.equal(settings.barBackground, "solid");
  assert.equal(settings.barOpacity, 0.55);
  assert.equal(settings.showSongTitle, true);
  assert.equal(settings.showBibleReference, true);
  assert.equal(settings.animation, "fade");
  assert.equal(settings.showSafeGuides, false);
});

test("cena por modo: lower-third chaveado, tela cheia/espera com tema", () => {
  const base = {
    noticeStyle: "overlay" as const,
    emergency: false,
    displayMode: "content" as const,
    hasBible: false,
    outputBackground: "transparent" as const,
  };
  assert.deepEqual(resolveStreamScene({ ...base, mode: "lower-third" }), {
    kind: "lower-third",
    pageBackground: "transparent",
  });
  assert.deepEqual(resolveStreamScene({ ...base, mode: "fullscreen" }), {
    kind: "fullscreen",
    pageBackground: "theme",
  });
  assert.deepEqual(resolveStreamScene({ ...base, mode: "waiting" }), {
    kind: "waiting",
    pageBackground: "theme",
  });
  assert.deepEqual(resolveStreamScene({ ...base, mode: "notice" }), {
    kind: "notice",
    pageBackground: "transparent",
  });
  assert.deepEqual(
    resolveStreamScene({
      ...base,
      mode: "notice",
      noticeStyle: "fullscreen",
    }),
    { kind: "notice", pageBackground: "theme" },
  );
});

test("versículo em destaque sem versículo cai para letra em tela cheia", () => {
  const base = {
    mode: "verse" as const,
    noticeStyle: "overlay" as const,
    emergency: false,
    displayMode: "content" as const,
    outputBackground: "chroma-green" as const,
  };
  assert.equal(
    resolveStreamScene({ ...base, hasBible: true }).kind,
    "verse",
  );
  const fallback = resolveStreamScene({ ...base, hasBible: false });
  assert.equal(fallback.kind, "fullscreen");
  assert.equal(fallback.pageBackground, "theme");
});

test("emergência, tela preta e ocultar limpam a live em qualquer modo", () => {
  for (const mode of STREAM_MODES) {
    const emergency = resolveStreamScene({
      mode,
      noticeStyle: "overlay",
      emergency: true,
      displayMode: "content",
      hasBible: true,
      outputBackground: "transparent",
    });
    assert.equal(emergency.kind, "clean", mode);
    const hidden = resolveStreamScene({
      mode,
      noticeStyle: "overlay",
      emergency: false,
      displayMode: "hidden",
      hasBible: true,
      outputBackground: "transparent",
    });
    assert.equal(hidden.kind, "clean", mode);
  }
  // Tela preta sobre o vídeo é "nada"; em fundo de tema é preto real.
  assert.deepEqual(
    resolveStreamScene({
      mode: "lower-third",
      noticeStyle: "overlay",
      emergency: false,
      displayMode: "black",
      hasBible: false,
      outputBackground: "chroma-magenta",
    }),
    { kind: "clean", pageBackground: "chroma-magenta" },
  );
  assert.deepEqual(
    resolveStreamScene({
      mode: "fullscreen",
      noticeStyle: "overlay",
      emergency: false,
      displayMode: "black",
      hasBible: false,
      outputBackground: "theme",
    }),
    { kind: "clean", pageBackground: "black" },
  );
  // Logo do telão vira a cena logo/espera com tema.
  assert.deepEqual(
    resolveStreamScene({
      mode: "lower-third",
      noticeStyle: "overlay",
      emergency: false,
      displayMode: "logo",
      hasBible: false,
      outputBackground: "transparent",
    }),
    { kind: "logo", pageBackground: "theme" },
  );
});

test("fundo da página: overlay segue a saída, tela cheia força tema", () => {
  assert.equal(
    streamPageBackground({
      mode: "lower-third",
      noticeStyle: "overlay",
      outputBackground: "chroma-blue",
    }),
    "chroma-blue",
  );
  assert.equal(
    streamPageBackground({
      mode: "verse",
      noticeStyle: "overlay",
      outputBackground: "transparent",
    }),
    "theme",
  );
  assert.equal(chromaColor("chroma-blue"), "#0000ff");
});

// ------------------------------------------------------- lower-third/fundo

test("geometria da faixa: âncoras, margens e teto dentro da caixa", () => {
  const settings = withStreamSettings(defaultStreamSettings(), {
    anchor: "bottom-left",
    widthPercent: 60,
    heightPercent: 20,
    marginXPercent: 5,
    marginYPercent: 6,
  });
  assert.deepEqual(lowerThirdBox(settings), {
    leftPercent: 5,
    topPercent: 74,
    widthPercent: 60,
    minHeightPercent: 20,
  });
  const right = lowerThirdBox({ ...settings, anchor: "top-right" });
  assert.equal(right.leftPercent, 35);
  assert.equal(right.topPercent, 6);
  const center = lowerThirdBox({ ...settings, anchor: "bottom-center" });
  assert.equal(center.leftPercent, 20);
  // Largura + margens nunca estouram a caixa.
  const wide = lowerThirdBox({
    ...settings,
    widthPercent: 100,
    marginXPercent: 20,
  });
  assert.equal(wide.widthPercent, 60);
  assert.ok(wide.leftPercent + wide.widthPercent <= 100);
});

test("fundo da faixa: sólido com opacidade, transparente e chromas", () => {
  const settings = defaultStreamSettings();
  assert.equal(streamBarCss(settings), "rgba(11, 16, 32, 0.55)");
  assert.equal(
    streamBarCss({ ...settings, barBackground: "transparent" }),
    "transparent",
  );
  assert.equal(
    streamBarCss({ ...settings, barBackground: "chroma-green" }),
    "#00b140",
  );
  assert.equal(
    streamBarCss({ ...settings, barBackground: "chroma-magenta" }),
    "#ff00ff",
  );
  assert.equal(
    streamBarCss({ ...settings, barBackground: "chroma-blue" }),
    "#0000ff",
  );
});

// ------------------------------------------------- áreas seguras/proporções

test("áreas seguras por plataforma: vertical protege base e direita", () => {
  const youtube = streamSafePreset("youtube");
  assert.equal(youtube.aspect, "16:9");
  assert.ok(youtube.insets.bottom > youtube.insets.top);
  for (const id of ["youtube-shorts", "instagram", "tiktok"] as const) {
    const preset = streamSafePreset(id);
    assert.equal(preset.aspect, "9:16", id);
    assert.ok(preset.insets.bottom >= 22, id);
    assert.ok(preset.insets.right >= 14, id);
  }
  assert.deepEqual(streamSafePreset("none").insets, {
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  });
});

test("recuo efetivo é o maior entre guia da plataforma e área da saída", () => {
  const insets = effectiveSafeInsets({
    preset: "tiktok",
    safeMarginXPercent: 6,
    safeMarginYPercent: 30,
  });
  assert.equal(insets.left, 6); // saída manda
  assert.equal(insets.right, 15); // guia manda
  assert.equal(insets.bottom, 30); // saída manda
  assert.equal(insets.top, 30);
});

test("faixa na base invade a zona do TikTok; subir a margem resolve", () => {
  const settings = defaultStreamSettings();
  const insets = effectiveSafeInsets({
    preset: "tiktok",
    safeMarginXPercent: 4,
    safeMarginYPercent: 4,
  });
  assert.equal(lowerThirdInvadesSafeArea(settings, insets), true);
  const raised = withStreamSettings(settings, {
    marginYPercent: 20,
    heightPercent: 12,
    widthPercent: 70,
    anchor: "bottom-left",
  });
  // Base da faixa em 100-20=80% > 100-24=76%: ainda invade; margem
  // maior que o recuo da plataforma tira a faixa da zona coberta.
  assert.equal(lowerThirdInvadesSafeArea(raised, insets), true);
  const safe = withStreamSettings(raised, { anchor: "top-left" });
  assert.equal(lowerThirdInvadesSafeArea(safe, insets), false);
});

test("proporções verticais/quadradas da saída (9:16, 1:1, 4:5)", () => {
  const stream = defaultOutputConfig("stream");
  assert.equal(aspectRatio({ ...stream, aspect: "9:16" }), 9 / 16);
  assert.equal(aspectRatio({ ...stream, aspect: "1:1" }), 1);
  assert.equal(aspectRatio({ ...stream, aspect: "4:5" }), 4 / 5);
  // Caixa 9:16 dentro de janela 16:9: pillarbox centrado, sem corte.
  const box = fitAspectBox(1920, 1080, { ...stream, aspect: "9:16" });
  assert.equal(box.height, 1080);
  assert.equal(Math.round(box.width), 608);
  assert.ok(box.offsetX > 0);
  // Configuração antiga continua válida; nova saneia.
  assert.equal(
    normalizeOutputConfig("stream", { aspect: "9:16" }).aspect,
    "9:16",
  );
  assert.equal(
    normalizeOutputConfig("stream", { background: "chroma-blue" })
      .background,
    "chroma-blue",
  );
});

// ----------------------------------------------------------------- créditos

test("créditos: só o cadastrado, respeitando os interruptores", () => {
  const credits = normalizeStreamCredits({
    title: "Grandes Coisas",
    artist: "Ministério de Louvor",
    composers: ["Ana Silva", "ana silva", "João Souza"],
    ccli: "1234567",
    copyright: "© Editora Exemplo",
  });
  assert.deepEqual(credits?.composers, ["Ana Silva", "João Souza"]);
  const settings = defaultStreamSettings();
  assert.equal(
    streamCreditsLine(credits, settings),
    "Grandes Coisas · Ana Silva, João Souza · CCLI 1234567 · © Editora Exemplo",
  );
  assert.equal(
    streamCreditsLine(credits, { ...settings, showSongTitle: false }),
    "Ana Silva, João Souza · CCLI 1234567 · © Editora Exemplo",
  );
  assert.equal(
    streamCreditsLine(credits, { ...settings, showComposers: false }),
    "Grandes Coisas",
  );
  assert.equal(
    streamCreditsLine(credits, {
      showSongTitle: false,
      showComposers: false,
    }),
    null,
  );
  // Sem compositores, o artista entra; sem título, não há créditos.
  assert.equal(
    streamCreditsLine(
      normalizeStreamCredits({ title: "X", artist: "Coral" }),
      settings,
    ),
    "X · Coral",
  );
  assert.equal(normalizeStreamCredits({ composers: ["Ana"] }), undefined);
  assert.equal(streamCreditsLine(undefined, settings), null);
});

// ------------------------------------------------------------- isolamento

test("isolamento: mensagem do palco e remoto nunca entram na live", () => {
  const state = liveState({
    stage: {
      layout: "letra",
      showClock: true,
      showTimer: true,
      showNextItem: true,
      showKeyBpm: true,
      showSection: true,
      overtimeAlert: true,
      message: {
        id: "msg-1",
        text: "SEGREDO DO PALCO: repetir o refrão",
        sentAt: 1,
        expiresAt: 999999,
      },
    },
    remote: {
      connectedDevices: 2,
      pendingDevices: 1,
      lastCommandLabel: "Avançar (Celular do ministro)",
    },
    stream: {
      settings: defaultStreamSettings(),
      credits: { title: "Grandes Coisas", composers: ["Ana Silva"] },
    },
  });
  const view = streamViewModel(state, "transparent");
  const serialized = JSON.stringify(view);
  assert.equal(serialized.includes("SEGREDO DO PALCO"), false);
  assert.equal(serialized.includes("Celular do ministro"), false);
  assert.equal("stage" in view, false);
  assert.equal("remote" in view, false);
  assert.equal(view.phrase, "Grandes coisas fez o Senhor");
  assert.equal(view.creditsLine, "Grandes Coisas · Ana Silva");
});

test("emergência limpa até a frase do modelo da transmissão", () => {
  const view = streamViewModel(
    liveState({
      emergency: true,
      bible: {
        label: "João 3:16",
        version: "Bíblia Livre (BLIVRE)",
        credit: "Crédito",
        pages: [[{ number: 16, text: "Porque Deus amou…" }]],
        pageIndex: 0,
      },
      stream: {
        settings: { ...defaultStreamSettings(), mode: "verse" },
        countdownEndsAt: 123456,
        credits: { title: "X", composers: [] },
      },
    }),
    "transparent",
  );
  assert.equal(view.scene.kind, "clean");
  assert.equal(view.phrase, "");
  assert.equal(view.bible, undefined);
  assert.equal(view.creditsLine, null);
  assert.equal(view.countdownEndsAt, undefined);
  assert.equal(view.bibleReference, null);
});

test("referência bíblica respeita o interruptor; crédito sempre viaja", () => {
  const bible = {
    label: "Salmos 23:1",
    version: "Bíblia Livre (BLIVRE)",
    credit: "Bíblia Livre © ... CC BY 3.0 BR",
    pages: [[{ number: 1, text: "O Senhor é o meu pastor." }]],
    pageIndex: 0,
  };
  const shown = streamViewModel(
    liveState({
      bible,
      stream: {
        settings: { ...defaultStreamSettings(), mode: "verse" },
      },
    }),
    "transparent",
  );
  assert.equal(shown.bibleReference, "Salmos 23:1");
  assert.equal(shown.bible?.credit, bible.credit);
  const hidden = streamViewModel(
    liveState({
      bible,
      stream: {
        settings: {
          ...defaultStreamSettings(),
          mode: "verse",
          showBibleReference: false,
        },
      },
    }),
    "transparent",
  );
  assert.equal(hidden.bibleReference, null);
  // O crédito da licença continua no modelo mesmo sem referência.
  assert.equal(hidden.bible?.credit, bible.credit);
});

// --------------------------------------------------------- migração/clamp

test("configuração antiga/corrompida migra campo a campo com clamp", () => {
  assert.deepEqual(
    normalizeStreamSettings(undefined),
    defaultStreamSettings(),
  );
  assert.deepEqual(
    normalizeStreamSettings("lixo"),
    defaultStreamSettings(),
  );
  const partial = normalizeStreamSettings({
    mode: "waiting",
    anchor: "canto",
    widthPercent: 500,
    heightPercent: 1,
    barOpacity: 7,
    barColor: "#ABC",
    textColor: "vermelho",
    fontScale: 0.1,
    fontWeight: 5000,
    animationMs: 99999,
    countdownMinutes: 0,
    noticeTitle: "  Intervalo  ",
    showSongTitle: "sim",
  });
  assert.equal(partial.mode, "waiting");
  assert.equal(partial.anchor, "bottom-center");
  assert.equal(partial.widthPercent, 100);
  assert.equal(partial.heightPercent, 8);
  assert.equal(partial.barOpacity, 1);
  assert.equal(partial.barColor, "#aabbcc");
  assert.equal(partial.textColor, "#ffffff");
  assert.equal(partial.fontScale, 0.5);
  assert.equal(partial.fontWeight, 900);
  assert.equal(partial.animationMs, 1200);
  assert.equal(partial.countdownMinutes, 1);
  assert.equal(partial.noticeTitle, "Intervalo");
  assert.equal(partial.showSongTitle, true);
  // Texto vazio informado é respeitado (apagar o aviso é válido).
  assert.equal(normalizeStreamSettings({ noticeMessage: "" }).noticeMessage, "");
  assert.equal(normalizeStreamColor("#FDE68A", "#000000"), "#fde68a");
  assert.equal(normalizeStreamColor("rgb(1,2,3)", "#000000"), "#000000");
});

test("withStreamSettings troca campos saneando sem perder os demais", () => {
  const next = withStreamSettings(defaultStreamSettings(), {
    mode: "notice",
    widthPercent: 10,
  });
  assert.equal(next.mode, "notice");
  assert.equal(next.widthPercent, 40);
  assert.equal(next.waitingTitle, defaultStreamSettings().waitingTitle);
});

test("settings antigas ganham transmissão padrão; schema preserva ausência", () => {
  const clamped = clampSettings({
    themeIndex: 1,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.deepEqual(clamped.stream, defaultStreamSettings());

  const parsed = settingsSchema.safeParse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    // Ausente = undefined: a nuvem não apaga a configuração gravada.
    assert.equal(parsed.data.stream, undefined);
  }
  const withStream = settingsSchema.safeParse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
    stream: { mode: "fullscreen", widthPercent: 999 },
  });
  assert.equal(withStream.success, true);
  if (withStream.success) {
    assert.equal(withStream.data.stream?.mode, "fullscreen");
    assert.equal(withStream.data.stream?.widthPercent, 100);
  }
});

test("aba/snapshot antigos sinalizam streamAbsent para preservar o atual", () => {
  const snapshot = parseStoredSnapshot({
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    updatedAt: new Date(0).toISOString(),
  });
  assert.equal(snapshot?.streamAbsent, true);
  assert.deepEqual(snapshot?.settings.stream, defaultStreamSettings());

  const message = parseLocalStateMessage({
    type: "local-state",
    originId: "aba-antiga",
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 0,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    sentAt: 1,
  });
  assert.equal(message?.streamAbsent, true);
});

test("backup atual carrega a transmissão; backup antigo sinaliza ausência", () => {
  const settings = {
    ...DEFAULT_SETTINGS,
    stream: withStreamSettings(DEFAULT_SETTINGS.stream, {
      mode: "waiting",
      waitingTitle: "Igreja Exemplo",
      safePreset: "tiktok",
    }),
  };
  const text = serializeBackup({
    songs: [],
    setlist: [],
    settings,
    services: [],
    activeServiceId: null,
  });
  const file = JSON.parse(text) as { version: number };
  assert.equal(file.version, 11); // Fase 19: backup v11
  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.streamAbsent, false);
    assert.equal(parsed.data.settings.stream.mode, "waiting");
    assert.equal(parsed.data.settings.stream.waitingTitle, "Igreja Exemplo");
    assert.equal(parsed.data.settings.stream.safePreset, "tiktok");
  }
  // Backup v8 (sem stream nas preferências) continua importável.
  const old = JSON.parse(text) as Record<string, unknown>;
  old.version = 8;
  // Arquivo antigo de verdade não tinha soma/origem/tipo (Fase 19).
  delete old.checksum;
  delete old.origin;
  delete old.kind;
  const oldSettings = { ...(old.settings as Record<string, unknown>) };
  delete oldSettings.stream;
  old.settings = oldSettings;
  const oldParsed = parseBackup(JSON.stringify(old));
  assert.equal(oldParsed.ok, true);
  if (oldParsed.ok) {
    assert.equal(oldParsed.data.streamAbsent, true);
    assert.deepEqual(oldParsed.data.settings.stream, defaultStreamSettings());
  }
});

// ------------------------------------------------------ estado v10 ao vivo

test("ProjectionState v10: transmissão saneada; antigo ganha padrão", () => {
  const parsed = parseProjectionState(
    liveState({
      stream: {
        settings: {
          ...defaultStreamSettings(),
          mode: "notice",
          widthPercent: 999,
        },
        countdownEndsAt: 1893456000000,
        credits: { title: "Grandes Coisas", composers: ["Ana Silva"] },
      },
    }),
  );
  assert.equal(parsed?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed?.stream?.settings.mode, "notice");
  assert.equal(parsed?.stream?.settings.widthPercent, 100);
  assert.equal(parsed?.stream?.countdownEndsAt, 1893456000000);
  assert.equal(parsed?.stream?.credits?.title, "Grandes Coisas");

  // Estado v1 (sem stream) continua válido e ganha o padrão.
  const old = parseProjectionState({
    phrase: "Aleluia",
    nextPhrase: "",
    songTitle: "Hino",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k1",
    updatedAt: 1,
  });
  assert.equal(old?.version, 14); // adendo D33: estado normaliza para v14
  assert.deepEqual(old?.stream?.settings, defaultStreamSettings());
  assert.equal(old?.stream?.countdownEndsAt, undefined);
  assert.equal(old?.stream?.credits, undefined);

  // Campo quebrado não derruba o estado.
  const broken = parseProjectionState({
    ...liveState(),
    stream: { settings: "lixo", countdownEndsAt: "amanhã", credits: 42 },
  });
  assert.deepEqual(broken?.stream?.settings, defaultStreamSettings());
  assert.equal(broken?.stream?.countdownEndsAt, undefined);
});

test("merge: modo/contagem imediatos, créditos do conteúdo ao vivo", () => {
  const content = normalizeStreamProjection({
    settings: { mode: "lower-third" },
    credits: { title: "Música ao vivo", composers: [] },
  });
  const merged = mergeStreamProjection(content, {
    settings: { ...defaultStreamSettings(), mode: "waiting" },
    countdownEndsAt: 5000,
  });
  assert.equal(merged.settings.mode, "waiting");
  assert.equal(merged.countdownEndsAt, 5000);
  assert.equal(merged.credits?.title, "Música ao vivo");
  // Sem parte imediata, vale o conteúdo; contagem inválida some.
  assert.equal(mergeStreamProjection(content, undefined).settings.mode, "lower-third");
  assert.equal(
    mergeStreamProjection(content, {
      settings: defaultStreamSettings(),
      countdownEndsAt: -1,
    }).countdownEndsAt,
    undefined,
  );
});

test("alternar a live vale em prévia/congelado sem afetar o telão", () => {
  const preview = liveState({
    phrase: "Frase da prévia",
    stream: {
      settings: defaultStreamSettings(),
      credits: { title: "Prévia", composers: [] },
    },
  });
  const live = liveState({
    phrase: "Frase no telão",
    stream: {
      settings: defaultStreamSettings(),
      credits: { title: "Ao vivo", composers: [] },
    },
  });
  const resolved = resolveLiveState({
    preview,
    live,
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    churchLogoDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    stream: {
      settings: { ...defaultStreamSettings(), mode: "waiting" },
      countdownEndsAt: 9999,
    },
  });
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
  // Telão congelado/prévia: conteúdo não muda…
  assert.equal(resolved.phrase, "Frase no telão");
  // …mas a transmissão alterna na hora, com créditos do ao vivo.
  assert.equal(resolved.stream?.settings.mode, "waiting");
  assert.equal(resolved.stream?.countdownEndsAt, 9999);
  assert.equal(resolved.stream?.credits?.title, "Ao vivo");
  // Logo viaja para a tela de espera sem pôr o telão no modo logo.
  assert.equal(
    resolved.churchLogoDataUrl,
    "data:image/png;base64,iVBORw0KGgo=",
  );
  assert.equal(resolved.displayMode, "content");
});
