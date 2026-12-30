import assert from "node:assert/strict";
import test from "node:test";
import { createBackup, parseBackup, serializeBackup } from "../lib/backup";
import {
  clampSettings,
  DEFAULT_SETTINGS,
  parseLocalStateMessage,
  parsePlanItems,
  parseProjectionState,
  parseServices,
  parseSongs,
  settingsSchema,
} from "../lib/schemas";
import {
  BUILTIN_THEMES,
  MAX_THEME_IMAGE_BYTES,
  MAX_THEME_VIDEO_BYTES,
  allThemes,
  backgroundCss,
  builtinThemeAt,
  builtinThemeIdAt,
  contrastRatio,
  countCustomThemes,
  createBuiltinThemeDraft,
  createCustomThemeFrom,
  effectiveThemeAlign,
  effectiveWordMs,
  findTheme,
  isValidBackgroundCss,
  isValidThemeMediaDataUrl,
  normalizeCustomThemes,
  normalizeHexColor,
  normalizeResolvedTheme,
  parseThemePackage,
  prepareImportedTheme,
  removeCustomTheme,
  resolveThemeSelection,
  serializeThemePackage,
  stripThemeMedia,
  themeContrast,
  themeHasLocalMedia,
  themePackageFileName,
  upsertCustomTheme,
  validateThemeMediaFile,
  validateThemeMediaRef,
} from "../lib/theme-studio";
import { THEMES } from "../lib/themes";
import { defaultOutputConfig } from "../lib/outputs";
import type { CustomTheme } from "../lib/types";

/**
 * Estúdio de temas e fundos (Fase 8): modelo/clamp, contraste,
 * migração themeIndex→themeId, prioridade item>música>culto>padrão,
 * fundos de mídia, pacotes, estado v5/v6 retrocompatível e backup com/
 * sem temas. Lógica pura em lib/theme-studio.ts.
 */

function customTheme(patch: Partial<CustomTheme> = {}): CustomTheme {
  const base = createCustomThemeFrom(BUILTIN_THEMES[2], {
    id: "tema-igreja",
    name: "Tema da igreja",
    now: "2026-12-13T00:00:00.000Z",
  });
  return { ...base, ...patch };
}

// ---- Embutidos: originais intactos + variações de conferência ----

test("embutidos: 5 originais intactos nos índices 0–4 e 5 variações novas", () => {
  assert.equal(BUILTIN_THEMES.length, 10);
  assert.deepEqual(
    BUILTIN_THEMES.slice(0, 5).map((theme) => theme.name),
    ["Verde-azulado", "Laranja queimado", "Roxo índigo", "Rosa vinho", "Dourado"],
  );
  assert.deepEqual(
    BUILTIN_THEMES.slice(5).map((theme) => theme.name),
    [
      "Dourado clássico",
      "Azul profundo",
      "Vinho conferência",
      "Verde esmeralda",
      "Monocromático",
    ],
  );
  // Fundo em camadas aprovado, palavra dourada e padrões do telão.
  for (const [index, theme] of BUILTIN_THEMES.entries()) {
    assert.equal(theme.builtin, true);
    assert.equal(theme.background.css, THEMES[index].background);
    assert.equal(theme.highlightColor, THEMES[index].highlight);
    assert.equal(theme.textColor, "#ffffff");
    assert.equal(theme.fontFamily, "archivo");
    assert.equal(theme.fontWeight, 900);
    assert.equal(theme.pulseIntensity, 1);
    assert.equal(theme.grain, 0.07);
    assert.equal(backgroundCss(theme), THEMES[index].background);
  }
  assert.equal(builtinThemeIdAt(0), "verde-azulado");
  assert.equal(builtinThemeIdAt(4), "dourado");
  assert.equal(builtinThemeAt(12).id, "roxo-indigo"); // volta como themeAt
});

// ---- Normalização / clamp ----

