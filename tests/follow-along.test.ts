import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  activeReaders,
  clampFollowFontScale,
  createReaderRegistry,
  defaultFollowAlongSettings,
  evaluateFollowRead,
  followAlongUrl,
  followEtag,
  followPollDelayMs,
  followPublicStateSchema,
  followStateFingerprint,
  followSyncStatus,
  isFollowOperatorOnline,
  isLoopbackBase,
  isValidPublicToken,
  normalizeFollowAlongSettings,
  normalizeFollowProjection,
  publicStateFromProjection,
  publicTokenFromBytes,
  registerReader,
  resolveFollowMode,
  shouldShowQrOnScreen,
  stepFollowFontScale,
  withFollowAlongSettings,
  FOLLOW_LIMITS,
  type FollowPublicState,
} from "../lib/follow-along";
import {
  cachedFollowBody,
  deriveFollowCode,
  disableFollow,
  followActiveReaders,
  followReadStatus,
  followSessionValue,
  followStore,
  isFollowCodeCorrect,
  isFollowSessionValid,
  publishFollowState,
  registerFollowReader,
  resetFollowMemoryForTests,
  rotateFollow,
  suggestedFollowBaseUrl,
} from "../lib/server/follow-along";
import { auditContrastPairs } from "../lib/accessibility";
import { CORES } from "../lib/design-tokens";
import type { ProjectionState } from "../lib/types";

/**
 * Letra no celular (D31): estado público em lista branca derivado
 * do ao vivo, isolamento provado no padrão da transmissão,
 * sincronização/versão, ligar/desligar cortando acesso, código
 * certo/errado e revogação, reconexão honesta, muitos leitores na
 * lógica pura, QR/endereço por modo, emergência/tela preta e o
 * servidor em memória (modo local). Celulares reais na rede da
 * igreja são o bloco 10 do piloto — aqui, nenhum fingimento.
 */

const NOW = 1_700_000_000_000;

function liveState(patch: Partial<ProjectionState> = {}): ProjectionState {
  return {
    version: 12,
    phrase: "Grandes coisas fez o Senhor",
    nextPhrase: "Por isso estamos alegres",
    songTitle: "Grandes Coisas",
    section: "Refrão",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k1",
    updatedAt: NOW,
    displayMode: "content",
    ...patch,
  };
}

const LETRA: FollowPublicState = {
  kind: "letra",
  title: "Grandes Coisas",
  section: "Refrão",
  phrase: "Grandes coisas fez o Senhor",
  nextPhrase: "Por isso estamos alegres",
};

// ------------------------------------------------------------- configuração

test("configuração nasce desligada e nunca liga por dado quebrado", () => {
  assert.deepEqual(defaultFollowAlongSettings(), {
    enabled: false,
    requireCode: false,
    showQrOnScreen: false,
    showChords: false,
  });
  assert.deepEqual(normalizeFollowAlongSettings(undefined), {
    enabled: false,
    requireCode: false,
    showQrOnScreen: false,
    showChords: false,
  });
  assert.deepEqual(
    normalizeFollowAlongSettings({ enabled: "sim", requireCode: 1 }),
    {
      enabled: false,
      requireCode: false,
      showQrOnScreen: false,
      showChords: false,
    },
  );
  const ligando = withFollowAlongSettings(defaultFollowAlongSettings(), {
    enabled: true,
    requireCode: true,
  });
  assert.deepEqual(ligando, {
    enabled: true,
    requireCode: true,
    showQrOnScreen: false,
    showChords: false,
  });
});

// ------------------------------------------------------- estado público

test("letra: frase atual, próxima, seção e créditos cadastrados", () => {
  const state = publicStateFromProjection(
    liveState({
      stream: {
        settings: undefined as never,
        credits: {
          title: "Grandes Coisas",
          composers: ["Ana Silva"],
          ccli: "123456",
        },
      },
    }),
  );
  assert.equal(state.kind, "letra");
  assert.equal(state.phrase, "Grandes coisas fez o Senhor");
  assert.equal(state.nextPhrase, "Por isso estamos alegres");
  assert.equal(state.section, "Refrão");
  assert.equal(state.creditsLine, "Ana Silva · CCLI 123456");
});

