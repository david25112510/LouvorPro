import type { MediaFit, ServicePlan } from "./types";

/**
 * Biblioteca de mídia local (decisão D33 + adendo de movimento):
 * mídia do computador do operador guardada só neste navegador
 * (IndexedDB, namespace da conta/igreja — lib/repository.ts) para o
 * item de imagem/vídeo do plano projetar em tela cheia: imagem fixa
 * (PNG/JPG/WebP), imagem em movimento (GIF/WebP animado) e vídeo
 * local (MP4/WebM, formatos que o navegador reproduz sem codec
 * externo), em loop por padrão quando há movimento.
 *
 * O plano guarda só uma referência codificada em `mediaRef`
 * (`louvorpro-media:<id>?fit=…&bg=…&loop=…&sound=…&kind=…&name=…`):
 * ela sincroniza e entra no backup como texto, mas o arquivo NUNCA
 * sobe para nuvem, backup, página pública (/acompanhar), remoto ou
 * transmissão de outro aparelho. Em outro computador, a referência
 * mostra o estado digno "mídia não está neste computador", sem
 * quebrar o culto.
 *
 * SVG é recusado (pode carregar script/referência externa e não há
 * sanitizador sem dependência nova); MOV/MKV/AVI e afins são
 * recusados com orientação de converter para MP4/WebM. Áudio local
 * segue fora (URL, como antes). Nada aqui toca navegador/rede:
 * validação por magic bytes/container, tetos, busca, uso, decisão
 * de reprodução (loop/congelar/pausar/desempenho) e resolução são
 * puros e testados.
 */

export const MEDIA_MIME_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
] as const;
export type MediaMimeType = (typeof MEDIA_MIME_TYPES)[number];

/** Fixa, em movimento (GIF/WebP animado) ou vídeo local. */
export type MediaKind = "still" | "animated" | "video";

export const MEDIA_KIND_LABELS: Record<MediaKind, string> = {
  still: "Imagem fixa",
  animated: "Imagem em movimento",
  video: "Vídeo",
};

/** Teto por imagem fixa: foto de celular/arte de culto cabe com folga. */
export const MAX_MEDIA_FILE_BYTES = 10 * 1024 * 1024;
/** Teto por imagem em movimento (GIF/WebP animado pesa mais). */
export const MAX_ANIMATED_MEDIA_BYTES = 15 * 1024 * 1024;
/**
 * Teto por vídeo local. Maior que imagem de propósito, mas honesto:
 * o arquivo fica no navegador, viaja como data URL entre operador e
 * saídas do mesmo computador e pesa no computador da mesa — fundo em
 * loop curto e comprimido é o uso esperado, não filme inteiro.
 */
export const MAX_VIDEO_MEDIA_BYTES = 30 * 1024 * 1024;
/** Teto da biblioteca inteira neste navegador/conta (medidor na aba). */
export const MAX_MEDIA_LIBRARY_BYTES = 200 * 1024 * 1024;
export const MAX_MEDIA_ASSETS = 200;
/** Anti bomba de descompressão: lado e pixels máximos aceitos. */
export const MAX_MEDIA_DIMENSION = 12000;
export const MAX_MEDIA_PIXELS = 60_000_000;
/** Vídeo: até 4K; acima disso o computador da mesa não acompanha. */
export const MAX_VIDEO_DIMENSION = 3840;
export const MAX_VIDEO_PIXELS = 3840 * 2160;
/** Vídeo local é fundo/trecho do culto, não gravação inteira. */
export const MAX_VIDEO_DURATION_SEC = 600;
/** Miniatura/poster guardado junto (quadro parado p/ pausa/congelar). */
export const MAX_MEDIA_POSTER_BYTES = 512 * 1024;

export function mediaKindOf(mime: MediaMimeType, animated?: boolean): MediaKind {
  if (mime === "video/mp4" || mime === "video/webm") return "video";
  if (mime === "image/gif" || (mime === "image/webp" && animated)) {
    return "animated";
  }
  return "still";
}

export function maxBytesForKind(kind: MediaKind): number {
  return kind === "video"
    ? MAX_VIDEO_MEDIA_BYTES
    : kind === "animated"
      ? MAX_ANIMATED_MEDIA_BYTES
      : MAX_MEDIA_FILE_BYTES;
}

export const MEDIA_FIT_LABELS: Record<MediaFit, string> = {
  cover: "Preencher a tela (corta as bordas)",
  contain: "Caber inteira (sobra borda)",
  fill: "Esticar (distorce)",
};