test("normalizeResolvedTheme: clamp campo a campo e cores saneadas", () => {
  const theme = normalizeResolvedTheme({
    id: "tema-x",
    name: "  Meu tema  ",
    background: {
      kind: "gradient",
      stops: ["#ABC", "lixo", "#123456", "#000000"],
      angle: 999,
      color: "vermelho",
      overlay: 5,
      css: "url(javascript:alert(1))",
    },
    textColor: "#FFF",
    highlightColor: "dourado",
    mistIntensity: -3,
    particleCount: 9999,
    particleSpeed: 0,
    grain: 1,
    fontFamily: "comic-sans",
    fontWeight: 850,
    fontScale: 9,
    align: "meio",
    wordAnimation: "girar",
    pulseIntensity: 99,
    transition: { type: "zoom", durationMs: 99999 },
  });
  assert.ok(theme);
  assert.equal(theme.name, "Meu tema");
  assert.deepEqual(theme.background.stops, ["#aabbcc", "#123456", "#000000"]);
  assert.equal(theme.background.angle, 360);
  assert.equal(theme.background.overlay, 0.9);
  assert.equal(theme.background.css, undefined); // CSS perigoso recusado
  assert.equal(theme.textColor, "#ffffff");
  assert.equal(theme.highlightColor, BUILTIN_THEMES[0].highlightColor);
  assert.equal(theme.mistIntensity, 0);
  assert.equal(theme.particleCount, 120);
  assert.equal(theme.particleSpeed, 0.2);
  assert.equal(theme.grain, 0.2);
  assert.equal(theme.fontFamily, "archivo");
  assert.equal(theme.fontWeight, 900);
  assert.equal(theme.fontScale, 1.6);
  assert.equal(theme.align, "center");
  assert.equal(theme.wordAnimation, "nenhuma"); // entrada sem revelação por padrão
  assert.equal(theme.pulseIntensity, 1.5);
  assert.deepEqual(theme.transition, { type: "zoom", durationMs: 2000 });
});

test("normalizeResolvedTheme: sem id/nome válido devolve null", () => {
  assert.equal(normalizeResolvedTheme(null), null);
  assert.equal(normalizeResolvedTheme({ name: "Sem id" }), null);
  assert.equal(normalizeResolvedTheme({ id: "tema-x" }), null);
  assert.equal(
    normalizeResolvedTheme({ id: "id com espaços!", name: "Tema" }),
    null,
  );
});

