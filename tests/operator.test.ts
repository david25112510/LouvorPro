import assert from "node:assert/strict";
import { test } from "node:test";
import {
  applyLiveCommand,
  audioStatusLabel,
  DEFAULT_LIVE_COMMANDS,
  DEFAULT_SHORTCUTS,
  hasPendingPreview,
  historyEntryForState,
  isValidLogoDataUrl,
  MAX_LOGO_BYTES,
  normalizeShortcuts,
  normalizeTransition,
  projectionConnectionStatus,
  pushHistory,
  resolveLiveState,
  resolveShortcutAction,
  sectionJumps,
  shortcutLabel,
  validateChurchLogoFile,
  validateShortcutBinding,
  type LiveHistoryEntry,
} from "../lib/operator";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseProjectionMessage,
  parseProjectionState,
  settingsSchema,
} from "../lib/schemas";
import type { ProjectionState } from "../lib/types";

function state(overrides: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 2,
    phrase: "Frase um",
    nextPhrase: "Frase dois",
    songTitle: "Música A",
    section: "Verso",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "a-0",
    updatedAt: 0,
    displayMode: "content",
    frozen: false,
    animationsPaused: false,
    transition: { type: "slide", durationMs: 500 },
    ...overrides,
  };
}

// ---- Prévia × ao vivo ----

test("modo direto: prévia vira ao vivo na hora", () => {
  const live = resolveLiveState({
    preview: state({ phrase: "Nova", phraseKey: "a-1" }),
    live: state(),
    mode: "direct",
    commands: DEFAULT_LIVE_COMMANDS,
  });
  assert.equal(live.phrase, "Nova");
});

test("modo prévia: mexer na prévia não vaza para o telão", () => {
  const live = resolveLiveState({
    preview: state({ phrase: "Preparando", phraseKey: "a-9", themeIndex: 3 }),
    live: state(),
    mode: "preview",
    commands: DEFAULT_LIVE_COMMANDS,
  });
  assert.equal(live.phrase, "Frase um");
  assert.equal(live.themeIndex, 0);
});

test("modo prévia: Enviar ao vivo publica a prévia", () => {
  const live = resolveLiveState({
    preview: state({ phrase: "Preparando", phraseKey: "a-9" }),
    live: state(),
    mode: "preview",
    commands: DEFAULT_LIVE_COMMANDS,
    sendNow: true,
  });
  assert.equal(live.phrase, "Preparando");
});

test("comandos imediatos valem no modo prévia sem trocar o conteúdo", () => {
  const live = resolveLiveState({
    preview: state({ phrase: "Preparando", phraseKey: "a-9" }),
    live: state(),
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, displayMode: "black" },
  });
  assert.equal(live.displayMode, "black");
  assert.equal(live.phrase, "Frase um");
});

test("congelado bloqueia conteúdo no direto e no Enviar, mas não emergência", () => {
  const frozen = { ...DEFAULT_LIVE_COMMANDS, frozen: true };
  const direct = resolveLiveState({
    preview: state({ phrase: "Nova", phraseKey: "a-1" }),
    live: state(),
    mode: "direct",
    commands: frozen,
  });
  assert.equal(direct.phrase, "Frase um");
  assert.equal(direct.frozen, true);
  const sent = resolveLiveState({
    preview: state({ phrase: "Nova", phraseKey: "a-1" }),
    live: state(),
    mode: "preview",
    commands: frozen,
    sendNow: true,
  });
  assert.equal(sent.phrase, "Frase um");
  const emergency = resolveLiveState({
    preview: state({ phrase: "Nova", phraseKey: "a-1" }),
    live: state(),
    mode: "direct",
    commands: { ...frozen, emergency: true },
  });
  assert.equal(emergency.emergency, true);
  assert.equal(emergency.phrase, "Frase um");
});