export interface MediaAsset {
  id: string;
  name: string;
  mime: MediaMimeType;
  /** Tamanho real do arquivo em bytes. */
  size: number;
  width?: number;
  height?: number;
  /** GIF/WebP com mais de um quadro (imagem em movimento). */
  animated?: boolean;
  /** Duração conhecida (vídeo ou animação), em segundos. */
  durationSec?: number;
  /**
   * Quadro parado (miniatura/poster em data URL pequena): é o que o
   * telão mostra pausado/congelado/sem movimento e a miniatura da
   * biblioteca para vídeo. Só neste navegador, como o arquivo.
   */
  posterDataUrl?: string;
  createdAt: string;
  updatedAt: string;
  /** Arquivo embutido (data URL) — só neste navegador, nunca sincroniza. */
  dataUrl: string;
}

export type MediaAssetMeta = Omit<MediaAsset, "dataUrl">;

const MEDIA_ID_PATTERN = /^[a-z0-9][a-z0-9-]{2,79}$/i;

export function isValidMediaId(value: unknown): value is string {
  return typeof value === "string" && MEDIA_ID_PATTERN.test(value);
}

export function formatMediaBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

// ------------------------------------------------------------ magic bytes

/**
 * Tipo real pelos primeiros bytes/container (nunca pela extensão ou
 * MIME declarado): PNG, JPEG, WebP (RIFF….WEBP), GIF, MP4 (caixa
 * ftyp com marca reproduzível no navegador) ou WebM (EBML com
 * DocType webm). Qualquer outra coisa — SVG com script, HTML
 * disfarçado, executável renomeado, MOV/MKV/AVI — devolve null e a
 * mensagem de recusa orienta converter.
 */
export function sniffMediaMime(bytes: Uint8Array): MediaMimeType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
    bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a &&
    bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "image/png";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 12 &&
    ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP"
  ) return "image/webp";
  if (bytes.length >= 6 && /^GIF8[79]a$/.test(ascii(bytes, 0, 6))) {
    return "image/gif";
  }
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    // Marcas que o navegador reproduz como MP4 sem codec externo.
    // "qt  " (QuickTime/MOV) fica fora de propósito: converter.
    const brands = new Set([
      "isom", "iso2", "iso3", "iso4", "iso5", "iso6",
      "avc1", "mp41", "mp42", "mp4v", "M4V ", "dash", "MSNV",
    ]);
    if (brands.has(ascii(bytes, 8, 4))) return "video/mp4";
    // Marca compatível na lista da caixa ftyp também vale.
    const boxSize = readU32(bytes, 0);
    const limit = Math.min(bytes.length, boxSize > 0 ? boxSize : 64, 256);
    for (let offset = 16; offset + 4 <= limit; offset += 4) {
      if (brands.has(ascii(bytes, offset, 4))) return "video/mp4";
    }
    return null;
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
  ) {
    // EBML: WebM e Matroska (MKV) dividem o cabeçalho — quem decide
    // é o DocType. MKV não toca no navegador: recusar p/ converter.
    const head = ascii(bytes, 0, Math.min(bytes.length, 4096));
    if (head.includes("webm")) return "video/webm";
    return null;
  }
  return null;
}

/** Compatibilidade: só imagens (fixas ou animadas). */
export function sniffImageMime(bytes: Uint8Array): MediaMimeType | null {
  const mime = sniffMediaMime(bytes);
  return mime && mime.startsWith("image/") ? mime : null;
}

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  let text = "";
  for (let i = offset; i < Math.min(bytes.length, offset + length); i += 1) {
    text += String.fromCharCode(bytes[i]);
  }
  return text;
}

