import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMediaAsset,
  encodeLocalMediaRef,
  inspectMediaBytes,
  isHeavyMedia,
  isLocalMediaRef,
  isValidMediaDataUrl,
  isValidMediaPosterDataUrl,
  localMediaBackupWarning,
  MAX_ANIMATED_MEDIA_BYTES,
  MAX_MEDIA_ASSETS,
  MAX_MEDIA_FILE_BYTES,
  MAX_MEDIA_LIBRARY_BYTES,
  MAX_VIDEO_MEDIA_BYTES,
  mediaEndedAction,
  mediaKindOf,
  mediaLibraryUsage,
  mediaNameFromFileName,
  mediaObjectFit,
  mediaPlaybackDecision,
  mediaUsageInServices,
  normalizeMediaLibrary,
  parseLocalMediaRef,
  removeMediaAsset,
  renameMediaAsset,
  resolvePlanMedia,
  searchMediaAssets,
  serializeMediaLibrary,
  sniffImageMime,
  sniffMediaMime,
  validateMediaDimensions,
  validateMediaUpload,
  validateVideoDuration,
  withLocalMediaOptions,
  type MediaAsset,
} from "../lib/media-library";
import { contentSecurityPolicy } from "../lib/security";
import { validateMediaRef } from "../lib/service-plan";
import { parseProjectionState, DEFAULT_SETTINGS } from "../lib/schemas";
import { publicStateFromProjection } from "../lib/follow-along";
import { scopedStorageKey } from "../lib/namespace";
import { STORAGE_KEYS } from "../lib/repository";
import { parseBackup, serializeBackup, summarizeBackup } from "../lib/backup";
import type { ProjectionState, ServicePlan } from "../lib/types";

/**
 * Biblioteca de mídia local (D33 + movimento): fixtures fictícias
 * geradas aqui, sem rede e sem arquivo real. Cobre upload
 * válido/inválido por magic bytes/container (imagem fixa, GIF/WebP
 * animado, MP4/WebM; MOV/MKV/AVI/HTML disfarçado recusados), tetos
 * por tipo, isolamento por conta/igreja, item do plano,
 * enquadramento, loop ligado/desligado, som, congelar/pausar/
 * reduced-motion/desempenho leve, excluir em uso, reabrir saída
 * (estado v14 ida-e-volta), público sem arquivo e backup com aviso.
 */

const PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);
const SVG_MALICIOSO = new TextEncoder().encode(
  '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>',
);
const HTML_DISFARCADO = new TextEncoder().encode(
  "<html><script>alert(1)</script></html>",
);

function dataUrl(mime: string, bytes: Uint8Array): string {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

function asset(patch: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: "midia-ceia-1",
    name: "Arte da ceia",
    mime: "image/png",
    size: PNG_BYTES.length,
    width: 1920,
    height: 1080,
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
    dataUrl: dataUrl("image/png", PNG_BYTES),
    ...patch,
  };
}

function serviceWithMedia(): ServicePlan {
  return {
    id: "culto-1",
    name: "Culto de domingo",
    type: "domingo-noite",
    isTemplate: false,
    items: [
      {
        id: "item-1",
        type: "image",
        title: "Arte da ceia",
        mediaRef: encodeLocalMediaRef({
          mediaId: "midia-ceia-1",
          fit: "cover",
          background: "#101010",
          name: "Arte da ceia",
        }),
      },
    ],
    createdAt: "2026-12-17T10:00:00.000Z",
    updatedAt: "2026-12-17T10:00:00.000Z",
  };
}