test("logo só viaja no estado quando o telão está no modo logo", () => {
  const logo = "data:image/png;base64,iVBORw0KGgo=";
  const content = resolveLiveState({
    preview: state({ churchLogoDataUrl: logo }),
    live: state(),
    mode: "direct",
    commands: DEFAULT_LIVE_COMMANDS,
    churchLogoDataUrl: logo,
  });
  assert.equal(content.churchLogoDataUrl, undefined);
  const showing = resolveLiveState({
    preview: state(),
    live: state(),
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, displayMode: "logo" },
    churchLogoDataUrl: logo,
  });
  assert.equal(showing.churchLogoDataUrl, logo);
  const removed = resolveLiveState({
    preview: state(),
    live: state({ displayMode: "logo", churchLogoDataUrl: logo }),
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, displayMode: "logo" },
    churchLogoDataUrl: undefined,
  });
  assert.equal(removed.churchLogoDataUrl, undefined);
});

test("hasPendingPreview detecta diferença de conteúdo e de tema", () => {
  assert.equal(hasPendingPreview(state(), state()), false);
  assert.equal(
    hasPendingPreview(state({ phrase: "Outra", phraseKey: "x" }), state()),
    true,
  );
  assert.equal(hasPendingPreview(state({ themeIndex: 2 }), state()), true);
  assert.equal(
    hasPendingPreview(
      state({ transition: { type: "fade", durationMs: 300 } }),
      state(),
    ),
    true,
  );
});

// ---- Comandos ----

test("preta/logo/ocultar são exclusivos e apertar de novo volta ao conteúdo", () => {
  let commands = applyLiveCommand(DEFAULT_LIVE_COMMANDS, "toggleBlack");
  assert.equal(commands.displayMode, "black");
  commands = applyLiveCommand(commands, "toggleLogo");
  assert.equal(commands.displayMode, "logo");
  commands = applyLiveCommand(commands, "toggleLogo");
  assert.equal(commands.displayMode, "content");
  commands = applyLiveCommand(commands, "toggleHidden");
  assert.equal(commands.displayMode, "hidden");
});

test("emergência fica por cima sem apagar o modo de baixo", () => {
  let commands = applyLiveCommand(DEFAULT_LIVE_COMMANDS, "toggleLogo");
  commands = applyLiveCommand(commands, "toggleEmergency");
  assert.equal(commands.emergency, true);
  assert.equal(commands.displayMode, "logo");
  commands = applyLiveCommand(commands, "toggleEmergency");
  assert.equal(commands.emergency, false);
  assert.equal(commands.displayMode, "logo");
});

test("showContent limpa emergência/exibição mas não descongela", () => {
  const commands = applyLiveCommand(
    {
      emergency: true,
      displayMode: "black",
      frozen: true,
      animationsPaused: true,
    },
    "showContent",
  );
  assert.deepEqual(commands, {
    emergency: false,
    displayMode: "content",
    frozen: true,
    animationsPaused: true,
  });
});

// ---- Schema retrocompatível ----