function readU32(bytes: Uint8Array, offset: number): number {
  if (offset + 4 > bytes.length) return 0;
  return (
    bytes[offset] * 0x1000000 +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

/**
 * GIF animado de verdade (>1 quadro) e duração total pelos atrasos
 * do Graphic Control Extension. Leitura limitada e defensiva:
 * arquivo truncado devolve o que deu para contar, nunca trava.
 */
export function inspectGif(bytes: Uint8Array): {
  frames: number;
  durationSec?: number;
} {
  if (bytes.length < 13 || !/^GIF8[79]a$/.test(ascii(bytes, 0, 6))) {
    return { frames: 0 };
  }
  let offset = 13;
  const packed = bytes[10];
  if (packed & 0x80) offset += 3 * 2 ** ((packed & 0x07) + 1);
  let frames = 0;
  let delayCs = 0;
  let guard = 0;
  const skipSubBlocks = (): boolean => {
    while (offset < bytes.length) {
      const size = bytes[offset];
      offset += 1;
      if (size === 0) return true;
      offset += size;
      if (++guard > 100000) return false;
    }
    return false;
  };
  while (offset < bytes.length && guard <= 100000) {
    guard += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0x3b) break; // fim
    if (marker === 0x21) {
      // Extensão: rótulo + sub-blocos; GCE (0xf9) traz o atraso.
      const label = bytes[offset];
      offset += 1;
      if (label === 0xf9 && offset + 4 <= bytes.length) {
        const blockSize = bytes[offset];
        if (blockSize >= 3) {
          delayCs += bytes[offset + 2] | (bytes[offset + 3] << 8);
        }
      }
      if (!skipSubBlocks()) break;
    } else if (marker === 0x2c) {
      frames += 1;
      if (offset + 9 > bytes.length) break;
      const imagePacked = bytes[offset + 8];
      offset += 9;
      if (imagePacked & 0x80) offset += 3 * 2 ** ((imagePacked & 0x07) + 1);
      offset += 1; // tamanho mínimo do código LZW
      if (!skipSubBlocks()) break;
    } else {
      break; // estrutura estranha: para sem inventar
    }
  }
  return {
    frames,
    durationSec: delayCs > 0 ? delayCs / 100 : undefined,
  };
}

/**
 * WebP animado (VP8X com bit de animação ou pedaço ANIM) e duração
 * somando os ANMF. Varredura de pedaços limitada ao arquivo.
 */
export function inspectWebp(bytes: Uint8Array): {
  animated: boolean;
  durationSec?: number;
} {
  if (bytes.length < 12 || ascii(bytes, 0, 4) !== "RIFF") {
    return { animated: false };
  }
  let animated = false;
  let durationMs = 0;
  let offset = 12;
  let guard = 0;
  while (offset + 8 <= bytes.length && guard <= 10000) {
    guard += 1;
    const fourcc = ascii(bytes, offset, 4);
    const size =
      bytes[offset + 4] |
      (bytes[offset + 5] << 8) |
      (bytes[offset + 6] << 16) |
      (bytes[offset + 7] << 24);
    const dataStart = offset + 8;
    if (fourcc === "VP8X" && dataStart < bytes.length) {
      if (bytes[dataStart] & 0x02) animated = true;
    } else if (fourcc === "ANIM") {
      animated = true;
    } else if (fourcc === "ANMF" && dataStart + 15 <= bytes.length) {
      animated = true;
      durationMs +=
        bytes[dataStart + 12] |
        (bytes[dataStart + 13] << 8) |
        (bytes[dataStart + 14] << 16);
    }
    if (size < 0) break;
    offset = dataStart + size + (size % 2);
  }
  return {
    animated,
    durationSec: durationMs > 0 ? durationMs / 1000 : undefined,
  };
}

export interface MediaInspection {
  mime: MediaMimeType;
  kind: MediaKind;
  animated: boolean;
  durationSec?: number;
}

/** Inspeção completa pelos bytes: tipo, movimento e duração conhecida. */
export function inspectMediaBytes(bytes: Uint8Array): MediaInspection | null {
  const mime = sniffMediaMime(bytes);
  if (!mime) return null;
  if (mime === "image/gif") {
    const gif = inspectGif(bytes);
    const animated = gif.frames > 1;
    return {
      mime,
      kind: animated ? "animated" : "still",
      animated,
      durationSec: animated ? gif.durationSec : undefined,
    };
  }
  if (mime === "image/webp") {
    const webp = inspectWebp(bytes);
    return {
      mime,
      kind: webp.animated ? "animated" : "still",
      animated: webp.animated,
      durationSec: webp.animated ? webp.durationSec : undefined,
    };
  }
  const kind = mediaKindOf(mime);
  return { mime, kind, animated: kind === "video" };
}

/** O conteúdo parece SVG/XML (para a mensagem certa de recusa)? */
export function looksLikeSvg(bytes: Uint8Array): boolean {
  const head = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.slice(0, 512))
    .trimStart()
    .toLowerCase();
  return head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"));
}

/**
 * Formato conhecido mas fora do que o navegador reproduz aqui —
 * para a recusa orientar a conversão certa em vez de só dizer não.
 */
export function unsupportedMediaHint(bytes: Uint8Array): string | null {
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") {
    return "Este arquivo parece MOV/QuickTime (ou outro contêiner MP4 que o navegador não garante reproduzir). Converta para MP4 (H.264) ou WebM e envie de novo.";
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3
  ) {
    return "Este arquivo parece MKV/Matroska, que o navegador não reproduz. Converta para MP4 (H.264) ou WebM e envie de novo.";
  }
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "AVI ") {
    return "AVI não toca no navegador. Converta o vídeo para MP4 (H.264) ou WebM e envie de novo.";
  }
  if (ascii(bytes, 0, 3) === "FLV") {
    return "FLV não toca no navegador. Converta o vídeo para MP4 (H.264) ou WebM e envie de novo.";
  }
  return null;
}

export type MediaUploadCheck =
  | {
      ok: true;
      mime: MediaMimeType;
      kind: MediaKind;
      animated: boolean;
      durationSec?: number;
    }
  | { ok: false; error: string };

/**
 * Valida um envio antes de guardar: tipo real pelos bytes, teto do
 * tipo (imagem fixa / em movimento / vídeo), tetos da biblioteca.
 * O MIME declarado pelo navegador é ignorado de propósito.
 */