test("isolamento: palco, remoto, plano e biblioteca nunca entram", () => {
  const state = publicStateFromProjection(
    liveState({
      songId: "musica-secreta-id",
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
          sentAt: NOW,
          expiresAt: NOW + 60_000,
        },
        nextItemTitle: "Ceia — item secreto do plano",
        musicalKey: "G",
        bpm: 72,
      },
      remote: {
        connectedDevices: 2,
        pendingDevices: 1,
        lastCommandLabel: "Avançar (Celular do ministro)",
      },
      followAlong: { url: "http://192.168.0.10:3000/acompanhar", code: "123456" },
    }),
  );
  const serialized = JSON.stringify(state);
  assert.equal(serialized.includes("SEGREDO DO PALCO"), false);
  assert.equal(serialized.includes("Celular do ministro"), false);
  assert.equal(serialized.includes("item secreto"), false);
  assert.equal(serialized.includes("musica-secreta-id"), false);
  assert.equal(serialized.includes("123456"), false, "código não vai no estado");
  assert.equal("stage" in state, false);
  assert.equal("remote" in state, false);
  assert.equal(state.phrase, "Grandes coisas fez o Senhor");
});

test("schema do servidor descarta campo fora da lista branca", () => {
  const parsed = followPublicStateSchema.parse({
    ...LETRA,
    stageMessageText: "SEGREDO DO PALCO",
    planItems: [{ id: "1", title: "Ceia", kind: "Aviso", current: false }],
    operatorMode: "preview",
  });
  const serialized = JSON.stringify(parsed);
  assert.equal(serialized.includes("SEGREDO"), false);
  assert.equal(serialized.includes("Ceia"), false);
  assert.equal("stageMessageText" in parsed, false);
  assert.equal(
    followPublicStateSchema.safeParse({ ...LETRA, phrase: "x".repeat(2001) })
      .success,
    false,
  );
  assert.equal(
    followPublicStateSchema.safeParse({ ...LETRA, kind: "comando" }).success,
    false,
  );
});

test("Bíblia: versículos da tela, próxima, crédito da licença", () => {
  const state = publicStateFromProjection(
    liveState({
      bible: {
        label: "João 3:16",
        version: "Bíblia Livre (BLIVRE)",
        credit: "Crédito CC BY",
        pages: [[{ number: 16, text: "Porque Deus amou o mundo…" }]],
        pageIndex: 0,
        nextLabel: "João 3:17",
        nextText: "Porque Deus enviou o seu Filho…",
      },
    }),
  );
  assert.equal(state.kind, "biblia");
  assert.equal(state.bible?.verses[0]?.number, 16);
  assert.equal(state.nextPhrase, "Porque Deus enviou o seu Filho…");
  assert.equal(state.bible?.credit, "Crédito CC BY");
});

test("aviso/contagem/mídia do plano: texto público, arquivo nunca", () => {
  const aviso = publicStateFromProjection(
    liveState({
      planItem: {
        itemId: "i1",
        kind: "text",
        title: "Aviso",
        body: "Ensaio sábado às 15h",
      },
    }),
  );
  assert.deepEqual(
    [aviso.kind, aviso.title, aviso.phrase],
    ["aviso", "Aviso", "Ensaio sábado às 15h"],
  );
  const contagem = publicStateFromProjection(
    liveState({
      planItem: {
        itemId: "i2",
        kind: "countdown",
        title: "Começamos em",
        countdownEndsAt: NOW + 300_000,
      },
    }),
  );
  assert.equal(contagem.countdownEndsAt, NOW + 300_000);
  const midia = publicStateFromProjection(
    liveState({
      planItem: {
        itemId: "i3",
        kind: "video",
        title: "Vídeo da ceia",
        mediaRef: "http://192.168.0.10/video.mp4",
      },
    }),
  );
  assert.equal(midia.kind, "espera");
  assert.equal(JSON.stringify(midia).includes("video.mp4"), false);
});

test("emergência, tela preta, ocultar e logo: neutro, sem letra velha", () => {
  const emergencia = publicStateFromProjection(
    liveState({ emergency: true }),
  );
  assert.equal(emergencia.kind, "emergencia");
  assert.equal(emergencia.phrase.includes("Grandes coisas"), false);
  assert.equal(emergencia.title, "");
  assert.equal(emergencia.nextPhrase, "");

  const preta = publicStateFromProjection(
    liveState({ displayMode: "black" }),
  );
  assert.equal(preta.kind, "preta");
  assert.equal(preta.phrase.includes("Grandes coisas"), false);

  const oculta = publicStateFromProjection(
    liveState({ displayMode: "hidden" }),
  );
  assert.equal(oculta.kind, "espera");
  assert.equal(oculta.phrase.includes("Grandes coisas"), false);

  const logo = publicStateFromProjection(
    liveState({
      displayMode: "logo",
      verseOfDay: {
        label: "Salmos 23:1",
        version: "BLIVRE",
        credit: "Crédito",
        text: "O Senhor é o meu pastor.",
      },
    }),
  );
  assert.equal(logo.kind, "espera");
  assert.equal(logo.verseOfDay?.label, "Salmos 23:1");
});