test("normalizeCustomThemes: sem repetidos, sem embutido, sem mídia, com teto", () => {
  const withMedia = customTheme({
    background: {
      ...customTheme().background,
      kind: "image",
      mediaName: "fundo.png",
      mediaDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  });
  const themes = normalizeCustomThemes([
    withMedia,
    withMedia,
    { ...customTheme(), id: "dourado", name: "Falso embutido" },
    "lixo",
    null,
  ]);
  assert.equal(themes.length, 1);
  assert.equal(themes[0].builtin, false);
  assert.equal(themes[0].background.mediaDataUrl, undefined);
  assert.equal(themes[0].background.mediaName, "fundo.png");

  const many = Array.from({ length: 80 }, (_, index) =>
    customTheme({ id: `tema-${index}`, name: `Tema ${index}` }),
  );
  assert.equal(normalizeCustomThemes(many).length, 60);
});

test("edição explícita de tema de fábrica mantém id, vínculos e restauração", () => {
  const factory = builtinThemeAt(4);
  const draft = createBuiltinThemeDraft(factory, "2026-12-30T00:00:00.000Z");
  const edited: CustomTheme = {
    ...draft,
    name: "Dourado da igreja",
    textColor: "#abc123",
    transition: { type: "fade", durationMs: 250 },
  };
  assert.equal(draft.id, factory.id);
  assert.equal(draft.builtinOverride, true);
  assert.equal(draft.builtin, false);
  let themes = upsertCustomTheme([], edited);
  assert.equal(themes.length, 1);
  assert.equal(countCustomThemes(themes), 0);
  assert.equal(allThemes(themes).length, BUILTIN_THEMES.length);
  const chosen = findTheme(factory.id, themes);
  assert.equal(chosen?.builtin, true);
  assert.equal(chosen?.name, edited.name);
  assert.equal(chosen?.textColor, "#abc123");
  assert.deepEqual(chosen?.transition, { type: "fade", durationMs: 250 });
  assert.equal(factory.name !== edited.name, true); // original imutável
  const explicit = resolveThemeSelection({
    songThemeId: factory.id,
    customThemes: themes,
  });
  assert.equal(explicit.theme.id, factory.id);
  assert.equal(explicit.theme.textColor, "#abc123");
  assert.equal(explicit.source, "musica");
  const fallback = resolveThemeSelection({ legacyThemeIndex: 4, customThemes: themes });
  assert.equal(fallback.theme.textColor, "#abc123");

  // Temas de versões antigas permanecem legíveis sem perder metadados;
  // o Stage atual ignora esses campos legados de revelação de palavras.
  const oldCustom = customTheme({ id: "tema-legado", wordAnimation: "subir", wordSpeed: 0.5 });
  const settings = clampSettings({
    ...DEFAULT_SETTINGS,
    defaultThemeId: factory.id,
    customThemes: [...themes, oldCustom],
  });
  assert.equal(settings.customThemes[0].builtinOverride, true);
  const schema = settingsSchema.parse(settings);
  assert.equal(schema.customThemes?.[0].builtinOverride, true);
  const backup = parseBackup(serializeBackup({
    songs: [], setlist: [], services: [], activeServiceId: null, settings,
  }, "2026-12-30T00:00:00.000Z"));
  assert.equal(backup.ok, true);
  if (backup.ok) {
    assert.equal(findTheme(factory.id, backup.data.settings.customThemes)?.textColor, "#abc123");
    assert.equal(backup.data.settings.defaultThemeId, factory.id);
    assert.equal(findTheme(oldCustom.id, backup.data.settings.customThemes)?.wordAnimation, "subir");
    assert.equal(findTheme(oldCustom.id, backup.data.settings.customThemes)?.wordSpeed, 0.5);
  }

  const copy = createCustomThemeFrom(chosen ?? factory, { id: "tema-copia" });
  assert.equal(copy.builtinOverride, undefined);
  themes = upsertCustomTheme(themes, copy);
  assert.equal(countCustomThemes(themes), 1);
  themes = removeCustomTheme(themes, factory.id);
  assert.deepEqual(findTheme(factory.id, themes), factory);
  assert.equal(findTheme(copy.id, themes)?.textColor, "#abc123");
});

test("override de fábrica não consome as 60 vagas da igreja nem duplica entrada", () => {
  const many = Array.from({ length: 60 }, (_, index) =>
    customTheme({ id: `tema-${index}`, name: `Tema ${index}` }),
  );
  const override = createBuiltinThemeDraft(builtinThemeAt(0));
  const list = normalizeCustomThemes([...many, override, override]);
  assert.equal(countCustomThemes(list), 60);
  assert.equal(list.length, 61);
  assert.equal(allThemes(list).length, BUILTIN_THEMES.length + 60);
  assert.equal(upsertCustomTheme(many, override).length, 61);
  assert.equal(upsertCustomTheme(list, customTheme({ id: "tema-extra" })).length, 61);
});

test("cores: hex curto expande, inválida é null", () => {
  assert.equal(normalizeHexColor("#FDE68A"), "#fde68a");
  assert.equal(normalizeHexColor("#abc"), "#aabbcc");
  assert.equal(normalizeHexColor("red"), null);
  assert.equal(normalizeHexColor("#12345"), null);
  assert.equal(normalizeHexColor(42), null);
});

// ---- Contraste ----

test("contraste: branco no preto é 21:1; tema claro com texto branco avisa", () => {
  assert.ok(Math.abs(contrastRatio("#ffffff", "#000000") - 21) < 0.01);
  assert.equal(themeContrast(BUILTIN_THEMES[0]).level, "bom");

  const washed = customTheme({
    textColor: "#ffffff",
    background: {
      ...customTheme().background,
      kind: "solid",
      color: "#f5f5f4",
      css: undefined,
      overlay: 0,
    },
  });
  const contrast = themeContrast(washed);
  assert.equal(contrast.level, "insuficiente");
  assert.ok(contrast.textRatio < 3);

  // Escurecimento do fundo melhora o contraste de verdade.
  const darkened = {
    ...washed,
    background: { ...washed.background, overlay: 0.85 },
  };
  assert.ok(themeContrast(darkened).textRatio > contrast.textRatio);
});

// ---- Prioridade item > música > culto > padrão ----

test("prioridade: item manda, depois música, culto e padrão", () => {
  const custom = [customTheme()];
  const base = {
    customThemes: custom,
    defaultThemeId: "verde-azulado",
    legacyThemeIndex: 0,
  };
  assert.equal(
    resolveThemeSelection({
      ...base,
      itemThemeId: "dourado",
      songThemeId: "tema-igreja",
      serviceThemeId: "azul-profundo",
    }).theme.id,
    "dourado",
  );
  const song = resolveThemeSelection({
    ...base,
    songThemeId: "tema-igreja",
    serviceThemeId: "azul-profundo",
  });
  assert.equal(song.theme.id, "tema-igreja");
  assert.equal(song.source, "musica");
  assert.equal(song.themeIndex, 0); // reserva legada p/ projeção antiga

  const service = resolveThemeSelection({
    ...base,
    serviceThemeId: "azul-profundo",
  });
  assert.equal(service.theme.id, "azul-profundo");
  assert.equal(service.source, "culto");

  const fallback = resolveThemeSelection(base);
  assert.equal(fallback.theme.id, "verde-azulado");
  assert.equal(fallback.source, "padrao");
});

test("prioridade: tema excluído cai para o próximo nível; legado do item vale", () => {
  const custom = [customTheme()];
  const selection = resolveThemeSelection({
    customThemes: custom,
    itemThemeId: "tema-excluido",
    songThemeId: "tambem-excluido",
    serviceThemeId: "vinho-conferencia",
    defaultThemeId: "verde-azulado",
    legacyThemeIndex: 0,
  });
  assert.equal(selection.theme.id, "vinho-conferencia");
  assert.equal(selection.source, "culto");

  const legacyItem = resolveThemeSelection({
    customThemes: custom,
    itemThemeIndex: 3,
    songThemeId: "tema-igreja",
    defaultThemeId: "verde-azulado",
    legacyThemeIndex: 0,
  });
  assert.equal(legacyItem.theme.id, "rosa-vinho");
  assert.equal(legacyItem.source, "item");
  assert.equal(legacyItem.themeIndex, 3);

  const onlyLegacy = resolveThemeSelection({
    customThemes: [],
    legacyThemeIndex: 2,
  });
  assert.equal(onlyLegacy.theme.id, "roxo-indigo");
});

test("velocidade das palavras e alinhamento efetivos", () => {
  const fast = customTheme({ wordSpeed: 2 });
  assert.equal(effectiveWordMs(420, fast), 210);
  assert.equal(effectiveWordMs(420, customTheme({ wordSpeed: 0.5 })), 840);
  assert.equal(effectiveWordMs(100, customTheme({ wordSpeed: 2.5 })), 80);

  const leftTheme = customTheme({ align: "left" });
  // Saída no padrão do papel: tema define. Saída ajustada: saída manda.
  assert.equal(
    effectiveThemeAlign(leftTheme, defaultOutputConfig("main"), "main"),
    "left",
  );
  assert.equal(
    effectiveThemeAlign(
      leftTheme,
      { ...defaultOutputConfig("main"), align: "right" },
      "main",
    ),
    "right",
  );
});

// ---- Criar/duplicar/excluir ----

test("criar cópia de embutido preserva visual e vira personalizado", () => {
  const copy = createCustomThemeFrom(BUILTIN_THEMES[4], {
    now: "2026-12-13T00:00:00.000Z",
  });
  assert.equal(copy.builtin, false);
  assert.equal(copy.name, "Dourado (cópia)");
  assert.equal(copy.background.css, BUILTIN_THEMES[4].background.css);
  assert.notEqual(copy.id, "dourado");

  const list = upsertCustomTheme([], copy);
  assert.equal(list.length, 1);
  const renamed = { ...copy, name: "Ceia dourada" };
  assert.equal(upsertCustomTheme(list, renamed)[0].name, "Ceia dourada");
  assert.equal(removeCustomTheme(list, copy.id).length, 0);
  assert.equal(findTheme(copy.id, list)?.name, "Dourado (cópia)");
  assert.equal(findTheme("inexistente", list), null);
});

// ---- Fundos de mídia ----

test("mídia local: tipo/tamanho validados com limites declarados", () => {
  assert.equal(
    validateThemeMediaFile({ type: "image/png", size: 1000 }, "image").ok,
    true,
  );
  assert.equal(
    validateThemeMediaFile({ type: "image/svg+xml", size: 1000 }, "image").ok,
    false,
  );
  assert.equal(
    validateThemeMediaFile(
      { type: "image/png", size: MAX_THEME_IMAGE_BYTES + 1 },
      "image",
    ).ok,
    false,
  );
  assert.equal(
    validateThemeMediaFile({ type: "video/mp4", size: 1000 }, "video").ok,
    true,
  );
  assert.equal(
    validateThemeMediaFile(
      { type: "video/webm", size: MAX_THEME_VIDEO_BYTES + 1 },
      "video",
    ).ok,
    false,
  );
  assert.equal(
    validateThemeMediaFile({ type: "video/quicktime", size: 1000 }, "video").ok,
    false,
  );
});

test("mídia: data URL e URL https validados; esquemas perigosos recusados", () => {
  assert.equal(
    isValidThemeMediaDataUrl("image", "data:image/png;base64,iVBORw0KGgo="),
    true,
  );
  assert.equal(
    isValidThemeMediaDataUrl("video", "data:image/png;base64,iVBORw0KGgo="),
    false,
  );
  assert.equal(
    isValidThemeMediaDataUrl("image", "data:text/html;base64,PHNjcmlwdD4="),
    false,
  );
  assert.equal(validateThemeMediaRef("https://exemplo.com/fundo.mp4").ok, true);
  assert.equal(validateThemeMediaRef("http://exemplo.com/fundo.mp4").ok, false);
  assert.equal(validateThemeMediaRef("javascript:alert(1)").ok, false);
  assert.equal(validateThemeMediaRef("data:video/mp4;base64,AAAA").ok, false);
  assert.equal(validateThemeMediaRef("file:///etc/passwd").ok, false);

  // URL perigosa gravada num tema é removida na normalização.
  const theme = normalizeResolvedTheme({
    ...customTheme(),
    background: {
      ...customTheme().background,
      kind: "video",
      mediaRef: "javascript:alert(1)",
    },
  });
  assert.equal(theme?.background.mediaRef, undefined);
});

test("fundo CSS complexo: só gradientes seguros", () => {
  assert.equal(isValidBackgroundCss(BUILTIN_THEMES[0].background.css), true);
  assert.equal(isValidBackgroundCss("linear-gradient(180deg, #000, #fff)"), true);
  assert.equal(isValidBackgroundCss("url(https://exemplo.com/x.png)"), false);
  assert.equal(
    isValidBackgroundCss("linear-gradient(red, blue); background: url(x)"),
    false,
  );
  assert.equal(isValidBackgroundCss("expression(alert(1))"), false);
});

test("tema com mídia local: strip remove data URL e mantém o nome", () => {
  const theme = customTheme({
    background: {
      ...customTheme().background,
      kind: "video",
      mediaName: "abertura.mp4",
      mediaDataUrl: "data:video/mp4;base64,AAAA",
    },
  });
  assert.equal(themeHasLocalMedia(theme), true);
  const stripped = stripThemeMedia(theme);
  assert.equal(stripped.background.mediaDataUrl, undefined);
  assert.equal(stripped.background.mediaName, "abertura.mp4");
});

// ---- Pacotes exportar/importar ----

test("pacote: exportar e importar preserva o tema sem mídia embutida", () => {
  const theme = customTheme({
    background: {
      ...customTheme().background,
      kind: "image",
      mediaName: "fundo.png",
      mediaDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  });
  const json = serializeThemePackage(theme, "2026-12-13T00:00:00.000Z");
  assert.ok(!json.includes("base64"));
  const parsed = parseThemePackage(json, []);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.theme.id, "tema-igreja");
    assert.equal(parsed.theme.name, "Tema da igreja");
    assert.equal(parsed.mediaOmitted, true);
    assert.ok(parsed.warnings.some((warning) => warning.includes("fundo.png")));
    assert.equal(parsed.duplicate, null);
  }
  assert.equal(themePackageFileName(theme), "louvorpro-tema-tema-da-igreja.json");
});