export function validateMediaUpload(input: {
  size: number;
  bytes: Uint8Array;
  currentBytes: number;
  currentCount: number;
}): MediaUploadCheck {
  if (!Number.isFinite(input.size) || input.size <= 0 || input.bytes.length === 0) {
    return { ok: false, error: "O arquivo está vazio." };
  }
  const inspection = inspectMediaBytes(input.bytes);
  if (!inspection) {
    if (looksLikeSvg(input.bytes)) {
      return {
        ok: false,
        error:
          "SVG não é aceito na biblioteca (pode carregar script). Exporte a arte como PNG e envie o PNG.",
      };
    }
    const hint = unsupportedMediaHint(input.bytes);
    if (hint) return { ok: false, error: hint };
    return {
      ok: false,
      error:
        "Este arquivo não é mídia aceita de verdade (conferi o conteúdo, não só o nome): imagem PNG/JPG/WebP/GIF ou vídeo MP4/WebM. Se for vídeo em outro formato, converta para MP4 (H.264) ou WebM.",
    };
  }
  const cap = maxBytesForKind(inspection.kind);
  if (input.size > cap) {
    const label =
      inspection.kind === "video"
        ? "por vídeo"
        : inspection.kind === "animated"
          ? "por imagem em movimento"
          : "por imagem";
    return {
      ok: false,
      error: `O arquivo tem ${formatMediaBytes(input.size)} — o limite ${label} é ${formatMediaBytes(cap)}, porque ele fica guardado só neste computador e pesa no computador da mesa. ${inspection.kind === "video" ? "Comprima/encurte o vídeo (fundo em loop curto funciona melhor)" : "Reduza o arquivo"} e tente de novo.`,
    };
  }
  if (input.currentCount >= MAX_MEDIA_ASSETS) {
    return {
      ok: false,
      error: `A biblioteca já tem ${MAX_MEDIA_ASSETS} itens (limite deste computador). Exclua algum para enviar outro.`,
    };
  }
  if (input.currentBytes + input.size > MAX_MEDIA_LIBRARY_BYTES) {
    return {
      ok: false,
      error: `A biblioteca ficaria com ${formatMediaBytes(input.currentBytes + input.size)} — o limite total é ${formatMediaBytes(MAX_MEDIA_LIBRARY_BYTES)} neste computador. Exclua mídia que não usa mais.`,
    };
  }
  return { ok: true, ...inspection };
}

/** Dimensões decodificadas dentro do teto anti-DoS do tipo? */
export function validateMediaDimensions(
  width: number,
  height: number,
  kind: MediaKind = "still",
): { ok: true } | { ok: false; error: string } {
  if (
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      ok: false,
      error:
        kind === "video"
          ? "Não consegui ler este vídeo (arquivo corrompido ou codec que o navegador não reproduz). Converta para MP4 (H.264) ou WebM — nada foi guardado."
          : "Não consegui ler esta imagem (arquivo corrompido ou formato estranho). Nada foi guardado.",
    };
  }
  const maxDimension =
    kind === "video" ? MAX_VIDEO_DIMENSION : MAX_MEDIA_DIMENSION;
  const maxPixels = kind === "video" ? MAX_VIDEO_PIXELS : MAX_MEDIA_PIXELS;
  if (width > maxDimension || height > maxDimension || width * height > maxPixels) {
    return {
      ok: false,
      error:
        kind === "video"
          ? `O vídeo é grande demais (${width}×${height}). Exporte em no máximo 3840×2160 (1920×1080 já enche o telão e pesa bem menos) e tente de novo.`
          : `A imagem é grande demais (${width}×${height}). Reduza para no máximo ${MAX_MEDIA_DIMENSION} px por lado e tente de novo.`,
    };
  }
  return { ok: true };
}

/** Duração do vídeo dentro do teto (fundo/trecho, não filme). */
export function validateVideoDuration(
  durationSec: number,
): { ok: true } | { ok: false; error: string } {
  if (!Number.isFinite(durationSec) || durationSec <= 0) {
    return {
      ok: false,
      error:
        "Não consegui ler a duração deste vídeo (arquivo corrompido ou codec que o navegador não reproduz). Converta para MP4 (H.264) ou WebM — nada foi guardado.",
    };
  }
  if (durationSec > MAX_VIDEO_DURATION_SEC) {
    return {
      ok: false,
      error: `O vídeo tem ${Math.round(durationSec / 60)} min — o limite é ${MAX_VIDEO_DURATION_SEC / 60} min, porque ele fica guardado neste computador. Corte o trecho do culto/fundo em loop e envie o trecho.`,
    };
  }
  return { ok: true };
}

const MEDIA_DATA_URL_PATTERN =
  /^data:(image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm));base64,[A-Za-z0-9+/]+={0,2}$/;

/**
 * Data URL de mídia da biblioteca aceitável (tipo da lista branca +
 * teto de tamanho do tipo). É a barreira do estado ao vivo: data URL
 * de outro tipo ou acima do teto cai na leitura, nunca chega ao
 * telão — por isso a CSP pode liberar `data:` em media-src.
 */