test("estado antigo v1 ganha padrões seguros (normaliza para v6)", () => {
  const parsed = parseProjectionState({
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 1,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
  });
  assert.ok(parsed);
  assert.equal(parsed.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(parsed.displayMode, "content");
  assert.equal(parsed.frozen, false);
  assert.equal(parsed.animationsPaused, false);
  assert.deepEqual(parsed.transition, { type: "slide", durationMs: 500 });
});

test("estado v2 com comandos é aceito; displayMode inválido é descartado", () => {
  const ok = parseProjectionState(
    state({ displayMode: "logo", frozen: true, animationsPaused: true }),
  );
  assert.equal(ok?.displayMode, "logo");
  assert.equal(ok?.frozen, true);
  assert.equal(
    parseProjectionState({ ...state(), displayMode: "roxo" }),
    null,
  );
  assert.equal(
    parseProjectionState({
      ...state(),
      churchLogoDataUrl: "https://exemplo.com/logo.png",
    }),
    null,
  );
});

test("ack e heartbeat são mensagens válidas; lixo continua descartado", () => {
  assert.equal(
    parseProjectionMessage({ type: "ack", seq: 3, session: "op", at: 1 })
      ?.type,
    "ack",
  );
  assert.equal(
    parseProjectionMessage({ type: "heartbeat", at: 1 })?.type,
    "heartbeat",
  );
  assert.equal(parseProjectionMessage({ type: "ack" }), null);
});

test("settings antigas ganham os padrões da Fase 4 (direto, sem simplificado)", () => {
  const clamped = clampSettings({
    themeIndex: 1,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(clamped.operatorMode, "direct");
  assert.equal(clamped.simpleMode, false);
  assert.equal(clamped.transitionType, "slide");
  assert.deepEqual(clamped.shortcuts, DEFAULT_SHORTCUTS);
  const parsed = settingsSchema.safeParse({
    themeIndex: 0,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) assert.equal(parsed.data.operatorMode, "direct");
});

test("clampSettings valida modo/transição e limita a duração", () => {
  const clamped = clampSettings({
    operatorMode: "preview",
    simpleMode: true,
    transitionType: "zoom",
    transitionMs: 99999,
  });
  assert.equal(clamped.operatorMode, "preview");
  assert.equal(clamped.simpleMode, true);
  assert.equal(clamped.transitionType, "zoom");
  assert.equal(clamped.transitionMs, 2000);
  assert.equal(clampSettings({ operatorMode: "roxo" }).operatorMode, "direct");
  assert.deepEqual(normalizeTransition({ type: "fade", durationMs: -5 }), {
    type: "fade",
    durationMs: 0,
  });
  assert.equal(DEFAULT_SETTINGS.operatorMode, "direct");
});

// ---- Atalhos ----

test("padrões preservam espaço/←/T/E/B e → também avança", () => {
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "Space"), "next");
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "ArrowRight"), "next");
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "ArrowLeft"), "prev");
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "KeyT"), "theme");
  assert.equal(
    resolveShortcutAction(DEFAULT_SHORTCUTS, "KeyE"),
    "emergency",
  );
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "KeyB"), "bibleSearch");
  assert.equal(resolveShortcutAction(DEFAULT_SHORTCUTS, "Enter"), "sendLive");
});

test("→ deixa de ser apelido se avançar sair do espaço ou → for atribuído", () => {
  const remapped = { ...DEFAULT_SHORTCUTS, next: "KeyN" };
  assert.equal(resolveShortcutAction(remapped, "ArrowRight"), null);
  const assigned = { ...DEFAULT_SHORTCUTS, prev: "ArrowRight" };
  assert.equal(resolveShortcutAction(assigned, "ArrowRight"), "prev");
});

test("conflito de atalho é recusado sem mudar o mapa", () => {
  const result = validateShortcutBinding(DEFAULT_SHORTCUTS, "next", "KeyE");
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.conflictWith, "emergency");
  const reserved = validateShortcutBinding(DEFAULT_SHORTCUTS, "next", "Tab");
  assert.equal(reserved.ok, false);
  const ok = validateShortcutBinding(DEFAULT_SHORTCUTS, "next", "KeyN");
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.shortcuts.next, "KeyN");
  const cleared = validateShortcutBinding(DEFAULT_SHORTCUTS, "next", "");
  assert.equal(cleared.ok, true);
  if (cleared.ok) assert.equal(cleared.shortcuts.next, "");
});

test("normalizeShortcuts salva campo a campo e resolve duplicados", () => {
  assert.deepEqual(normalizeShortcuts(null), DEFAULT_SHORTCUTS);
  assert.deepEqual(normalizeShortcuts("lixo"), DEFAULT_SHORTCUTS);
  const normalized = normalizeShortcuts({
    next: "KeyN",
    prev: "KeyN", // duplicado: volta ao padrão dela
    emergency: "Tab", // reservada: volta ao padrão
    theme: "", // sem atalho de propósito: respeitado
  });
  assert.equal(normalized.next, "KeyN");
  assert.equal(normalized.prev, "ArrowLeft");
  assert.equal(normalized.emergency, "KeyE");
  assert.equal(normalized.theme, "");
  assert.equal(shortcutLabel("Space"), "espaço");
  assert.equal(shortcutLabel("KeyT"), "T");
  assert.equal(shortcutLabel(""), "—");
});

// ---- Logo ----