test("pacote: duplicado é sinalizado e importar nunca sobrescreve", () => {
  const existing = [customTheme()];
  const parsed = parseThemePackage(serializeThemePackage(customTheme()), existing);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  assert.equal(parsed.duplicate, "id");
  const prepared = prepareImportedTheme(
    parsed.theme,
    existing,
    "2026-12-13T00:00:00.000Z",
  );
  assert.notEqual(prepared.id, "tema-igreja");
  assert.equal(prepared.name, "Tema da igreja (importado)");
  // O existente continua intacto.
  assert.equal(existing[0].name, "Tema da igreja");

  const byName = parseThemePackage(
    serializeThemePackage(customTheme({ id: "tema-outro" })),
    existing,
  );
  assert.equal(byName.ok && byName.duplicate, "nome");
});

test("pacote: arquivo inválido é rejeitado com mensagem clara", () => {
  assert.equal(parseThemePackage("não é json").ok, false);
  assert.equal(parseThemePackage({ app: "outro", kind: "tema" }).ok, false);
  assert.equal(
    parseThemePackage({
      app: "louvorpro",
      kind: "tema",
      version: 99,
      theme: customTheme(),
    }).ok,
    false,
  );
  assert.equal(
    parseThemePackage({
      app: "louvorpro",
      kind: "tema",
      version: 1,
      theme: { id: "x" },
    }).ok,
    false,
  );
});