export function isValidMediaDataUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = MEDIA_DATA_URL_PATTERN.exec(value);
  if (!match) return false;
  const mime = match[1] as MediaMimeType;
  // GIF/WebP podem ser animados: teto do tipo em movimento.
  const cap =
    mime === "image/gif" || mime === "image/webp"
      ? MAX_ANIMATED_MEDIA_BYTES
      : maxBytesForKind(mediaKindOf(mime));
  return value.length <= Math.ceil(cap * 1.4) + 64;
}

const POSTER_DATA_URL_PATTERN =
  /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

/** Poster/miniatura aceitável: imagem fixa pequena, nada além. */
export function isValidMediaPosterDataUrl(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length <= Math.ceil(MAX_MEDIA_POSTER_BYTES * 1.4) + 64 &&
    POSTER_DATA_URL_PATTERN.test(value)
  );
}

/** Nome de exibição a partir do nome do arquivo (sem extensão/caminho). */
export function mediaNameFromFileName(fileName: string): string {
  const base = fileName.split(/[\\/]/).pop() ?? "";
  const withoutExt = base.replace(/\.(png|jpe?g|webp|svg|gif|mp4|webm|mov|mkv|avi|m4v)$/i, "").trim();
  const clean = withoutExt.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 120).trim();
  return clean || "Mídia sem nome";
}

export function cleanMediaName(name: string): string {
  return name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 120);
}

// ------------------------------------------------------------- biblioteca

export interface MediaLibraryUsage {
  count: number;
  bytes: number;
  maxBytes: number;
  maxCount: number;
  /** 0–100, para o medidor. */
  percent: number;
}

export function mediaLibraryUsage(
  assets: readonly MediaAssetMeta[],
): MediaLibraryUsage {
  const bytes = assets.reduce((sum, asset) => sum + asset.size, 0);
  return {
    count: assets.length,
    bytes,
    maxBytes: MAX_MEDIA_LIBRARY_BYTES,
    maxCount: MAX_MEDIA_ASSETS,
    percent: Math.min(100, Math.round((bytes / MAX_MEDIA_LIBRARY_BYTES) * 100)),
  };
}