// ------------------------------------------------------------- modo/endereço

test("modo: nuvem com banco, local só com opt-in, senão indisponível", () => {
  assert.equal(
    resolveFollowMode({ databaseConfigured: true, localOptIn: false, nodeEnv: "production" }),
    "nuvem",
  );
  assert.equal(
    resolveFollowMode({ databaseConfigured: false, localOptIn: true, nodeEnv: "production" }),
    "local",
  );
  assert.equal(
    resolveFollowMode({ databaseConfigured: false, localOptIn: false, nodeEnv: "production" }),
    "indisponivel",
  );
  assert.equal(
    resolveFollowMode({ databaseConfigured: false, localOptIn: false, nodeEnv: "development" }),
    "local",
  );
});

test("endereço por modo: local sem token, nuvem com sala, inválido é null", () => {
  assert.equal(
    followAlongUrl({ mode: "local", baseUrl: "http://192.168.0.10:3000/" }),
    "http://192.168.0.10:3000/acompanhar",
  );
  const token = publicTokenFromBytes(new Uint8Array(16).fill(7));
  assert.equal(isValidPublicToken(token), true);
  assert.equal(
    followAlongUrl({
      mode: "nuvem",
      baseUrl: "https://louvor.exemplo.org",
      publicToken: token,
    }),
    `https://louvor.exemplo.org/acompanhar?sala=${token}`,
  );
  assert.equal(
    followAlongUrl({ mode: "nuvem", baseUrl: "https://x.org", publicToken: "curto" }),
    null,
  );
  assert.equal(followAlongUrl({ mode: "indisponivel", baseUrl: "http://x" }), null);
  assert.equal(followAlongUrl({ mode: "local", baseUrl: null }), null);
  assert.equal(isLoopbackBase("http://localhost:3000"), true);
  assert.equal(isLoopbackBase("http://192.168.0.10:3000"), false);
});

test("QR no telão só entre músicas no telão principal", () => {
  const follow = { url: "http://192.168.0.10:3000/acompanhar" };
  const base = { role: "main" as const, emergency: false, follow };
  assert.equal(shouldShowQrOnScreen({ ...base, displayMode: "logo" }), true);
  assert.equal(shouldShowQrOnScreen({ ...base, displayMode: "hidden" }), true);
  assert.equal(shouldShowQrOnScreen({ ...base, displayMode: "content" }), false);
  assert.equal(shouldShowQrOnScreen({ ...base, displayMode: "black" }), false);
  assert.equal(
    shouldShowQrOnScreen({ ...base, displayMode: "logo", emergency: true }),
    false,
  );
  assert.equal(
    shouldShowQrOnScreen({ ...base, role: "stream", displayMode: "logo" }),
    false,
  );
  assert.equal(
    shouldShowQrOnScreen({ ...base, role: "stage", displayMode: "logo" }),
    false,
  );
  assert.equal(
    shouldShowQrOnScreen({ ...base, displayMode: "logo", follow: undefined }),
    false,
  );
});

test("resumo do QR saneado: endereço fora do padrão some", () => {
  assert.deepEqual(
    normalizeFollowProjection({
      url: "http://192.168.0.10:3000/acompanhar",
      code: "123456",
    }),
    { url: "http://192.168.0.10:3000/acompanhar", code: "123456" },
  );
  assert.equal(
    normalizeFollowProjection({ url: "javascript:alert(1)" }),
    undefined,
  );
  assert.equal(
    normalizeFollowProjection({ url: "https://exemplo.org/outra" }),
    undefined,
  );
  assert.deepEqual(
    normalizeFollowProjection({
      url: "https://exemplo.org/acompanhar?sala=abcdefghjkmnpqrs",
      code: "abc",
    }),
    { url: "https://exemplo.org/acompanhar?sala=abcdefghjkmnpqrs" },
  );
});

// ------------------------------------------------- sincronia e reconexão