// ---- Migração e schemas ----

test("clampSettings: themeIndex legado migra para defaultThemeId", () => {
  const migrated = clampSettings({ themeIndex: 3, wordMs: 420 });
  assert.equal(migrated.defaultThemeId, "rosa-vinho");
  assert.equal(migrated.themeIndex, 3);
  assert.deepEqual(migrated.customThemes, []);

  const custom = clampSettings({
    themeIndex: 2,
    defaultThemeId: "tema-igreja",
    customThemes: [customTheme()],
  });
  assert.equal(custom.defaultThemeId, "tema-igreja");
  assert.equal(custom.themeIndex, 2); // reserva legada preservada
  assert.equal(custom.customThemes.length, 1);

  const builtin = clampSettings({ themeIndex: 0, defaultThemeId: "dourado" });
  assert.equal(builtin.themeIndex, 4); // espelho do embutido padrão
});

test("settingsSchema: cliente antigo sem temas entrega undefined (preserva)", () => {
  const oldClient = settingsSchema.safeParse({
    themeIndex: 1,
    wordMs: 420,
    bpm: 96,
    sensitivity: 1,
    pulseMode: "off",
  });
  assert.equal(oldClient.success, true);
  if (oldClient.success) {
    assert.equal(oldClient.data.customThemes, undefined);
    assert.equal(oldClient.data.defaultThemeId, undefined);
  }
  const newClient = settingsSchema.safeParse({
    ...DEFAULT_SETTINGS,
    customThemes: [customTheme()],
  });
  assert.equal(newClient.success, true);
  if (newClient.success) {
    assert.equal(newClient.data.customThemes?.length, 1);
  }
});