function normalizeSearchText(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function searchMediaAssets<T extends MediaAssetMeta>(
  assets: readonly T[],
  query: string,
): T[] {
  const needle = normalizeSearchText(query);
  const sorted = [...assets].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  if (!needle) return sorted;
  return sorted.filter((asset) =>
    normalizeSearchText(asset.name).includes(needle),
  );
}

export type MediaLibraryChange =
  | { ok: true; assets: MediaAsset[] }
  | { ok: false; error: string };

export function addMediaAsset(
  assets: readonly MediaAsset[],
  asset: MediaAsset,
): MediaLibraryChange {
  const usage = mediaLibraryUsage(assets);
  if (assets.some((candidate) => candidate.id === asset.id)) {
    return { ok: false, error: "Esta mídia já está na biblioteca." };
  }
  if (usage.count >= MAX_MEDIA_ASSETS) {
    return {
      ok: false,
      error: `A biblioteca já tem ${MAX_MEDIA_ASSETS} itens (limite deste computador).`,
    };
  }
  if (asset.size > maxBytesForKind(mediaKindOf(asset.mime, asset.animated))) {
    return {
      ok: false,
      error: `Arquivo acima do limite do tipo (${formatMediaBytes(maxBytesForKind(mediaKindOf(asset.mime, asset.animated)))}). Nada foi guardado.`,
    };
  }
  if (usage.bytes + asset.size > MAX_MEDIA_LIBRARY_BYTES) {
    return {
      ok: false,
      error: `Sem espaço na biblioteca: o limite total é ${formatMediaBytes(MAX_MEDIA_LIBRARY_BYTES)} neste computador. Exclua mídia que não usa mais.`,
    };
  }
  return { ok: true, assets: [asset, ...assets] };
}

export function renameMediaAsset(
  assets: readonly MediaAsset[],
  id: string,
  name: string,
  now: string = new Date().toISOString(),
): MediaLibraryChange {
  const clean = cleanMediaName(name);
  if (!clean) return { ok: false, error: "Dê um nome para a mídia." };
  if (!assets.some((asset) => asset.id === id)) {
    return { ok: false, error: "Mídia não encontrada na biblioteca." };
  }
  return {
    ok: true,
    assets: assets.map((asset) =>
      asset.id === id ? { ...asset, name: clean, updatedAt: now } : asset,
    ),
  };
}

export function removeMediaAsset(
  assets: readonly MediaAsset[],
  id: string,
): MediaAsset[] {
  return assets.filter((asset) => asset.id !== id);
}

/**
 * Saneia a biblioteca lida do armazenamento: registro quebrado,
 * duplicado ou acima dos tetos é descartado sem derrubar o resto.
 */
export function normalizeMediaLibrary(value: unknown): MediaAsset[] {
  const rawList =
    value && typeof value === "object" && Array.isArray((value as { assets?: unknown }).assets)
      ? ((value as { assets: unknown[] }).assets)
      : Array.isArray(value)
        ? value
        : [];
  const assets: MediaAsset[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const raw of rawList) {
    if (assets.length >= MAX_MEDIA_ASSETS) break;
    if (!raw || typeof raw !== "object") continue;
    const candidate = raw as Record<string, unknown>;
    const id = candidate.id;
    const mime = candidate.mime;
    const size = candidate.size;
    const dataUrl = candidate.dataUrl;
    if (!isValidMediaId(id) || seen.has(id)) continue;
    if (!(MEDIA_MIME_TYPES as readonly unknown[]).includes(mime)) continue;
    const animated =
      candidate.animated === true || (mime as string).startsWith("video/");
    const kind = mediaKindOf(mime as MediaMimeType, animated);
    if (
      typeof size !== "number" ||
      !Number.isFinite(size) ||
      size <= 0 ||
      size > maxBytesForKind(kind)
    ) continue;
    if (!isValidMediaDataUrl(dataUrl)) continue;
    if (!dataUrl.startsWith(`data:${mime as string};base64,`)) continue;
    if (total + size > MAX_MEDIA_LIBRARY_BYTES) continue;
    const name =
      typeof candidate.name === "string" && cleanMediaName(candidate.name)
        ? cleanMediaName(candidate.name)
        : "Mídia sem nome";
    const width =
      typeof candidate.width === "number" && candidate.width > 0
        ? Math.round(candidate.width)
        : undefined;
    const height =
      typeof candidate.height === "number" && candidate.height > 0
        ? Math.round(candidate.height)
        : undefined;
    assets.push({
      id,
      name,
      mime: mime as MediaMimeType,
      size: Math.round(size),
      width,
      height,
      ...(kind === "still" ? {} : { animated: true }),
      ...(typeof candidate.durationSec === "number" &&
      Number.isFinite(candidate.durationSec) &&
      candidate.durationSec > 0 &&
      candidate.durationSec <= MAX_VIDEO_DURATION_SEC
        ? { durationSec: candidate.durationSec }
        : {}),
      ...(isValidMediaPosterDataUrl(candidate.posterDataUrl)
        ? { posterDataUrl: candidate.posterDataUrl }
        : {}),
      createdAt:
        typeof candidate.createdAt === "string" ? candidate.createdAt : new Date(0).toISOString(),
      updatedAt:
        typeof candidate.updatedAt === "string" ? candidate.updatedAt : new Date(0).toISOString(),
      dataUrl,
    });
    seen.add(id);
    total += size;
  }
  return assets;
}

export function serializeMediaLibrary(assets: readonly MediaAsset[]): string {
  return JSON.stringify({ version: 1, assets });
}

// ------------------------------------------------- referência no plano

export const LOCAL_MEDIA_SCHEME = "louvorpro-media";

export interface LocalMediaRef {
  mediaId: string;
  fit: MediaFit;
  /** Cor de fundo (#rrggbb) quando sobra borda. */
  background: string;
  /** Repetir em loop (padrão ligado para mídia em movimento). */
  loop: boolean;
  /** Som do vídeo (padrão mudo; só faz sentido em vídeo). */
  sound: boolean;
  /** Tipo guardado no plano, para o estado digno sem o arquivo. */
  kind?: MediaKind;
  /** Nome guardado no plano, para o estado digno sem o arquivo. */
  name?: string;
}

const HEX_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

export function normalizeMediaBackground(value: unknown): string {
  return typeof value === "string" && HEX_COLOR_PATTERN.test(value.trim())
    ? value.trim().toLowerCase()
    : "#000000";
}

export function normalizeMediaFit(value: unknown): MediaFit {
  return value === "cover" || value === "fill" ? value : "contain";
}

/**
 * Referência da biblioteca guardada no item do plano (campo mediaRef,
 * que já sincroniza como texto — sem migration). Só id/enquadramento/
 * fundo/loop/som/tipo/nome: o arquivo em si nunca viaja aqui.
 * Referência antiga (sem loop/som) lê como loop ligado e mudo — o
 * padrão da mídia em movimento.
 */
export function encodeLocalMediaRef(
  ref: Omit<LocalMediaRef, "loop" | "sound"> &
    Partial<Pick<LocalMediaRef, "loop" | "sound">>,
): string {
  const params = new URLSearchParams({
    fit: ref.fit,
    bg: normalizeMediaBackground(ref.background),
    loop: ref.loop === false ? "0" : "1",
    sound: ref.sound === true ? "1" : "0",
  });
  if (ref.kind) params.set("kind", ref.kind);
  const name = ref.name ? cleanMediaName(ref.name) : "";
  if (name) params.set("name", name);
  return `${LOCAL_MEDIA_SCHEME}:${ref.mediaId}?${params.toString()}`;
}

export function normalizeMediaKind(value: unknown): MediaKind | undefined {
  return value === "still" || value === "animated" || value === "video"
    ? value
    : undefined;
}

export function parseLocalMediaRef(
  value: string | undefined | null,
): LocalMediaRef | null {
  if (!value) return null;
  const trimmed = value.trim();
  const prefix = `${LOCAL_MEDIA_SCHEME}:`;
  if (!trimmed.toLowerCase().startsWith(prefix)) return null;
  const rest = trimmed.slice(prefix.length);
  const [mediaId, query] = rest.split("?", 2);
  if (!isValidMediaId(mediaId)) return null;
  const params = new URLSearchParams(query ?? "");
  const name = params.get("name");
  return {
    mediaId,
    fit: normalizeMediaFit(params.get("fit")),
    background: normalizeMediaBackground(params.get("bg")),
    loop: params.get("loop") !== "0",
    sound: params.get("sound") === "1",
    kind: normalizeMediaKind(params.get("kind")),
    name: name ? cleanMediaName(name) || undefined : undefined,
  };
}

export function isLocalMediaRef(value: string | undefined | null): boolean {
  return parseLocalMediaRef(value) !== null;
}

/** Troca enquadramento/fundo/loop/som/nome mantendo a mesma mídia. */
export function withLocalMediaOptions(
  value: string,
  patch: Partial<Omit<LocalMediaRef, "mediaId">>,
): string {
  const current = parseLocalMediaRef(value);
  if (!current) return value;
  return encodeLocalMediaRef({ ...current, ...patch });
}

/** CSS object-fit do enquadramento escolhido. */
export function mediaObjectFit(fit: MediaFit): "cover" | "contain" | "fill" {
  return fit;
}

// ------------------------------------------------------- uso nos planos

export interface MediaPlanUsage {
  serviceName: string;
  itemTitle: string;
}

/** Onde esta mídia está usada nos planos (aviso antes de excluir). */
export function mediaUsageInServices(
  services: readonly ServicePlan[],
  mediaId: string,
): MediaPlanUsage[] {
  const usage: MediaPlanUsage[] = [];
  for (const service of services) {
    for (const item of service.items) {
      if (parseLocalMediaRef(item.mediaRef)?.mediaId === mediaId) {
        usage.push({ serviceName: service.name, itemTitle: item.title });
      }
    }
  }
  return usage;
}

/** Quantos itens dos planos apontam para a biblioteca deste computador. */
export function localMediaRefCount(services: readonly ServicePlan[]): number {
  let count = 0;
  for (const service of services) {
    for (const item of service.items) {
      if (isLocalMediaRef(item.mediaRef)) count += 1;
    }
  }
  return count;
}

/**
 * Aviso honesto de backup/exportação (D33): a referência viaja, o
 * arquivo não. Restaurar neste computador mantém a biblioteca; em
 * outro, a mídia precisa ser enviada de novo.
 */
export function localMediaBackupWarning(
  services: readonly ServicePlan[],
): string | null {
  const count = localMediaRefCount(services);
  if (count === 0) return null;
  return `${count} item(ns) do plano usam mídia da biblioteca deste computador. O arquivo NÃO vai no backup/exportação (só a referência): restaurando aqui, a mídia continua; em outro computador, envie a mídia de novo na aba Mídia e escolha ela no item — até lá, o telão mostra “mídia não está neste computador”, sem quebrar o culto.`;
}

// ------------------------------------------------------------ resolução

export type PlanMediaResolution =
  | {
      status: "url";
      src: string;
      fit: MediaFit;
      background: string;
      loop: boolean;
      sound: boolean;
    }
  | {
      status: "local-ok";
      src: string;
      fit: MediaFit;
      background: string;
      name: string;
      kind: MediaKind;
      loop: boolean;
      sound: boolean;
      posterDataUrl?: string;
      durationSec?: number;
      width?: number;
      height?: number;
      size: number;
    }
  | {
      status: "local-missing";
      fit: MediaFit;
      background: string;
      name?: string;
      kind?: MediaKind;
      loop: boolean;
      sound: boolean;
    }
  | {
      status: "local-loading";
      fit: MediaFit;
      background: string;
      name?: string;
      kind?: MediaKind;
      loop: boolean;
      sound: boolean;
    }
  | { status: "none" };

/**
 * Resolve o que o telão mostra para um item de imagem/vídeo: URL
 * http(s) como antes; referência local só vira mídia se o arquivo
 * estiver NESTE computador (biblioteca carregada); ausente/removida/
 * outro aparelho é estado digno, nunca erro que derruba o culto.
 * Loop ligado e mudo são o padrão da mídia em movimento.
 */
export function resolvePlanMedia(input: {
  mediaRef?: string;
  assets: readonly MediaAsset[];
  /** Biblioteca já lida do armazenamento? (antes disso: carregando) */
  libraryLoaded: boolean;
}): PlanMediaResolution {
  const local = parseLocalMediaRef(input.mediaRef);
  if (local) {
    const asset = input.assets.find((candidate) => candidate.id === local.mediaId);
    if (asset) {
      return {
        status: "local-ok",
        src: asset.dataUrl,
        fit: local.fit,
        background: local.background,
        name: asset.name,
        kind: mediaKindOf(asset.mime, asset.animated),
        loop: local.loop,
        sound: local.sound,
        posterDataUrl: asset.posterDataUrl,
        durationSec: asset.durationSec,
        width: asset.width,
        height: asset.height,
        size: asset.size,
      };
    }
    const base = {
      fit: local.fit,
      background: local.background,
      name: local.name,
      kind: local.kind,
      loop: local.loop,
      sound: local.sound,
    };
    return input.libraryLoaded
      ? { status: "local-missing", ...base }
      : { status: "local-loading", ...base };
  }
  const ref = input.mediaRef?.trim() ?? "";
  if (/^https?:\/\//i.test(ref)) {
    return {
      status: "url",
      src: ref,
      fit: "contain",
      background: "#000000",
      loop: true,
      sound: false,
    };
  }
  return { status: "none" };
}

// ------------------------------------------------- decisão de reprodução

/**
 * Mídia pesada para computador fraco: vídeo acima de 720p ou 10 MB,
 * animação grande. No desempenho leve ela não roda — mostra o
 * poster/quadro parado com estado digno, nunca trava o operador.
 */
export function isHeavyMedia(input: {
  kind: MediaKind;
  width?: number;
  height?: number;
  size?: number;
}): boolean {
  if (input.kind === "still") return false;
  const pixels = (input.width ?? 0) * (input.height ?? 0);
  if (input.kind === "video") {
    return pixels > 1280 * 720 || (input.size ?? 0) > 10 * 1024 * 1024;
  }
  return pixels > 1920 * 1080 || (input.size ?? 0) > 5 * 1024 * 1024;
}

export type MediaPlaybackAction = "play" | "freeze-frame" | "poster" | "still";

/**
 * O que a mídia em movimento faz agora (decisão D33, adendo):
 * - selecionar projeta e roda sozinha (loop conforme o item);
 * - Congelar (F) trava a troca de conteúdo como sempre E pausa a
 *   mídia no quadro atual (vídeo) / poster (animação) — descongelar
 *   retoma de onde parou;
 * - Pausar animações (A) e prefers-reduced-motion mostram o quadro
 *   parado (poster), sem movimento nenhum;
 * - desempenho leve pausa mídia pesada no poster (computador fraco
 *   protegido); mídia leve continua rodando;
 * - emergência/preta/logo/ocultar calam por cima (quem chama passa
 *   `calm`), como todo o resto do telão.
 */
export function mediaPlaybackDecision(input: {
  kind: MediaKind;
  frozen?: boolean;
  animationsPaused?: boolean;
  reducedMotion?: boolean;
  calm?: boolean;
  performance?: "completo" | "equilibrado" | "leve";
  width?: number;
  height?: number;
  size?: number;
}): MediaPlaybackAction {
  if (input.kind === "still") return "still";
  if (input.calm || input.animationsPaused || input.reducedMotion) {
    return "poster";
  }
  if (input.frozen) return "freeze-frame";
  if (
    input.performance === "leve" &&
    isHeavyMedia({
      kind: input.kind,
      width: input.width,
      height: input.height,
      size: input.size,
    })
  ) {
    return "poster";
  }
  return "play";
}

/**
 * Fim da mídia com loop desligado (decisão documentada): vídeo fica
 * no último quadro; imagem animada volta ao quadro parado (poster).
 * Com loop ligado, repete sozinha. Nunca volta sozinha para outra
 * tela — quem avança é o operador.
 */
export function mediaEndedAction(
  kind: MediaKind,
  loop: boolean,
): "restart" | "last-frame" | "poster" {
  if (loop) return "restart";
  return kind === "video" ? "last-frame" : "poster";
}

/** Rótulo curto do tipo para biblioteca/editor (com duração). */
export function mediaAssetSummary(asset: MediaAssetMeta): string {
  const kind = mediaKindOf(asset.mime, asset.animated);
  const parts = [MEDIA_KIND_LABELS[kind], formatMediaBytes(asset.size)];
  if (asset.width && asset.height) parts.push(`${asset.width}×${asset.height}`);
  if (asset.durationSec && kind !== "still") {
    const total = Math.round(asset.durationSec);
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    parts.push(
      minutes > 0
        ? `${minutes}:${String(seconds).padStart(2, "0")}`
        : `${seconds}s`,
    );
  }
  return parts.join(" · ");
}