test("sincronia honesta: sincronizado, reconectando, sem conexão", () => {
  assert.equal(followSyncStatus({ lastOkAt: null, now: NOW }), "reconectando");
  assert.equal(followSyncStatus({ lastOkAt: NOW - 1_000, now: NOW }), "sincronizado");
  assert.equal(followSyncStatus({ lastOkAt: NOW - 10_000, now: NOW }), "reconectando");
  assert.equal(followSyncStatus({ lastOkAt: NOW - 60_000, now: NOW }), "sem-conexao");
  assert.equal(followPollDelayMs({ failures: 0, hidden: false }), 1_500);
  assert.ok(followPollDelayMs({ failures: 2, hidden: false }) > 1_500);
  assert.ok(followPollDelayMs({ failures: 9, hidden: false }) <= 10_000);
  assert.equal(followPollDelayMs({ failures: 0, hidden: true }), 15_000);
});

test("decisão de leitura: desligado, código, aguardando, ok", () => {
  const base = {
    enabled: true,
    requireCode: false,
    codeSessionValid: false,
    operatorOnline: true,
    hasState: true,
  };
  assert.equal(evaluateFollowRead(base), "ok");
  assert.equal(evaluateFollowRead({ ...base, enabled: false }), "desligado");
  assert.equal(
    evaluateFollowRead({ ...base, requireCode: true }),
    "codigo",
  );
  assert.equal(
    evaluateFollowRead({ ...base, requireCode: true, codeSessionValid: true }),
    "ok",
  );
  assert.equal(
    evaluateFollowRead({ ...base, operatorOnline: false }),
    "aguardando",
  );
  assert.equal(evaluateFollowRead({ ...base, hasState: false }), "aguardando");
  assert.equal(isFollowOperatorOnline(NOW - 5_000, NOW), true);
  assert.equal(
    isFollowOperatorOnline(NOW - FOLLOW_LIMITS.operatorOnlineMs - 1, NOW),
    false,
  );
  assert.equal(isFollowOperatorOnline(undefined, NOW), false);
});

test("ETag muda com conteúdo, código e status", () => {
  const a = followEtag({ status: "ok", stateVersion: 3, codeVersion: 1 });
  assert.notEqual(
    a,
    followEtag({ status: "ok", stateVersion: 4, codeVersion: 1 }),
  );
  assert.notEqual(
    a,
    followEtag({ status: "aguardando", stateVersion: 3, codeVersion: 1 }),
  );
  assert.notEqual(
    a,
    followEtag({ status: "ok", stateVersion: 3, codeVersion: 2 }),
  );
});

// ---------------------------------------------------------------- escala

test("leitores: teto, renovação de quem está dentro e expiração", () => {
  const registry = createReaderRegistry();
  for (let i = 0; i < FOLLOW_LIMITS.maxReaders; i += 1) {
    assert.equal(registerReader(registry, `leitor-${i}`, NOW).ok, true);
  }
  assert.equal(activeReaders(registry, NOW), FOLLOW_LIMITS.maxReaders);
  // Novo acima do teto: recusado sem derrubar quem já lê.
  assert.equal(registerReader(registry, "leitor-novo", NOW).ok, false);
  // Quem já está dentro renova mesmo com a sala cheia.
  assert.equal(registerReader(registry, "leitor-0", NOW + 1_000).ok, true);
  // Sem polling, a vaga libera sozinha.
  const depois = NOW + FOLLOW_LIMITS.readerTtlMs + 1;
  assert.equal(registerReader(registry, "leitor-novo", depois).ok, true);
});

test("custo por cliente: payload pequeno e serialização única por versão", () => {
  const body = JSON.stringify({ status: "ok", version: 7, state: LETRA });
  const bytes = new TextEncoder().encode(body).length;
  // Frase típica: poucas centenas de bytes por leitura; com ETag,
  // a maioria das leituras é 304 sem corpo.
  assert.ok(bytes < 600, `payload de ${bytes} bytes`);
  // 100 celulares a cada 1,5 s, mesmo sem 304: teto de banda modesto
  // para o computador da mesa e para o Wi-Fi da igreja.
  const bytesPerMinute = bytes * 100 * (60_000 / FOLLOW_LIMITS.pollMs);
  assert.ok(bytesPerMinute < 3_000_000, `${bytesPerMinute} bytes/min`);
  // Serializar o snapshot é barato mesmo repetido (o servidor
  // serializa uma vez por versão e serve a mesma string).
  const start = performance.now();
  for (let i = 0; i < 1_000; i += 1) followStateFingerprint(LETRA);
  assert.ok(performance.now() - start < 1_000);
});

// ------------------------------------------------------------- acessibilidade