test("item do plano: themeIndex legado migra para themeId na leitura", () => {
  const [item] = parsePlanItems([
    { id: "i1", type: "song", title: "Louvor", themeIndex: 4 },
  ]);
  assert.equal(item.themeId, "dourado");
  assert.equal(item.themeIndex, 4);

  const [custom] = parsePlanItems([
    { id: "i2", type: "text", title: "Aviso", themeId: "tema-igreja" },
  ]);
  assert.equal(custom.themeId, "tema-igreja");
});

test("música e culto carregam themeId; antigo ganha herdar", () => {
  const [song] = parseSongs([
    {
      id: "m1",
      title: "Louvor",
      themeId: "tema-igreja",
      phrases: [{ id: "f1", text: "Frase" }],
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    },
    {
      id: "m2",
      title: "Antiga",
      phrases: [{ id: "f2", text: "Frase" }],
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    },
  ]);
  assert.equal(song.themeId, "tema-igreja");

  const [service] = parseServices([
    {
      id: "c1",
      name: "Culto",
      themeId: "azul-profundo",
      items: [],
      createdAt: "2026-12-13T00:00:00.000Z",
      updatedAt: "2026-12-13T00:00:00.000Z",
    },
  ]);
  assert.equal(service.themeId, "azul-profundo");
});