test("logo aceita png/jpeg/webp/svg até 1,5 MB e recusa o resto", () => {
  assert.equal(
    validateChurchLogoFile({ type: "image/png", size: 1024 }).ok,
    true,
  );
  assert.equal(
    validateChurchLogoFile({ type: "image/svg+xml", size: MAX_LOGO_BYTES }).ok,
    true,
  );
  assert.equal(
    validateChurchLogoFile({ type: "image/gif", size: 1024 }).ok,
    false,
  );
  assert.equal(
    validateChurchLogoFile({ type: "image/png", size: MAX_LOGO_BYTES + 1 }).ok,
    false,
  );
  assert.equal(validateChurchLogoFile({ type: "image/png", size: 0 }).ok, false);
  assert.equal(isValidLogoDataUrl("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(isValidLogoDataUrl("data:text/html;base64,PHNjcmlwdD4="), false);
  assert.equal(isValidLogoDataUrl(null), false);
});

// ---- Histórico e indicadores ----

test("histórico: mais recente primeiro, repete atualiza, limite respeitado", () => {
  const entry = (label: string, at: number): LiveHistoryEntry => ({
    id: `${label}-${at}`,
    kind: "musica",
    label,
    at,
  });
  let history = pushHistory([], entry("A", 1));
  history = pushHistory(history, entry("B", 2));
  history = pushHistory(history, entry("B", 3));
  assert.deepEqual(
    history.map((item) => [item.label, item.at]),
    [
      ["B", 3],
      ["A", 1],
    ],
  );
  for (let i = 0; i < 40; i += 1) {
    history = pushHistory(history, entry(`M${i}`, 10 + i));
  }
  assert.equal(history.length, 30);
});

test("historyEntryForState rotula música, Bíblia e comandos", () => {
  assert.equal(historyEntryForState(state(), 5)?.label, "Música A");
  assert.equal(
    historyEntryForState(state({ emergency: true }), 5)?.label,
    "Emergência",
  );
  assert.equal(
    historyEntryForState(state({ displayMode: "black" }), 5)?.label,
    "Tela preta",
  );
  const bible = historyEntryForState(
    state({
      bible: {
        label: "João 3:16",
        version: "Bíblia Livre (BLIVRE)",
        credit: "crédito",
        pages: [[{ number: 16, text: "texto" }]],
        pageIndex: 0,
      },
    }),
    5,
  );
  assert.equal(bible?.kind, "biblia");
  assert.equal(bible?.label, "João 3:16");
  assert.equal(
    historyEntryForState(state({ phrase: "", songTitle: "" }), 5),
    null,
  );
});

test("status de conexão deriva da idade do último ack/heartbeat", () => {
  assert.equal(projectionConnectionStatus(null, 1000), "aguardando");
  assert.equal(projectionConnectionStatus(1000, 3000), "conectada");
  assert.equal(projectionConnectionStatus(1000, 20000), "reconectando");
});

test("rótulo de áudio cobre desligado/demo/microfone", () => {
  assert.equal(
    audioStatusLabel({ mode: "off", micActive: false, micError: null }),
    "Áudio desligado",
  );
  assert.equal(
    audioStatusLabel({ mode: "demo", micActive: false, micError: null }),
    "Batida demo",
  );
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: true, micError: null }),
    "Microfone ouvindo",
  );
  assert.equal(
    audioStatusLabel({ mode: "mic", micActive: false, micError: "x" }),
    "Microfone sem acesso",
  );
});

test("sectionJumps agrupa versos/refrões para seleção direta", () => {
  const jumps = sectionJumps([
    { id: "1", text: "a", section: "Verso" },
    { id: "2", text: "b", section: "Verso" },
    { id: "3", text: "c", section: "Refrão" },
    { id: "4", text: "d" },
    { id: "5", text: "e", section: "Verso" },
  ]);
  assert.deepEqual(jumps, [
    { section: "Verso", firstIndex: 0, count: 2 },
    { section: "Refrão", firstIndex: 2, count: 1 },
    { section: "Verso", firstIndex: 4, count: 1 },
  ]);
});