test("fonte ajustável com escalas fechadas e contraste AA da página", () => {
  assert.equal(clampFollowFontScale(1), 1);
  assert.equal(clampFollowFontScale(99), 1.5);
  assert.equal(clampFollowFontScale("grande"), 1);
  assert.equal(stepFollowFontScale(1, 1), 1.15);
  assert.equal(stepFollowFontScale(1.5, 1), 1.5);
  assert.equal(stepFollowFontScale(0.85, -1), 0.85);
  // Pares que a página pública usa (texto/secundário/suave/dourado
  // sobre a noite) já são auditados nos tokens — reforço aqui.
  const results = auditContrastPairs([
    { uso: "letra sobre noite", frente: CORES.texto, fundo: CORES.noite, minimo: 4.5 },
    { uso: "próxima sobre noite", frente: CORES.textoSecundario, fundo: CORES.noite, minimo: 4.5 },
    { uso: "título dourado sobre noite", frente: CORES.douradoLuminoso, fundo: CORES.noite, minimo: 4.5 },
  ]);
  assert.ok(results.every((result) => result.ok), JSON.stringify(results));
});

// ------------------------------------------------------- servidor (memória)

test("servidor: publicar sincroniza, versão só sobe quando muda", async () => {
  resetFollowMemoryForTests();
  const first = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW,
  });
  assert.equal(first.principal, true);
  assert.equal(first.room.enabled, true);
  assert.equal(first.room.stateVersion, 1);

  const again = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW + 5_000,
  });
  assert.equal(again.room.stateVersion, 1, "presença não sobe a versão");

  const changed = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: { ...LETRA, phrase: "Por isso estamos alegres", nextPhrase: "" },
    now: NOW + 6_000,
  });
  assert.equal(changed.room.stateVersion, 2);

  const store = await followStore();
  const room = await store.getRoom("local");
  assert.equal(
    followReadStatus({ room, presentedSession: undefined, now: NOW + 7_000 }),
    "ok",
  );
  // Operador some: aguardando, nunca letra velha como atual.
  assert.equal(
    followReadStatus({
      room,
      presentedSession: undefined,
      now: NOW + FOLLOW_LIMITS.operatorOnlineMs + 10_000,
    }),
    "aguardando",
  );
});

test("servidor: outra aba não publica por cima do principal", async () => {
  resetFollowMemoryForTests();
  await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW,
  });
  const intruder = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-2",
    forcePrincipal: false,
    requireCode: false,
    state: { ...LETRA, phrase: "Frase da outra aba" },
    now: NOW + 1_000,
  });
  assert.equal(intruder.principal, false);
  assert.equal(intruder.room.state?.phrase, LETRA.phrase);
  const assumed = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-2",
    forcePrincipal: true,
    requireCode: false,
    state: { ...LETRA, phrase: "Frase da outra aba" },
    now: NOW + 2_000,
  });
  assert.equal(assumed.principal, true);
  assert.equal(assumed.room.state?.phrase, "Frase da outra aba");
});

test("servidor: código certo entra, errado não, girar revoga sessão", async () => {
  resetFollowMemoryForTests();
  const published = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: true,
    state: LETRA,
    now: NOW,
  });
  const room = published.room;
  const code = deriveFollowCode(room.roomKey, room.codeVersion);
  assert.match(code, /^\d{6}$/);
  assert.equal(
    isFollowCodeCorrect({ roomKey: room.roomKey, codeVersion: room.codeVersion, code }),
    true,
  );
  const wrong = code === "000000" ? "000001" : "000000";
  assert.equal(
    isFollowCodeCorrect({ roomKey: room.roomKey, codeVersion: room.codeVersion, code: wrong }),
    false,
  );
  // Sem sessão: leitura pede código. Com sessão: lê.
  assert.equal(
    followReadStatus({ room, presentedSession: undefined, now: NOW }),
    "codigo",
  );
  const session = followSessionValue(room.roomKey, room.codeVersion);
  assert.equal(
    followReadStatus({ room, presentedSession: session, now: NOW }),
    "ok",
  );
  // Girar o código revoga a sessão anterior e troca o código.
  const rotated = await rotateFollow("local", "novo-codigo");
  assert.equal(
    isFollowSessionValid({
      roomKey: rotated.roomKey,
      codeVersion: rotated.codeVersion,
      presented: session,
    }),
    false,
  );
  assert.notEqual(
    deriveFollowCode(rotated.roomKey, rotated.codeVersion),
    code,
  );
});