test("mensagem entre abas: aba antiga sinaliza themesAbsent", () => {
  const base = {
    type: "local-state",
    originId: "aba-1",
    songs: [],
    setlist: [],
    sentAt: 1,
    services: [],
    activeServiceId: null,
  };
  const oldTab = parseLocalStateMessage({
    ...base,
    settings: { themeIndex: 0, wordMs: 420, bpm: 96, sensitivity: 1, pulseMode: "off" },
  });
  assert.equal(oldTab?.themesAbsent, true);

  const newTab = parseLocalStateMessage({ ...base, settings: DEFAULT_SETTINGS });
  assert.equal(newTab?.themesAbsent, false);
});

// ---- ProjectionState v5/v6 retrocompatível ----

test("estado v5/v6 carrega tema resolvido saneado com mídia local", () => {
  const theme = {
    ...customTheme(),
    background: {
      ...customTheme().background,
      kind: "image" as const,
      mediaName: "fundo.png",
      mediaDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  };
  const parsed = parseProjectionState({
    version: 5,
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 2,
    themeId: theme.id,
    theme,
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
  });
  assert.ok(parsed);
  assert.equal(parsed.version, 15); // D37–D41: estado normaliza para v15
  assert.equal(parsed.theme?.id, "tema-igreja");
  assert.equal(
    parsed.theme?.background.mediaDataUrl,
    "data:image/png;base64,iVBORw0KGgo=",
  );
});

test("estado antigo v1–v4 ganha tema embutido do themeIndex", () => {
  for (const version of [1, 2, 3, 4]) {
    const parsed = parseProjectionState({
      version,
      phrase: "Frase",
      nextPhrase: "",
      songTitle: "Música",
      themeIndex: 4,
      wordMs: 420,
      emergency: false,
      phraseKey: "k",
      updatedAt: 10,
    });
    assert.ok(parsed);
    assert.equal(parsed.version, 15); // D37–D41: estado normaliza para v15
    assert.equal(parsed.theme?.id, "dourado");
    assert.equal(parsed.themeId, "dourado");
    assert.equal(parsed.theme?.background.css, THEMES[4].background);
  }
});

test("estado com tema quebrado cai para o embutido sem derrubar o telão", () => {
  const parsed = parseProjectionState({
    version: 5,
    phrase: "Frase",
    nextPhrase: "",
    songTitle: "Música",
    themeIndex: 1,
    theme: { id: "x", background: { kind: "video", mediaRef: "javascript:1" } },
    wordMs: 420,
    emergency: false,
    phraseKey: "k",
    updatedAt: 10,
  });
  assert.ok(parsed);
  assert.equal(parsed.theme?.id, "laranja-queimado");
});

// ---- Backup com/sem temas ----

test("backup v5 preserva temas personalizados e seleções, sem mídia", () => {
  const theme = customTheme({
    background: {
      ...customTheme().background,
      kind: "image",
      mediaName: "fundo.png",
      mediaDataUrl: "data:image/png;base64,iVBORw0KGgo=",
    },
  });
  const data = {
    songs: [],
    setlist: [],
    settings: {
      ...DEFAULT_SETTINGS,
      defaultThemeId: "tema-igreja",
      customThemes: [theme],
    },
    services: [],
    activeServiceId: null,
  };
  const file = createBackup(data, "2026-12-13T00:00:00.000Z");
  assert.equal(file.version, 11); // Fase 19: backup v11
  const json = serializeBackup(data, "2026-12-13T00:00:00.000Z");
  assert.ok(!json.includes("base64")); // mídia local fora do backup
  const parsed = parseBackup(json);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.settings.defaultThemeId, "tema-igreja");
    assert.equal(parsed.data.settings.customThemes.length, 1);
    assert.equal(
      parsed.data.settings.customThemes[0].background.mediaName,
      "fundo.png",
    );
    assert.equal(
      parsed.data.settings.customThemes[0].background.mediaDataUrl,
      undefined,
    );
  }
});

test("backup antigo v3 sem temas importa e migra o tema padrão", () => {
  const parsed = parseBackup({
    app: "louvorpro",
    version: 3,
    exportedAt: "2026-12-12T00:00:00.000Z",
    songs: [],
    setlist: [],
    settings: {
      themeIndex: 2,
      wordMs: 420,
      bpm: 96,
      sensitivity: 1,
      pulseMode: "off",
    },
    services: [],
    activeServiceId: null,
  });
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.data.settings.defaultThemeId, "roxo-indigo");
    assert.deepEqual(parsed.data.settings.customThemes, []);
  }
});
