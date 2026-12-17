import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  ariaKeyShortcut,
  auditContrastPairs,
  compositeOver,
  liveAnnouncement,
  shouldIgnoreShortcut,
  AA_LARGE_RATIO,
  AA_TEXT_RATIO,
} from "../lib/accessibility";
import {
  LIST_PAGE_SIZE,
  normalizePerformanceMode,
  normalizePerformanceTier,
  particleBudget,
  performanceProfile,
  resolvePerformanceTier,
  visibleSlice,
} from "../lib/performance";
import { createSong, filterSongs, warmSongSearchIndex } from "../lib/library";
import { BUILTIN_THEMES } from "../lib/themes";
import { contrastRatio, themeContrast } from "../lib/theme-studio";
import { extractStaticAssetUrls, shouldCacheUrl } from "../lib/offline";
import { parseProjectionState } from "../lib/schemas";
import { resolveLiveState, DEFAULT_LIVE_COMMANDS } from "../lib/operator";
import type { ProjectionState, Song } from "../lib/types";

/**
 * Fase 18 — performance e acessibilidade.
 * Núcleos puros (perfil de desempenho, contraste, guarda de atalhos,
 * busca com massa de dados) + análise estática dos componentes para
 * o que só existe no DOM (skip link, aria-live, foco, alvos).
 * Homologação manual (teclado/leitor/hardware) em docs/ACCESSIBILITY.md.
 */

// ---------------------------------------------------------- desempenho

test("modo de desempenho: manual vence, automático rebaixa só com sinal claro", () => {
  assert.equal(resolvePerformanceTier("leve", { hardwareConcurrency: 16 }).tier, "leve");
  assert.equal(resolvePerformanceTier("completo", { hardwareConcurrency: 2 }).tier, "completo");
  assert.equal(resolvePerformanceTier("auto", {}).tier, "completo");
  assert.equal(resolvePerformanceTier("auto", { hardwareConcurrency: 8, deviceMemoryGb: 8 }).tier, "completo");
  assert.equal(resolvePerformanceTier("auto", { hardwareConcurrency: 4 }).tier, "equilibrado");
  assert.equal(resolvePerformanceTier("auto", { deviceMemoryGb: 4 }).tier, "equilibrado");
  assert.equal(resolvePerformanceTier("auto", { saveData: true }).tier, "equilibrado");
  assert.equal(resolvePerformanceTier("auto", { hardwareConcurrency: 2 }).tier, "leve");
  assert.equal(resolvePerformanceTier("auto", { deviceMemoryGb: 2 }).tier, "leve");
  assert.equal(normalizePerformanceMode("quebrado"), "auto");
  assert.equal(normalizePerformanceMode("leve"), "leve");
  assert.equal(normalizePerformanceTier(undefined), "completo");
  assert.equal(normalizePerformanceTier("turbo"), "completo");
});

test("perfis: completo é o visual aprovado; leve corta o caro sem apagar a letra", () => {
  const completo = performanceProfile("completo");
  assert.equal(completo.particleFactor, 1);
  assert.equal(completo.mistBlurPx, 30);
  assert.equal(completo.decor, true);
  assert.equal(completo.grain, true);
  assert.equal(completo.reactiveFilter, true);
  const equilibrado = performanceProfile("equilibrado");
  assert.ok(equilibrado.particleFactor < 1);
  assert.equal(equilibrado.grain, false);
  assert.equal(equilibrado.reactiveFilter, false);
  assert.equal(equilibrado.wordBlur, false);
  const leve = performanceProfile("leve");
  assert.equal(leve.particleFactor, 0);
  assert.equal(leve.decor, false);
  assert.equal(leve.backgroundVideo, false);
  assert.equal(performanceProfile(undefined).tier, "completo");
});