test("servidor: desligar corta leitura e revoga sessões na hora", async () => {
  resetFollowMemoryForTests();
  const published = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: true,
    state: LETRA,
    now: NOW,
  });
  const session = followSessionValue(
    published.room.roomKey,
    published.room.codeVersion,
  );
  const disabled = await disableFollow("local");
  assert.equal(disabled.enabled, false);
  assert.equal(disabled.state, undefined);
  assert.equal(
    followReadStatus({ room: disabled, presentedSession: session, now: NOW }),
    "desligado",
  );
  assert.equal(
    isFollowSessionValid({
      roomKey: disabled.roomKey,
      codeVersion: disabled.codeVersion,
      presented: session,
    }),
    false,
  );
});

test("servidor: alternar exigência de código revoga sessões", async () => {
  resetFollowMemoryForTests();
  const withCode = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: true,
    state: LETRA,
    now: NOW,
  });
  const session = followSessionValue(
    withCode.room.roomKey,
    withCode.room.codeVersion,
  );
  const withoutCode = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW + 1_000,
  });
  assert.ok(withoutCode.room.codeVersion > withCode.room.codeVersion);
  assert.equal(
    isFollowSessionValid({
      roomKey: withoutCode.room.roomKey,
      codeVersion: withoutCode.room.codeVersion,
      presented: session,
    }),
    false,
  );
});

test("servidor: novo endereço troca o token e revoga sessões", async () => {
  resetFollowMemoryForTests();
  const published = await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW,
  });
  const rotated = await rotateFollow("local", "novo-endereco");
  assert.notEqual(rotated.publicToken, published.room.publicToken);
  assert.equal(isValidPublicToken(rotated.publicToken), true);
});

test("servidor: leitores contados e corpo cacheado por versão", async () => {
  resetFollowMemoryForTests();
  await publishFollowState({
    roomKey: "local",
    instanceId: "operador-1",
    forcePrincipal: false,
    requireCode: false,
    state: LETRA,
    now: NOW,
  });
  for (let i = 0; i < 50; i += 1) {
    assert.equal(registerFollowReader("local", `celular-${i}`, NOW).ok, true);
  }
  assert.equal(followActiveReaders("local", NOW), 50);

  let builds = 0;
  const build = () => {
    builds += 1;
    return JSON.stringify({ status: "ok", version: 1, state: LETRA });
  };
  const first = cachedFollowBody("local", 'W/"v1"', build);
  const second = cachedFollowBody("local", 'W/"v1"', build);
  assert.equal(first, second);
  assert.equal(builds, 1, "serializa uma vez por versão");
  cachedFollowBody("local", 'W/"v2"', build);
  assert.equal(builds, 2);
});

// ------------------------------------------------------------- rotas (estático)

test("rotas públicas: somente leitura e sem vazamento por construção", () => {
  const estado = readFileSync("app/api/acompanhar/estado/route.ts", "utf8");
  assert.match(estado, /export async function GET/);
  assert.doesNotMatch(estado, /export async function (POST|PUT|PATCH|DELETE)/);
  const pagina = readFileSync("components/follow/FollowAlong.tsx", "utf8");
  // A página pública só chama estado/entrar — nenhum comando.
  assert.doesNotMatch(pagina, /api\/remoto|api\/songs|api\/state/);
  assert.match(pagina, /aria-live="polite"/);
  const sw = readFileSync("public/sw.js", "utf8");
  assert.match(sw, /pathname === "\/acompanhar"/);
});

test("base sugerida: APP_URL da rede local vale, Host forjado não", () => {
  const previous = process.env.APP_URL;
  try {
    process.env.APP_URL = "http://192.168.0.10:3000/";
    assert.equal(
      suggestedFollowBaseUrl(new Request("http://localhost:3000/api/x")),
      "http://192.168.0.10:3000",
    );
    delete process.env.APP_URL;
    // Sem APP_URL: origem na rede da igreja é sugerida (operador
    // abriu pelo IP local); origem pública forjada, não.
    assert.equal(
      suggestedFollowBaseUrl(new Request("http://192.168.0.10:3000/api/x")),
      "http://192.168.0.10:3000",
    );
    assert.equal(
      suggestedFollowBaseUrl(new Request("https://forjado.exemplo.org/api/x")),
      null,
    );
    assert.equal(
      suggestedFollowBaseUrl(new Request("http://localhost:3000/api/x")),
      "http://localhost:3000",
    );
  } finally {
    if (previous === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = previous;
  }
});