test("magic bytes: PNG/JPG/WebP reais passam, extensão não manda", () => {
  assert.equal(sniffImageMime(PNG_BYTES), "image/png");
  assert.equal(sniffImageMime(JPEG_BYTES), "image/jpeg");
  assert.equal(sniffImageMime(WEBP_BYTES), "image/webp");
  assert.equal(sniffImageMime(HTML_DISFARCADO), null);
  // JPEG renomeado para .png continua JPEG pelo conteúdo.
  const check = validateMediaUpload({
    size: JPEG_BYTES.length,
    bytes: JPEG_BYTES,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.deepEqual(check, {
    ok: true,
    mime: "image/jpeg",
    kind: "still",
    animated: false,
  });
});

test("upload inválido: SVG com script, HTML disfarçado e vazio são recusados", () => {
  const svg = validateMediaUpload({
    size: SVG_MALICIOSO.length,
    bytes: SVG_MALICIOSO,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(svg.ok, false);
  if (!svg.ok) assert.match(svg.error, /SVG não é aceito/);

  const html = validateMediaUpload({
    size: HTML_DISFARCADO.length,
    bytes: HTML_DISFARCADO,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(html.ok, false);
  if (!html.ok) assert.match(html.error, /não é mídia aceita/);

  const vazio = validateMediaUpload({
    size: 0,
    bytes: new Uint8Array(),
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(vazio.ok, false);
});

test("tetos: arquivo, biblioteca total, quantidade e dimensões", () => {
  const grande = validateMediaUpload({
    size: MAX_MEDIA_FILE_BYTES + 1,
    bytes: PNG_BYTES,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(grande.ok, false);
  if (!grande.ok) assert.match(grande.error, /limite por imagem/);

  const cheia = validateMediaUpload({
    size: 1024,
    bytes: PNG_BYTES,
    currentBytes: MAX_MEDIA_LIBRARY_BYTES,
    currentCount: 3,
  });
  assert.equal(cheia.ok, false);
  if (!cheia.ok) assert.match(cheia.error, /limite total/);

  const muitas = validateMediaUpload({
    size: 1024,
    bytes: PNG_BYTES,
    currentBytes: 0,
    currentCount: MAX_MEDIA_ASSETS,
  });
  assert.equal(muitas.ok, false);

  assert.equal(validateMediaDimensions(1920, 1080).ok, true);
  assert.equal(validateMediaDimensions(20000, 20000).ok, false);
  assert.equal(validateMediaDimensions(0, 0).ok, false);
});

test("biblioteca: adicionar, buscar sem acento, renomear, uso e excluir", () => {
  const ceia = asset();
  const abertura = asset({
    id: "midia-abertura-1",
    name: "Abertura coração",
    size: 2048,
    updatedAt: "2026-12-17T11:00:00.000Z",
  });
  let result = addMediaAsset([], ceia);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  result = addMediaAsset(result.assets, abertura);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const assets = result.assets;

  assert.equal(addMediaAsset(assets, ceia).ok, false, "duplicada recusa");
  assert.deepEqual(
    searchMediaAssets(assets, "coracao").map((a) => a.id),
    ["midia-abertura-1"],
  );
  assert.equal(searchMediaAssets(assets, "").length, 2);

  const renamed = renameMediaAsset(assets, ceia.id, "Ceia de dezembro");
  assert.equal(renamed.ok, true);
  if (renamed.ok) {
    assert.equal(
      renamed.assets.find((a) => a.id === ceia.id)?.name,
      "Ceia de dezembro",
    );
  }
  assert.equal(renameMediaAsset(assets, ceia.id, "  ").ok, false);

  const usage = mediaLibraryUsage(assets);
  assert.equal(usage.count, 2);
  assert.equal(usage.bytes, ceia.size + abertura.size);
  assert.ok(usage.percent >= 0 && usage.percent <= 100);

  assert.deepEqual(
    removeMediaAsset(assets, ceia.id).map((a) => a.id),
    ["midia-abertura-1"],
  );
  assert.equal(mediaNameFromFileName("C:\\artes\\Ceia Final.PNG"), "Ceia Final");
});

test("armazenamento: documento ida-e-volta saneado, quebrado é descartado", () => {
  const assets = [asset()];
  const restored = normalizeMediaLibrary(
    JSON.parse(serializeMediaLibrary(assets)) as unknown,
  );
  assert.deepEqual(restored, assets);

  const quebrado = normalizeMediaLibrary({
    assets: [
      asset(),
      { ...asset({ id: "midia-x-1" }), dataUrl: "data:text/html;base64,PHNjcmlwdD4=" },
      { ...asset({ id: "midia-y-1" }), mime: "image/svg+xml" },
      asset(), // duplicada
      "lixo",
    ],
  });
  assert.deepEqual(
    quebrado.map((a) => a.id),
    ["midia-ceia-1"],
  );
  assert.equal(isValidMediaDataUrl(asset().dataUrl), true);
  assert.equal(isValidMediaDataUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
});

test("isolamento: chave da biblioteca é por conta/igreja, nunca mescla", () => {
  const base = STORAGE_KEYS.mediaLibrary;
  const local = scopedStorageKey(base, { kind: "local" });
  const contaA = scopedStorageKey(base, { kind: "user", userId: "u-a" });
  const contaB = scopedStorageKey(base, { kind: "user", userId: "u-b" });
  const igreja1 = scopedStorageKey(base, {
    kind: "user",
    userId: "u-a",
    churchId: "ig-1",
  });
  const igreja2 = scopedStorageKey(base, {
    kind: "user",
    userId: "u-a",
    churchId: "ig-2",
  });
  assert.equal(new Set([local, contaA, contaB, igreja1, igreja2]).size, 5);
});

test("referência do plano: codifica id/enquadramento/fundo/nome, sem arquivo", () => {
  const ref = encodeLocalMediaRef({
    mediaId: "midia-ceia-1",
    fit: "cover",
    background: "#A0B0C0",
    name: "Arte da ceia",
  });
  assert.ok(ref.startsWith("louvorpro-media:midia-ceia-1?"));
  assert.ok(!ref.includes("base64"), "arquivo nunca viaja na referência");
  assert.deepEqual(parseLocalMediaRef(ref), {
    mediaId: "midia-ceia-1",
    fit: "cover",
    background: "#a0b0c0",
    loop: true,
    sound: false,
    kind: undefined,
    name: "Arte da ceia",
  });
  assert.equal(isLocalMediaRef(ref), true);
  assert.equal(parseLocalMediaRef("louvorpro-media:../etc"), null);
  assert.equal(parseLocalMediaRef("https://exemplo.com/a.png"), null);

  const trocado = withLocalMediaOptions(ref, { fit: "fill", background: "lixo" });
  assert.deepEqual(parseLocalMediaRef(trocado), {
    mediaId: "midia-ceia-1",
    fit: "fill",
    background: "#000000",
    loop: true,
    sound: false,
    kind: undefined,
    name: "Arte da ceia",
  });

  // validateMediaRef: local válida, esquema perigoso continua recusado.
  assert.deepEqual(validateMediaRef(ref), {
    ok: true,
    kind: "local",
    loadable: false,
  });
  assert.equal(validateMediaRef("javascript:alert(1)").ok, false);
  assert.equal(validateMediaRef("data:image/png;base64,AAAA").ok, false);
  assert.deepEqual(validateMediaRef("https://exemplo.com/a.png"), {
    ok: true,
    kind: "url",
    loadable: true,
  });
});

test("enquadramento: preencher/caber/esticar viram object-fit", () => {
  assert.equal(mediaObjectFit("cover"), "cover");
  assert.equal(mediaObjectFit("contain"), "contain");
  assert.equal(mediaObjectFit("fill"), "fill");
  for (const fit of ["cover", "contain", "fill"] as const) {
    const ref = encodeLocalMediaRef({
      mediaId: "midia-ceia-1",
      fit,
      background: "#000000",
    });
    const resolved = resolvePlanMedia({
      mediaRef: ref,
      assets: [asset()],
      libraryLoaded: true,
    });
    assert.equal(resolved.status, "local-ok");
    if (resolved.status === "local-ok") assert.equal(resolved.fit, fit);
  }
});

test("item do plano: resolve local, URL, carregando e ausente digno", () => {
  const service = serviceWithMedia();
  const ref = service.items[0].mediaRef;

  const ok = resolvePlanMedia({
    mediaRef: ref,
    assets: [asset()],
    libraryLoaded: true,
  });
  assert.equal(ok.status, "local-ok");
  if (ok.status === "local-ok") {
    assert.equal(ok.src, asset().dataUrl);
    assert.equal(ok.background, "#101010");
    assert.equal(ok.name, "Arte da ceia");
  }

  const carregando = resolvePlanMedia({
    mediaRef: ref,
    assets: [],
    libraryLoaded: false,
  });
  assert.equal(carregando.status, "local-loading");

  // Excluir em uso / plano de outro aparelho: item fica, estado digno.
  assert.deepEqual(mediaUsageInServices([service], "midia-ceia-1"), [
    { serviceName: "Culto de domingo", itemTitle: "Arte da ceia" },
  ]);
  const semArquivo = resolvePlanMedia({
    mediaRef: removeMediaAsset([asset()], "midia-ceia-1").length
      ? ref
      : ref,
    assets: removeMediaAsset([asset()], "midia-ceia-1"),
    libraryLoaded: true,
  });
  assert.equal(semArquivo.status, "local-missing");
  if (semArquivo.status === "local-missing") {
    assert.equal(semArquivo.name, "Arte da ceia");
  }

  const url = resolvePlanMedia({
    mediaRef: "https://exemplo.com/arte.png",
    assets: [],
    libraryLoaded: true,
  });
  assert.equal(url.status, "url");
  assert.equal(
    resolvePlanMedia({ mediaRef: undefined, assets: [], libraryLoaded: true })
      .status,
    "none",
  );
  assert.equal(
    resolvePlanMedia({
      mediaRef: "javascript:alert(1)",
      assets: [],
      libraryLoaded: true,
    }).status,
    "none",
  );
});

function liveStateWithMedia(): ProjectionState {
  const service = serviceWithMedia();
  return {
    version: 14,
    phrase: "Arte da ceia",
    nextPhrase: "",
    songTitle: "Arte da ceia",
    themeIndex: 0,
    wordMs: 300,
    emergency: false,
    phraseKey: "item-1",
    updatedAt: 1,
    displayMode: "content",
    frozen: true,
    planItemId: "item-1",
    planItem: {
      itemId: "item-1",
      kind: "image",
      title: "Arte da ceia",
      mediaRef: service.items[0].mediaRef,
      mediaDataUrl: asset().dataUrl,
      mediaName: "Arte da ceia",
      mediaFit: "cover",
      mediaBackground: "#101010",
    },
  };
}

test("reabrir saída: estado v14 ida-e-volta mantém imagem e congelado", () => {
  const state = liveStateWithMedia();
  const restored = parseProjectionState(
    JSON.parse(JSON.stringify(state)) as unknown,
  );
  assert.ok(restored);
  assert.equal(restored.version, 14);
  assert.equal(restored.frozen, true);
  assert.equal(restored.planItem?.mediaDataUrl, asset().dataUrl);
  assert.equal(restored.planItem?.mediaFit, "cover");
  assert.equal(restored.planItem?.mediaBackground, "#101010");
  assert.ok(isLocalMediaRef(restored.planItem?.mediaRef));
});

test("estado saneado: data URL inválido cai, referência perigosa cai", () => {
  const state = liveStateWithMedia();
  const adulterado = parseProjectionState({
    ...state,
    planItem: {
      ...state.planItem,
      mediaRef: "javascript:alert(1)",
      mediaDataUrl: "data:image/svg+xml;base64,PHN2Zz48c2NyaXB0Pg==",
      mediaBackground: "red; background:url(x)",
      mediaFit: "esticar-tudo",
    },
  });
  assert.ok(adulterado);
  assert.equal(adulterado.planItem?.mediaRef, undefined);
  assert.equal(adulterado.planItem?.mediaDataUrl, undefined);
  assert.equal(adulterado.planItem?.mediaBackground, "#000000");
  assert.equal(adulterado.planItem?.mediaFit, "contain");
});

test("público (/acompanhar) nunca recebe arquivo, referência nem nome da mídia", () => {
  const publico = publicStateFromProjection(liveStateWithMedia());
  const texto = JSON.stringify(publico);
  assert.ok(!texto.includes("base64"));
  assert.ok(!texto.includes("louvorpro-media"));
  assert.ok(!texto.includes("data:image"));
  assert.equal(publico.kind, "espera");
});

test("backup: referência viaja com aviso claro, arquivo não vai", () => {
  const service = serviceWithMedia();
  const warning = localMediaBackupWarning([service]);
  assert.ok(warning);
  assert.match(warning, /NÃO vai no backup/);
  assert.equal(localMediaBackupWarning([]), null);

  const text = serializeBackup({
    songs: [],
    setlist: [],
    settings: DEFAULT_SETTINGS,
    services: [service],
    activeServiceId: service.id,
  });
  assert.ok(!text.includes("base64"), "arquivo fora do backup");
  assert.ok(text.includes("louvorpro-media:midia-ceia-1"));

  const parsed = parseBackup(text);
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const summary = summarizeBackup(parsed);
    assert.ok(
      summary.warnings.some((w) => w.includes("biblioteca deste computador")),
      "pré-visualização avisa antes de restaurar",
    );
    // Referência sobrevive à restauração; sem arquivo aqui, estado digno.
    const restoredRef = parsed.data.services[0].items[0].mediaRef;
    assert.equal(
      resolvePlanMedia({
        mediaRef: restoredRef,
        assets: [],
        libraryLoaded: true,
      }).status,
      "local-missing",
    );
    // Restaurando neste computador (biblioteca intacta): volta a imagem.
    assert.equal(
      resolvePlanMedia({
        mediaRef: restoredRef,
        assets: [asset()],
        libraryLoaded: true,
      }).status,
      "local-ok",
    );
  }
});

// ------------------------------------------------- movimento em loop

function gifBytes(frames: number, delayCs = 50): Uint8Array {
  const bytes: number[] = [
    ...new TextEncoder().encode("GIF89a"),
    1, 0, 1, 0, 0, 0, 0, // tela 1x1, sem tabela global
  ];
  for (let frame = 0; frame < frames; frame += 1) {
    bytes.push(
      0x21, 0xf9, 0x04, 0x00, delayCs & 0xff, (delayCs >> 8) & 0xff, 0, 0,
      0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, // descritor de imagem
      2, 2, 0x44, 0x01, 0, // dados LZW mínimos
    );
  }
  bytes.push(0x3b);
  return new Uint8Array(bytes);
}

function webpAnimadoBytes(): Uint8Array {
  const chunk = (fourcc: string, data: number[]): number[] => [
    ...new TextEncoder().encode(fourcc),
    data.length & 0xff, (data.length >> 8) & 0xff, 0, 0,
    ...data,
    ...(data.length % 2 ? [0] : []),
  ];
  const vp8x = chunk("VP8X", [0x02, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const anim = chunk("ANIM", [0, 0, 0, 0, 0, 0]);
  const anmf = (durationMs: number) =>
    chunk("ANMF", [
      0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
      durationMs & 0xff, (durationMs >> 8) & 0xff, (durationMs >> 16) & 0xff, 0,
    ]);
  const body = [
    ...new TextEncoder().encode("WEBP"),
    ...vp8x, ...anim, ...anmf(500), ...anmf(500),
  ];
  return new Uint8Array([
    ...new TextEncoder().encode("RIFF"),
    body.length & 0xff, (body.length >> 8) & 0xff, 0, 0,
    ...body,
  ]);
}

function ftypBytes(brand: string): Uint8Array {
  return new Uint8Array([
    0, 0, 0, 24,
    ...new TextEncoder().encode("ftyp"),
    ...new TextEncoder().encode(brand),
    0, 0, 0, 0,
    ...new TextEncoder().encode(brand),
  ]);
}

function ebmlBytes(docType: string): Uint8Array {
  return new Uint8Array([
    0x1a, 0x45, 0xdf, 0xa3,
    ...new TextEncoder().encode(`....${docType}....`),
  ]);
}

const GIF_ANIMADO = gifBytes(3);
const GIF_FIXO = gifBytes(1);
const WEBP_ANIMADO = webpAnimadoBytes();
const MP4_BYTES = ftypBytes("isom");
const WEBM_BYTES = ebmlBytes("webm");

function videoAsset(patch: Partial<MediaAsset> = {}): MediaAsset {
  return asset({
    id: "midia-fundo-1",
    name: "Fundo em movimento",
    mime: "video/mp4",
    size: MP4_BYTES.length,
    width: 1920,
    height: 1080,
    animated: true,
    durationSec: 12,
    posterDataUrl: dataUrl("image/jpeg", JPEG_BYTES),
    dataUrl: dataUrl("video/mp4", MP4_BYTES),
    ...patch,
  });
}

test("movimento: GIF/WebP animado e MP4/WebM pelo container, não pelo nome", () => {
  assert.equal(sniffMediaMime(GIF_ANIMADO), "image/gif");
  assert.equal(sniffMediaMime(MP4_BYTES), "video/mp4");
  assert.equal(sniffMediaMime(WEBM_BYTES), "video/webm");
  assert.equal(sniffImageMime(MP4_BYTES), null, "vídeo não é imagem");

  const gif = inspectMediaBytes(GIF_ANIMADO);
  assert.equal(gif?.kind, "animated");
  assert.equal(gif?.durationSec, 1.5);
  assert.equal(inspectMediaBytes(GIF_FIXO)?.kind, "still");
  const webp = inspectMediaBytes(WEBP_ANIMADO);
  assert.equal(webp?.kind, "animated");
  assert.equal(webp?.durationSec, 1);
  assert.equal(inspectMediaBytes(WEBP_BYTES)?.kind, "still");
  assert.equal(inspectMediaBytes(MP4_BYTES)?.kind, "video");
  assert.equal(mediaKindOf("image/gif", true), "animated");
  assert.equal(mediaKindOf("video/webm"), "video");

  const check = validateMediaUpload({
    size: WEBM_BYTES.length,
    bytes: WEBM_BYTES,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(check.ok, true);
  if (check.ok) assert.equal(check.kind, "video");
});

test("movimento recusado: MOV/MKV/AVI/FLV e disfarçado orientam converter", () => {
  const casos: Array<[Uint8Array, RegExp]> = [
    [ftypBytes("qt  "), /MOV\/QuickTime.*Converta para MP4/],
    [ebmlBytes("matroska"), /MKV\/Matroska.*Converta para MP4/],
    [
      new Uint8Array([
        ...new TextEncoder().encode("RIFF"),
        0, 0, 0, 0,
        ...new TextEncoder().encode("AVI "),
      ]),
      /AVI não toca.*Converta/,
    ],
    [new TextEncoder().encode("FLV\x01\x05"), /FLV não toca.*Converta/],
    [HTML_DISFARCADO, /não é mídia aceita.*MP4 \(H\.264\) ou WebM/],
    [SVG_MALICIOSO, /SVG não é aceito/],
  ];
  for (const [bytes, pattern] of casos) {
    const check = validateMediaUpload({
      size: bytes.length,
      bytes,
      currentBytes: 0,
      currentCount: 0,
    });
    assert.equal(check.ok, false);
    if (!check.ok) assert.match(check.error, pattern);
  }
});

test("tetos próprios: animação e vídeo maiores que imagem, com cota total", () => {
  const animacaoGrande = validateMediaUpload({
    size: MAX_ANIMATED_MEDIA_BYTES + 1,
    bytes: GIF_ANIMADO,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(animacaoGrande.ok, false);
  if (!animacaoGrande.ok) {
    assert.match(animacaoGrande.error, /limite por imagem em movimento/);
  }
  // Vídeo acima do teto de imagem, mas dentro do teto de vídeo: passa.
  assert.equal(
    validateMediaUpload({
      size: MAX_MEDIA_FILE_BYTES + 1,
      bytes: MP4_BYTES,
      currentBytes: 0,
      currentCount: 0,
    }).ok,
    true,
  );
  const videoGrande = validateMediaUpload({
    size: MAX_VIDEO_MEDIA_BYTES + 1,
    bytes: MP4_BYTES,
    currentBytes: 0,
    currentCount: 0,
  });
  assert.equal(videoGrande.ok, false);
  if (!videoGrande.ok) assert.match(videoGrande.error, /limite por vídeo/);

  const cheia = validateMediaUpload({
    size: 1024,
    bytes: MP4_BYTES,
    currentBytes: MAX_MEDIA_LIBRARY_BYTES,
    currentCount: 3,
  });
  assert.equal(cheia.ok, false);
  if (!cheia.ok) assert.match(cheia.error, /limite total/);

  assert.equal(validateMediaDimensions(3840, 2160, "video").ok, true);
  assert.equal(validateMediaDimensions(7680, 4320, "video").ok, false);
  assert.equal(validateVideoDuration(12).ok, true);
  assert.equal(validateVideoDuration(3600).ok, false);
  assert.equal(validateVideoDuration(Number.NaN).ok, false);
});

test("referência em movimento: loop ligado e mudo por padrão, desligável", () => {
  const ref = encodeLocalMediaRef({
    mediaId: "midia-fundo-1",
    fit: "cover",
    background: "#000000",
    kind: "video",
    name: "Fundo em movimento",
  });
  assert.deepEqual(parseLocalMediaRef(ref), {
    mediaId: "midia-fundo-1",
    fit: "cover",
    background: "#000000",
    loop: true,
    sound: false,
    kind: "video",
    name: "Fundo em movimento",
  });
  const semLoopComSom = withLocalMediaOptions(ref, {
    loop: false,
    sound: true,
  });
  assert.equal(parseLocalMediaRef(semLoopComSom)?.loop, false);
  assert.equal(parseLocalMediaRef(semLoopComSom)?.sound, true);
  assert.equal(parseLocalMediaRef(semLoopComSom)?.kind, "video");
  // Referência antiga (antes do adendo) lê loop ligado e mudo.
  const antiga = parseLocalMediaRef(
    "louvorpro-media:midia-ceia-1?fit=contain&bg=%23000000",
  );
  assert.equal(antiga?.loop, true);
  assert.equal(antiga?.sound, false);
  assert.ok(!ref.includes("base64"), "arquivo nunca viaja na referência");
});

test("item em movimento: resolve vídeo/animação, ausente digno, excluir em uso", () => {
  const ref = encodeLocalMediaRef({
    mediaId: "midia-fundo-1",
    fit: "fill",
    background: "#101010",
    loop: false,
    kind: "video",
    name: "Fundo em movimento",
  });
  const ok = resolvePlanMedia({
    mediaRef: ref,
    assets: [videoAsset()],
    libraryLoaded: true,
  });
  assert.equal(ok.status, "local-ok");
  if (ok.status === "local-ok") {
    assert.equal(ok.kind, "video");
    assert.equal(ok.loop, false);
    assert.equal(ok.sound, false);
    assert.equal(ok.fit, "fill");
    assert.equal(ok.posterDataUrl, dataUrl("image/jpeg", JPEG_BYTES));
    assert.equal(ok.durationSec, 12);
  }

  const gif = asset({
    id: "midia-gif-1",
    name: "Chamas",
    mime: "image/gif",
    size: GIF_ANIMADO.length,
    animated: true,
    durationSec: 1.5,
    dataUrl: dataUrl("image/gif", GIF_ANIMADO),
  });
  const okGif = resolvePlanMedia({
    mediaRef: encodeLocalMediaRef({
      mediaId: gif.id,
      fit: "cover",
      background: "#000000",
      kind: "animated",
      name: gif.name,
    }),
    assets: [gif],
    libraryLoaded: true,
  });
  assert.equal(okGif.status, "local-ok");
  if (okGif.status === "local-ok") {
    assert.equal(okGif.kind, "animated");
    assert.equal(okGif.loop, true);
  }

  // Excluir em uso / outro aparelho: item fica, estado digno com tipo.
  const service = serviceWithMedia();
  service.items[0] = { ...service.items[0], type: "video", mediaRef: ref };
  assert.deepEqual(mediaUsageInServices([service], "midia-fundo-1"), [
    { serviceName: "Culto de domingo", itemTitle: "Arte da ceia" },
  ]);
  const semArquivo = resolvePlanMedia({
    mediaRef: ref,
    assets: removeMediaAsset([videoAsset()], "midia-fundo-1"),
    libraryLoaded: true,
  });
  assert.equal(semArquivo.status, "local-missing");
  if (semArquivo.status === "local-missing") {
    assert.equal(semArquivo.kind, "video");
    assert.equal(semArquivo.name, "Fundo em movimento");
  }
  assert.match(localMediaBackupWarning([service]) ?? "", /NÃO vai no backup/);
});

test("reprodução: loop, congelar, pausar, reduced-motion e leve decidem", () => {
  const base = { kind: "video" as const, width: 1920, height: 1080, size: 8_000_000 };
  assert.equal(mediaPlaybackDecision(base), "play");
  assert.equal(mediaPlaybackDecision({ ...base, frozen: true }), "freeze-frame");
  assert.equal(
    mediaPlaybackDecision({ ...base, animationsPaused: true }),
    "poster",
  );
  assert.equal(
    mediaPlaybackDecision({ ...base, reducedMotion: true }),
    "poster",
  );
  assert.equal(mediaPlaybackDecision({ ...base, calm: true }), "poster");
  // Leve: vídeo pesado (1080p) pausa no poster; vídeo leve roda.
  assert.equal(isHeavyMedia(base), true);
  assert.equal(
    mediaPlaybackDecision({ ...base, performance: "leve" }),
    "poster",
  );
  assert.equal(
    mediaPlaybackDecision({
      kind: "video",
      width: 640,
      height: 360,
      size: 1_000_000,
      performance: "leve",
    }),
    "play",
  );
  assert.equal(
    mediaPlaybackDecision({ kind: "animated", frozen: true }),
    "freeze-frame",
  );
  assert.equal(mediaPlaybackDecision({ kind: "still", frozen: true }), "still");
  // Fim sem loop: vídeo no último quadro, animação no poster.
  assert.equal(mediaEndedAction("video", true), "restart");
  assert.equal(mediaEndedAction("video", false), "last-frame");
  assert.equal(mediaEndedAction("animated", false), "poster");
});

test("armazenamento em movimento: vídeo/poster ida-e-volta, quebrado saneado", () => {
  const assets = [videoAsset()];
  const restored = normalizeMediaLibrary(
    JSON.parse(serializeMediaLibrary(assets)) as unknown,
  );
  assert.deepEqual(restored, assets);

  const posterQuebrado = normalizeMediaLibrary({
    assets: [
      videoAsset({
        posterDataUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      }),
      videoAsset({ id: "midia-grande-1", size: MAX_VIDEO_MEDIA_BYTES + 1 }),
    ],
  });
  assert.equal(posterQuebrado.length, 1, "acima do teto de vídeo cai");
  assert.equal(posterQuebrado[0].posterDataUrl, undefined, "poster cai, mídia fica");
  assert.equal(isValidMediaDataUrl(videoAsset().dataUrl), true);
  assert.equal(
    isValidMediaDataUrl(dataUrl("video/webm", WEBM_BYTES)),
    true,
  );
  assert.equal(isValidMediaPosterDataUrl(videoAsset().posterDataUrl), true);
  assert.equal(
    isValidMediaPosterDataUrl(dataUrl("video/mp4", MP4_BYTES)),
    false,
  );
});

test("estado v14 em movimento: ida-e-volta, saneado, público sem arquivo, CSP", () => {
  const state: ProjectionState = {
    ...liveStateWithMedia(),
    frozen: true,
    planItem: {
      itemId: "item-1",
      kind: "video",
      title: "Fundo em movimento",
      mediaRef: encodeLocalMediaRef({
        mediaId: "midia-fundo-1",
        fit: "cover",
        background: "#000000",
        loop: false,
        sound: true,
        kind: "video",
        name: "Fundo em movimento",
      }),
      mediaDataUrl: videoAsset().dataUrl,
      mediaName: "Fundo em movimento",
      mediaFit: "cover",
      mediaBackground: "#000000",
      mediaKind: "video",
      mediaLoop: false,
      mediaSound: true,
      mediaPosterDataUrl: videoAsset().posterDataUrl,
      mediaDurationSec: 12,
      mediaWidth: 1920,
      mediaHeight: 1080,
      mediaSize: MP4_BYTES.length,
    },
  };
  const restored = parseProjectionState(
    JSON.parse(JSON.stringify(state)) as unknown,
  );
  assert.ok(restored);
  assert.equal(restored.version, 14);
  assert.equal(restored.frozen, true);
  assert.equal(restored.planItem?.mediaKind, "video");
  assert.equal(restored.planItem?.mediaLoop, false);
  assert.equal(restored.planItem?.mediaSound, true);
  assert.equal(restored.planItem?.mediaDataUrl, videoAsset().dataUrl);
  assert.equal(
    restored.planItem?.mediaPosterDataUrl,
    videoAsset().posterDataUrl,
  );

  const adulterado = parseProjectionState({
    ...state,
    planItem: {
      ...state.planItem,
      mediaKind: "executavel",
      mediaPosterDataUrl: "data:image/svg+xml;base64,PHN2Zz4=",
      mediaDataUrl: "data:video/mp4;base64," + "A".repeat(50_000_000),
    },
  });
  assert.ok(adulterado);
  assert.equal(adulterado.planItem?.mediaKind, undefined);
  assert.equal(adulterado.planItem?.mediaPosterDataUrl, undefined);
  assert.equal(adulterado.planItem?.mediaDataUrl, undefined);

  const publico = publicStateFromProjection(state);
  const texto = JSON.stringify(publico);
  assert.ok(!texto.includes("base64"));
  assert.ok(!texto.includes("louvorpro-media"));
  assert.ok(!texto.includes("data:video"));

  // Única abertura nova de CSP: media-src data: p/ o vídeo local
  // validado; nenhum host novo na projeção.
  const csp = contentSecurityPolicy("projecao");
  assert.match(csp, /media-src 'self' data: blob: https: http:/);
  assert.match(csp, /img-src 'self' data: blob: https: http:/);
  assert.ok(!csp.includes("vagalume"));
});