test("orçamento de partículas respeita tema, perfil e área", () => {
  const area = 1920 * 1080;
  assert.equal(
    particleBudget({ themeCount: 90, profile: performanceProfile("completo"), areaPx: area, compact: false }),
    90,
  );
  assert.equal(
    particleBudget({ themeCount: 90, profile: performanceProfile("equilibrado"), areaPx: area, compact: false }),
    36,
  );
  assert.equal(
    particleBudget({ themeCount: 90, profile: performanceProfile("leve"), areaPx: area, compact: false }),
    0,
  );
  assert.ok(
    particleBudget({ themeCount: 90, profile: performanceProfile("completo"), areaPx: 320 * 180, compact: true }) <= 36,
  );
});

test("lista incremental mostra um lote e conta o restante", () => {
  const items = Array.from({ length: 250 }, (_, index) => index);
  const first = visibleSlice(items, LIST_PAGE_SIZE);
  assert.equal(first.visible.length, LIST_PAGE_SIZE);
  assert.equal(first.remaining, 250 - LIST_PAGE_SIZE);
  assert.equal(visibleSlice(items, 999).remaining, 0);
  assert.deepEqual(visibleSlice(items, -5), { visible: [], remaining: 250 });
});

test("estado v11/v12 carrega desempenho; antigo ganha completo; quebrado saneia", () => {
  const base = {
    phrase: "Graça",
    nextPhrase: "",
    songTitle: "Louvor",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k1",
    updatedAt: 0,
  };
  const old = parseProjectionState(base);
  assert.equal(old?.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(old?.performance, "completo");
  const leve = parseProjectionState({ ...base, version: 11, performance: "leve" });
  assert.equal(leve?.performance, "leve");
  const broken = parseProjectionState({ ...base, performance: "turbo" });
  assert.equal(broken?.performance, "completo");
});

test("desempenho é comando imediato: vale em prévia e congelado", () => {
  const preview = {
    phrase: "Nova",
    nextPhrase: "",
    songTitle: "Louvor",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "k2",
    updatedAt: 0,
    performance: "completo",
  } as ProjectionState;
  const live = { ...preview, phrase: "Atual", phraseKey: "k1" };
  const resolved = resolveLiveState({
    preview,
    live,
    mode: "preview",
    commands: { ...DEFAULT_LIVE_COMMANDS, frozen: true },
    performance: "leve",
  });
  assert.equal(resolved.version, 14); // adendo D33: estado normaliza para v14
  assert.equal(resolved.phrase, "Atual"); // conteúdo congelado não muda
  assert.equal(resolved.performance, "leve"); // desempenho muda na hora
});

// ------------------------------------------------- busca com massa de dados

function syntheticSongs(count: number): Song[] {
  return Array.from({ length: count }, (_, index) =>
    createSong({
      title: `Louvor número ${index} graça e adoração`,
      artist: `Ministério ${index % 50}`,
      tags: ["culto"],
      phrases: Array.from({ length: 12 }, (_, phrase) => ({
        id: `f${index}-${phrase}`,
        text: `Frase ${phrase} da música ${index} exaltai ao Senhor com alegria`,
        section: phrase % 3 ? "Verso" : "Refrão",
      })),
    }),
  );
}

test("busca em 2.000 músicas: resultado certo e rápida com índice quente", () => {
  const songs = syntheticSongs(2000);
  // Pré-aquecimento em fatias, como o app faz em tempo ocioso.
  let index = 0;
  while (index < songs.length) index = warmSongSearchIndex(songs, index, 200);
  assert.equal(filterSongs(songs, { query: "graça" }).length, 2000);
  assert.equal(filterSongs(songs, { query: "exaltai alegria" }).length, 2000);
  assert.equal(filterSongs(songs, { query: "inexistente xyz" }).length, 0);
  assert.equal(filterSongs(songs, { query: "numero 1999" }).length, 1);
  const start = performance.now();
  for (let round = 0; round < 20; round += 1) {
    filterSongs(songs, { query: "exaltai alegria" });
  }
  const perSearch = (performance.now() - start) / 20;
  // Limite generoso (antes da Fase 18 eram ~110 ms/busca neste
  // ambiente; quente fica em ~1 ms). O teto pega regressão grosseira
  // sem flakiness em máquina lenta de CI.
  assert.ok(perSearch < 50, `busca quente levou ${perSearch.toFixed(1)} ms`);
});

test("ordenação por título continua alfabética sem acento", () => {
  const songs = ["Zaqueu", "Águas", "amor", "Bênção"].map((title) =>
    createSong({ title, phrases: [{ id: title, text: "letra" }] }),
  );
  assert.deepEqual(
    filterSongs(songs, {}).map((song) => song.title),
    ["Águas", "amor", "Bênção", "Zaqueu"],
  );
});

// ------------------------------------------------------------- contraste

test("contraste da interface: todos os pares usados passam no AA", () => {
  const results = auditContrastPairs();
  assert.ok(results.length >= 15);
  for (const result of results) {
    assert.ok(
      result.ok,
      `${result.uso}: ${result.ratio.toFixed(2)} < ${result.minimo}`,
    );
  }
});

test("contraste dos temas embutidos: letra e destaque bem acima do AA grande", () => {
  for (const theme of BUILTIN_THEMES) {
    const contrast = themeContrast(theme);
    assert.ok(
      contrast.textRatio >= AA_TEXT_RATIO,
      `${theme.name}: texto ${contrast.textRatio.toFixed(2)}`,
    );
    assert.ok(
      contrast.highlightRatio >= AA_LARGE_RATIO,
      `${theme.name}: destaque ${contrast.highlightRatio.toFixed(2)}`,
    );
  }
});

test("texto translúcido do telão (crédito/próxima) passa no AA grande", () => {
  // Fundo representativo mais claro dos embutidos ~ #290f04/#022c22.
  for (const background of ["#290f04", "#022c22", "#101014"]) {
    const credit = compositeOver("#ffffff", 0.6, background);
    assert.ok(contrastRatio(credit, background) >= AA_LARGE_RATIO);
    const next = compositeOver("#ffffff", 0.72, background);
    assert.ok(contrastRatio(next, background) >= AA_TEXT_RATIO);
  }
});

// ------------------------------------------------------- atalhos e anúncio

test("guarda de atalhos: campo, controle focado e abas vencem o atalho", () => {
  const plain = { tagName: "BODY", editable: false, activatable: false, arrowNavigable: false };
  assert.equal(shouldIgnoreShortcut(plain, "Space"), false);
  assert.equal(shouldIgnoreShortcut({ ...plain, editable: true }, "KeyE"), true);
  assert.equal(shouldIgnoreShortcut({ ...plain, activatable: true }, "Space"), true);
  assert.equal(shouldIgnoreShortcut({ ...plain, activatable: true }, "Enter"), true);
  assert.equal(shouldIgnoreShortcut({ ...plain, activatable: true }, "KeyE"), false);
  assert.equal(shouldIgnoreShortcut({ ...plain, arrowNavigable: true }, "ArrowLeft"), true);
  assert.equal(shouldIgnoreShortcut({ ...plain, arrowNavigable: true }, "Space"), false);
  assert.equal(ariaKeyShortcut("Space"), "Space");
  assert.equal(ariaKeyShortcut("KeyE"), "e");
  assert.equal(ariaKeyShortcut(""), undefined);
});

test("anúncio ao leitor de tela: mudança relevante, sem palavra por palavra", () => {
  assert.equal(
    liveAnnouncement({ emergency: true, phrase: "x" }),
    "Telão em emergência (tela calma).",
  );
  assert.equal(
    liveAnnouncement({ emergency: false, displayMode: "black" }),
    "Telão em tela preta.",
  );
  assert.equal(
    liveAnnouncement({ emergency: false, songTitle: "Graça", phrase: "Sublime graça" }),
    "Graça: Sublime graça",
  );
  assert.match(
    liveAnnouncement({ emergency: false, bibleLabel: "João 3:16" }),
    /João 3:16/,
  );
});

// ------------------------------------------------- offline e code splitting

test("cache nunca guarda API, token, código nem origem externa", () => {
  const origin = "https://igreja.example";
  assert.equal(shouldCacheUrl(new URL(`${origin}/projecao`), origin), true);
  assert.equal(shouldCacheUrl(new URL(`${origin}/api/state`), origin), false);
  assert.equal(shouldCacheUrl(new URL(`${origin}/conta/confirmar?token=abc`), origin), false);
  assert.equal(shouldCacheUrl(new URL(`${origin}/convite?codigo=abc`), origin), false);
  assert.equal(shouldCacheUrl(new URL("https://outro.example/x.js"), origin), false);
});

test("preparo offline descobre os estáticos do shell sem pegar API/token", () => {
  const html = `<script src="/_next/static/chunks/abc.js"></script>
    <link href="/_next/static/chunks/def.css">
    <a href="/api/state">x</a><a href="/conta?token=segredo">y</a>`;
  assert.deepEqual(extractStaticAssetUrls(html), [
    "/_next/static/chunks/abc.js",
    "/_next/static/chunks/def.css",
  ]);
  const sw = readFileSync("public/sw.js", "utf8");
  assert.match(sw, /searchParams\.has\("token"\)/);
  assert.match(sw, /searchParams\.has\("codigo"\)/);
  assert.match(sw, /_next\\\/static/);
});

test("painéis pesados fora do caminho crítico (análise estática)", () => {
  const operator = readFileSync("components/operator/OperatorPanel.tsx", "utf8");
  for (const panel of ["BiblePanel", "StreamPanel", "RemotePanel", "OperatorSettings"]) {
    assert.match(operator, new RegExp(`const ${panel} = lazyPanel`));
    assert.doesNotMatch(operator, new RegExp(`import \\{ ${panel} \\} from`));
  }
  const app = readFileSync("components/LouvorApp.tsx", "utf8");
  assert.match(app, /const Library = lazyPanel/);
  assert.match(app, /preloadAllLazyPanels\(\)/);
  const lazy = readFileSync("components/LazyPanel.tsx", "utf8");
  assert.match(lazy, /Preparar para offline/);
  assert.match(lazy, /DeferredMount/);
});

// ------------------------------------------- acessibilidade nos componentes

test("operador: skip link, aria-live, tabpanel e desempenho visíveis", () => {
  const app = readFileSync("components/LouvorApp.tsx", "utf8");
  assert.match(app, /className="skip-link"/);
  assert.match(app, /aria-live="polite"/);
  assert.match(app, /role="tabpanel"/);
  assert.match(app, /idPrefix="secoes"/);
  const operator = readFileSync("components/operator/OperatorPanel.tsx", "utf8");
  assert.match(operator, /Desempenho do telão neste computador/);
  assert.match(operator, /aria-keyshortcuts/);
  assert.match(operator, /Mostrar mais/);
});

test("CSS: foco visível, alvos de 44px, reduced-motion e cores forçadas", () => {
  const css = readFileSync("app/globals.css", "utf8");
  assert.match(css, /:focus-visible/);
  assert.match(css, /\.skip-link:focus-visible/);
  assert.match(css, /input\[type="range"\][\s\S]*?min-height: 2\.75rem/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /forced-colors: active/);
  assert.match(css, /\.stage-hidden/);
  const styles = readFileSync("components/ui/styles.ts", "utf8");
  assert.match(styles, /min-h-11/);
});

test("telão: perfil aplicado, aba oculta pausa e reduced-motion cala", () => {
  const stage = readFileSync("components/Stage.tsx", "utf8");
  assert.match(stage, /performanceProfile\(/);
  assert.match(stage, /data-performance=\{profile\.tier\}/);
  assert.match(stage, /visibilitychange/);
  assert.match(stage, /prefers-reduced-motion: reduce/);
  assert.match(stage, /profile\.particleFactor > 0/);
});

test("remoto: skip link, título e anúncio da frase atual", () => {
  const remote = readFileSync("components/remote/RemoteControl.tsx", "utf8");
  assert.match(remote, /className="skip-link"/);
  assert.match(remote, /<h1/);
  assert.match(remote, /aria-live="polite" aria-atomic="true"/);
  assert.match(remote, /min-h-28/); // avançar/voltar: alvo grande de toque
});
