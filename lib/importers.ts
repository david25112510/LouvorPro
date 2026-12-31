import { createSong } from "./library";
import { newId, normalizeSectionName, splitLongLine } from "./lyrics";
import type { Phrase, Song } from "./types";

/**
 * Importadores de arquivo externo: OpenLyrics (.xml), PowerPoint
 * (.pptx) e PDF (.pdf) — código próprio, sem dependência nova, sem
 * rede e sem eval. (ChordPro é tratado em outro módulo.)
 *
 * Como na importação de texto/JSON (lib/song-io.ts), nada é salvo
 * aqui: o resultado é uma prévia de Song[] com ids novos, pronta para
 * o fluxo existente mostrar duplicadas e o usuário confirmar.
 * Arquivo inválido ou sem letra volta como erro claro em pt-BR, nunca
 * como música vazia. Todos os formatos têm teto de tamanho e de
 * quantidade de frases — arquivo gigante ou "bomba" de descompressão
 * é recusado antes de virar problema de memória.
 */

export type ExternalImportResult =
  | { ok: true; songs: Song[]; source: "openlyrics" | "pptx" | "pdf" }
  | { ok: false; error: string };

/** Tetos de segurança (arquivo de letra real fica muito abaixo). */
const MAX_XML_CHARS = 2_000_000;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PHRASES = 2_000;
const MAX_TOTAL_CHARS = 500_000;
const MAX_TITLE_CHARS = 500;

function fail(error: string): ExternalImportResult {
  return { ok: false, error };
}

/** Monta a música da prévia com ids novos e histórico de importação. */
function importedSong(
  input: Partial<Song> & Pick<Song, "title" | "phrases">,
  summary: string,
): Song {
  const now = new Date().toISOString();
  return createSong(
    {
      ...input,
      title: input.title.slice(0, MAX_TITLE_CHARS),
      history: [{ at: now, summary }],
    },
    now,
  );
}

function makePhrase(text: string, section?: string): Phrase {
  return { id: newId("frase"), text, section };
}

// ---- Entidades e texto XML (OpenLyrics e slides do PowerPoint) ----

const XML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

/** Decodifica entidades XML nomeadas e numéricas, numa passada só. */
function decodeXmlEntities(text: string): string {
  return text.replace(
    /&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g,
    (whole, body: string) => {
      if (body.startsWith("#")) {
        const code = body[1] === "x"
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10);
        return Number.isFinite(code) && code > 0 && code <= 0x10ffff
          ? String.fromCodePoint(code)
          : whole;
      }
      return XML_ENTITIES[body] ?? whole;
    },
  );
}

/**
 * Texto puro de um trecho XML: <br/> vira quebra de linha, CDATA é
 * preservado como texto e as demais marcas (acordes etc.) somem,
 * mantendo o texto entre elas.
 */
function xmlInnerText(inner: string): string {
  const cdata: string[] = [];
  const withoutCdata = inner.replace(
    /<!\[CDATA\[([\s\S]*?)\]\]>/g,
    (_whole, content: string) => {
      cdata.push(content);
      return `\u0000${cdata.length - 1}\u0000`;
    },
  );
  const text = withoutCdata
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return decodeXmlEntities(text).replace(
    /\u0000(\d+)\u0000/g,
    (_whole, index: string) => cdata[Number(index)] ?? "",
  );
}

/** Linhas limpas de um trecho XML (sem vazias, espaços colapsados). */
function xmlInnerLines(inner: string): string[] {
  return xmlInnerText(inner)
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** Conteúdos de todas as ocorrências de uma marca (com prefixo ou não). */
function tagContents(xml: string, tag: string): string[] {
  const pattern = new RegExp(
    `<(?:[A-Za-z_][\\w.-]*:)?${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[A-Za-z_][\\w.-]*:)?${tag}\\s*>`,
    "g",
  );
  return [...xml.matchAll(pattern)].map((match) => match[1]);
}

function firstTagText(xml: string, tag: string): string | undefined {
  const [first] = tagContents(xml, tag);
  if (first === undefined) return undefined;
  const text = xmlInnerLines(first).join(" ").trim();
  return text || undefined;
}

function attributeValue(attrs: string, name: string): string | undefined {
  const match = attrs.match(
    new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`),
  );
  const value = match?.[1] ?? match?.[2];
  return value === undefined ? undefined : decodeXmlEntities(value).trim();
}

// ---- OpenLyrics (.xml) ----

/**
 * Nome de verso do OpenLyrics → seção do LouvorPro:
 * v=Verso, c=Refrão, b=Ponte, p=Pré-refrão, i=Introdução,
 * e/o=Coro final, com o número quando houver ("v1" → "Verso 1").
 * Nome fora do padrão passa por normalizeSectionName.
 */
function openlyricsSection(name: string | undefined): string | undefined {
  if (!name) return undefined;
  const match = name.trim().toLowerCase().match(/^([a-z])(\d+)?[a-z]?$/);
  if (!match) return normalizeSectionName(name) || undefined;
  const bases: Record<string, string> = {
    v: "Verso",
    c: "Refrão",
    b: "Ponte",
    p: "Pré-refrão",
    i: "Introdução",
    e: "Coro final",
    o: "Coro final",
  };
  const base = bases[match[1]];
  if (!base) return normalizeSectionName(name) || undefined;
  return match[2] ? `${base} ${match[2]}` : base;
}

/**
 * Lê um arquivo OpenLyrics (formato do OpenLP e afins) com um parser
 * tolerante próprio: título(s), autores, tom, CCLI, direitos, ordem
 * dos versos e a letra por verso. Cada verso vira frases de até 2
 * linhas (o slide do telão), rotuladas com a seção do verso.
 */
export function parseOpenLyrics(xml: string): ExternalImportResult {
  if (xml.length > MAX_XML_CHARS) {
    return fail(
      "Este arquivo OpenLyrics é grande demais para importar " +
        `(limite de ${Math.floor(MAX_XML_CHARS / 1_000_000)} MB de texto). Nada foi importado.`,
    );
  }
  // Entidade declarada em DOCTYPE é o vetor clássico de expansão
  // (billion laughs/XXE): recusar é mais honesto que tentar resolver.
  if (/<!ENTITY/i.test(xml)) {
    return fail(
      "Este XML declara entidades próprias (DOCTYPE/ENTITY) e foi recusado por segurança. " +
        "Exporte a música de novo no programa de origem e tente outra vez.",
    );
  }
  const text = xml.replace(/^\uFEFF/, "").replace(/<!--[\s\S]*?-->/g, "");
  if (!/<(?:[A-Za-z_][\w.-]*:)?song[\s>]/.test(text)) {
    return fail(
      "Este arquivo não parece ser OpenLyrics: não encontrei a marca <song> nele. Nada foi importado.",
    );
  }
  const [lyricsXml] = tagContents(text, "lyrics");
  if (lyricsXml === undefined) {
    return fail(
      "Este arquivo OpenLyrics não traz a letra (<lyrics>). Nada foi importado.",
    );
  }

  const versePattern =
    /<(?:[A-Za-z_][\w.-]*:)?verse\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?verse\s*>/g;
  const phrases: Phrase[] = [];
  let totalChars = 0;

  for (const verse of lyricsXml.matchAll(versePattern)) {
    const section = openlyricsSection(attributeValue(verse[1], "name"));
    const inner = verse[2];

    // Um verso pode ter vários <lines> (partes ou idiomas). Com mais
    // de um idioma, fica o português (ou o primeiro); partes do mesmo
    // idioma entram em sequência. Sem <lines>, usa o texto do verso.
    const linesPattern =
      /<(?:[A-Za-z_][\w.-]*:)?lines\b([^>]*)>([\s\S]*?)<\/(?:[A-Za-z_][\w.-]*:)?lines\s*>/g;
    const parts = [...inner.matchAll(linesPattern)].map((part) => ({
      lang: attributeValue(part[1], "lang")?.toLowerCase(),
      lines: xmlInnerLines(part[2]),
    }));
    let lines: string[];
    if (parts.length === 0) {
      lines = xmlInnerLines(inner);
    } else {
      const langs = [...new Set(parts.map((part) => part.lang).filter(Boolean))];
      const chosen =
        langs.length > 1
          ? (langs.find((lang) => lang?.startsWith("pt")) ?? langs[0])
          : undefined;
      lines = parts
        .filter((part) => !chosen || !part.lang || part.lang === chosen)
        .flatMap((part) => part.lines);
    }

    totalChars += lines.join("\n").length;
    if (totalChars > MAX_TOTAL_CHARS) {
      return fail(
        "A letra deste arquivo é longa demais para importar de uma vez. Nada foi importado.",
      );
    }
    for (let index = 0; index < lines.length; index += 2) {
      phrases.push(makePhrase(lines.slice(index, index + 2).join("\n"), section));
      if (phrases.length > MAX_PHRASES) {
        return fail(
          `Este arquivo passa de ${MAX_PHRASES} frases e foi recusado. Nada foi importado.`,
        );
      }
    }
  }

  if (phrases.length === 0) {
    return fail(
      "Não encontrei letra nos versos deste arquivo OpenLyrics. Nada foi importado.",
    );
  }

  const titles = tagContents(text, "title")
    .map((title) => xmlInnerLines(title).join(" ").trim())
    .filter(Boolean);
  const authors = [
    ...new Set(
      tagContents(text, "author")
        .map((author) => xmlInnerLines(author).join(" ").trim())
        .filter(Boolean),
    ),
  ].slice(0, 20);
  const verseOrder = firstTagText(text, "verseOrder");
  const arrangement = verseOrder
    ? verseOrder
        .split(/\s+/)
        .map((name) => openlyricsSection(name))
        .filter((section): section is string => Boolean(section))
        .slice(0, 100)
    : [];

  const song = importedSong(
    {
      title: titles[0] ?? "Música importada (OpenLyrics)",
      alternateTitle: titles[1] && titles[1] !== titles[0] ? titles[1] : undefined,
      composers: authors.map((author) => author.slice(0, 200)),
      musicalKey: firstTagText(text, "key")?.slice(0, 20),
      ccli: (firstTagText(text, "ccliNo") ?? firstTagText(text, "ccli"))?.slice(0, 50),
      copyright: firstTagText(text, "copyright")?.slice(0, 500),
      arrangement,
      phrases,
    },
    "Importada de arquivo OpenLyrics",
  );
  return { ok: true, songs: [song], source: "openlyrics" };
}

// ---- ZIP mínimo (para o .pptx) ----

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  uncompressedSize: number;
  localOffset: number;
}

const MAX_ZIP_ENTRIES = 5_000;
const MAX_ENTRY_BYTES = 10 * 1024 * 1024;
export const MAX_DECOMPRESSED_BYTES = 32 * 1024 * 1024;
class ImportBudgetError extends Error {}
class ImportBudget {
  remaining = MAX_DECOMPRESSED_BYTES;
  consume(bytes: number) {
    if (bytes > this.remaining) throw new ImportBudgetError("conteúdo descompactado acima do limite total");
    this.remaining -= bytes;
  }
}

/**
 * Infla bytes com teto de saída: lê em pedaços e aborta ao passar do
 * limite, para um arquivo adulterado não estourar a memória mesmo que
 * o tamanho declarado no cabeçalho minta.
 */
async function inflateLimited(
  data: Uint8Array,
  format: "deflate" | "deflate-raw",
  maxOutput: number,
  budget: ImportBudget,
): Promise<Uint8Array> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error(
      "Este navegador/ambiente não sabe descompactar o arquivo (sem DecompressionStream). " +
        "Tente num navegador atual.",
    );
  }
  const stream = new Blob([data as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream(format));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    // Conta a saída de TODAS as tentativas, inclusive fluxos inválidos.
    try {
      budget.consume(value.length);
      if (total > maxOutput) throw new ImportBudgetError("conteúdo descompactado acima do limite");
    } catch (error) {
      await reader.cancel().catch(() => undefined);
      throw error;
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

/**
 * Lista as entradas do ZIP pelo diretório central (fim do arquivo).
 * Suporta os métodos stored (0) e deflate (8) e os tamanhos ZIP64 do
 * campo extra; arquivo multi-disco é recusado. A soma de verificação
 * (CRC) não é conferida — quem valida o conteúdo é o parser do slide.
 */
function readZipEntries(bytes: Uint8Array): ZipEntry[] | { error: string } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const notZip =
    "não encontrei a estrutura ZIP dele (diretório central ausente ou corrompido)";

  // Registro de fim do diretório central: assinatura PK\x05\x06,
  // procurada de trás para frente (pode haver comentário depois).
  let eocd = -1;
  const scanFloor = Math.max(0, bytes.length - 22 - 65_535);
  for (let index = bytes.length - 22; index >= scanFloor; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) return { error: notZip };

  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || centralDisk !== 0) {
    return { error: "arquivo ZIP dividido em vários discos não é suportado" };
  }
  if (entryCount > MAX_ZIP_ENTRIES) {
    return { error: `arquivo com entradas demais (limite de ${MAX_ZIP_ENTRIES})` };
  }
  if (centralOffset + centralSize > bytes.length) return { error: notZip };

  const entries: ZipEntry[] = [];
  let offset = centralOffset;
  for (let count = 0; count < entryCount; count += 1) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) {
      return { error: notZip };
    }
    const method = view.getUint16(offset + 10, true);
    let compressedSize = view.getUint32(offset + 20, true);
    let uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    let localOffset = view.getUint32(offset + 42, true);
    const nameStart = offset + 46;
    const extraStart = nameStart + nameLength;
    const next = extraStart + extraLength + commentLength;
    if (next > bytes.length) return { error: notZip };

    // ZIP64: tamanhos que estouraram 32 bits moram no campo extra
    // 0x0001, na ordem tamanho real, comprimido, deslocamento local.
    if (
      compressedSize === 0xffffffff ||
      uncompressedSize === 0xffffffff ||
      localOffset === 0xffffffff
    ) {
      let extra = extraStart;
      const extraEnd = extraStart + extraLength;
      while (extra + 4 <= extraEnd) {
        const kind = view.getUint16(extra, true);
        const size = view.getUint16(extra + 2, true);
        if (kind === 0x0001) {
          let cursor = extra + 4;
          const read64 = () => {
            const value = Number(view.getBigUint64(cursor, true));
            cursor += 8;
            return value;
          };
          if (uncompressedSize === 0xffffffff) uncompressedSize = read64();
          if (compressedSize === 0xffffffff) compressedSize = read64();
          if (localOffset === 0xffffffff) localOffset = read64();
          break;
        }
        extra += 4 + size;
      }
    }

    const name = new TextDecoder("utf-8").decode(
      bytes.subarray(nameStart, nameStart + nameLength),
    );
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset });
    offset = next;
  }
  return entries;
}

/** Extrai uma entrada do ZIP (stored ou deflate), com teto de saída. */
async function readZipEntry(
  bytes: Uint8Array,
  entry: ZipEntry,
  budget: ImportBudget,
): Promise<Uint8Array> {
  if (entry.uncompressedSize > budget.remaining) throw new ImportBudgetError("conteúdo descompactado acima do limite total");
  if (entry.uncompressedSize > MAX_ENTRY_BYTES) {
    throw new Error(`"${entry.name}" é grande demais descompactado`);
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localOffset;
  if (
    offset + 30 > bytes.length ||
    view.getUint32(offset, true) !== 0x04034b50
  ) {
    throw new Error(`cabeçalho local de "${entry.name}" corrompido`);
  }
  // Nome e campo extra do cabeçalho local podem diferir do central:
  // os dados começam depois deles, não num deslocamento presumido.
  const nameLength = view.getUint16(offset + 26, true);
  const extraLength = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLength + extraLength;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) {
    throw new Error(`dados de "${entry.name}" cortados no fim do arquivo`);
  }
  const data = bytes.subarray(dataStart, dataEnd);
  if (entry.method === 0) {
    if (data.length > MAX_ENTRY_BYTES) throw new ImportBudgetError("conteúdo acima do limite");
    budget.consume(data.length);
    return data.slice();
  }
  if (entry.method === 8) {
    return inflateLimited(data, "deflate-raw", MAX_ENTRY_BYTES, budget);
  }
  throw new Error(
    `método de compressão ${entry.method} de "${entry.name}" não é suportado`,
  );
}

// ---- PowerPoint (.pptx) ----

/**
 * Linhas de texto de um slide: cada parágrafo (<a:p>) é uma linha,
 * formada pelos trechos <a:t> dele; <a:br/> quebra a linha no meio
 * do parágrafo. Sem parágrafos, cada <a:t> vira uma linha.
 */
function pptxSlideLines(xml: string): string[] {
  const paragraphPattern = /<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g;
  const lines: string[] = [];
  for (const paragraph of xml.matchAll(paragraphPattern)) {
    const tokenPattern = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\s*\/?>/g;
    let line = "";
    for (const token of paragraph[1].matchAll(tokenPattern)) {
      if (token[1] === undefined) {
        lines.push(line);
        line = "";
      } else {
        line += decodeXmlEntities(token[1]);
      }
    }
    lines.push(line);
  }
  if (lines.length === 0) {
    for (const text of tagContents(xml, "a:t")) {
      lines.push(decodeXmlEntities(text));
    }
  }
  return lines
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * Lê um .pptx: slides em ordem numérica (ppt/slides/slideN.xml), um
 * slide por frase com as linhas unidas por quebra de linha. Se o
 * primeiro slide for uma linha curta só (a capa) e houver mais
 * slides com texto, essa linha vira o título; senão o título é
 * genérico e todos os slides viram frases. A ordem de exibição que
 * o PowerPoint guarda à parte (presentation.xml) não é consultada —
 * na prática slideN segue a ordem da apresentação.
 */
export async function parsePptx(
  bytes: Uint8Array,
): Promise<ExternalImportResult> {
  if (bytes.length === 0) {
    return fail("Este arquivo está vazio. Nada foi importado.");
  }
  if (bytes.length > MAX_FILE_BYTES) {
    return fail(
      `Este PowerPoint é grande demais para importar (limite de ${MAX_FILE_BYTES / (1024 * 1024)} MB). Nada foi importado.`,
    );
  }
  const entries = readZipEntries(bytes);
  if (!Array.isArray(entries)) {
    return fail(
      `Este arquivo não é um PowerPoint (.pptx) válido: ${entries.error}. Nada foi importado.`,
    );
  }

  const slideEntries = entries
    .map((entry) => {
      const match = entry.name.match(/^ppt\/slides\/slide(\d+)\.xml$/);
      return match ? { entry, number: Number(match[1]) } : null;
    })
    .filter((item): item is { entry: ZipEntry; number: number } => Boolean(item))
    .sort((a, b) => a.number - b.number);

  if (slideEntries.length === 0) {
    return fail(
      "Não encontrei slides (ppt/slides/slideN.xml) neste arquivo — " +
        "ele pode ser outro formato do Office renomeado para .pptx. Nada foi importado.",
    );
  }
  if (slideEntries.length > MAX_PHRASES) {
    return fail(
      `Esta apresentação passa de ${MAX_PHRASES} slides e foi recusada. Nada foi importado.`,
    );
  }

  const slides: string[][] = [];
  const budget = new ImportBudget();
  let totalChars = 0;
  try {
    for (const { entry } of slideEntries) {
      const xml = new TextDecoder("utf-8").decode(
        await readZipEntry(bytes, entry, budget),
      );
      const lines = pptxSlideLines(xml);
      if (lines.length === 0) continue;
      totalChars += lines.join("\n").length;
      if (totalChars > MAX_TOTAL_CHARS) {
        return fail(
          "O texto desta apresentação é longo demais para importar de uma vez. Nada foi importado.",
        );
      }
      slides.push(lines);
    }
  } catch (error) {
    return fail(
      `Não consegui ler este PowerPoint: ${error instanceof Error ? error.message : "arquivo corrompido"}. Nada foi importado.`,
    );
  }

  if (slides.length === 0) {
    return fail(
      "Não encontrei texto nos slides desta apresentação (só imagens?). Nada foi importado.",
    );
  }

  let title = "Música importada do PowerPoint";
  let phraseSlides = slides;
  const [first, ...rest] = slides;
  if (first.length === 1 && first[0].length <= 80 && rest.length > 0) {
    title = first[0];
    phraseSlides = rest;
  }

  const song = importedSong(
    {
      title,
      phrases: phraseSlides.map((lines) => makePhrase(lines.join("\n"))),
    },
    "Importada de PowerPoint (.pptx)",
  );
  return { ok: true, songs: [song], source: "pptx" };
}

// ---- PDF (.pdf): extrator de texto mínimo e honesto ----

/** Bytes → string com um caractere por byte (para varrer o PDF). */
function bytesToLatin1(bytes: Uint8Array): string {
  let text = "";
  const chunkSize = 32_768;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    text += String.fromCharCode(
      ...bytes.subarray(index, index + chunkSize),
    );
  }
  return text;
}

function latin1ToBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  return bytes;
}

/**
 * Bytes de texto do PDF → string: tenta UTF-8 e cai para
 * windows-1252 (a codificação usual dos PDFs gerados no Windows,
 * com os acentos do português). Caracteres de controle viram espaço.
 */
function decodePdfBytes(bytes: Uint8Array): string {
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    text = new TextDecoder("windows-1252").decode(bytes);
  }
  return text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ");
}

/**
 * String hexadecimal do PDF: pode ser texto comum, UTF-16BE com
 * marca de ordem, ou códigos de 2 bytes com o byte alto zerado
 * (fonte simples gravada como <00410042>). Fonte com codificação
 * própria (códigos de glifo sem tabela ToUnicode) sai ilegível —
 * limitação assumida deste extrator mínimo.
 */
function decodePdfHex(bytes: Uint8Array): string {
  if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) {
    let text = "";
    for (let index = 2; index + 1 < bytes.length; index += 2) {
      text += String.fromCharCode((bytes[index] << 8) | bytes[index + 1]);
    }
    return text.replace(/[\u0000-\u001f\u007f]/g, " ");
  }
  if (bytes.length >= 2 && bytes.length % 2 === 0) {
    let zeroHigh = 0;
    for (let index = 0; index < bytes.length; index += 2) {
      if (bytes[index] === 0) zeroHigh += 1;
    }
    if (zeroHigh >= bytes.length / 4) {
      const low = new Uint8Array(bytes.length / 2);
      for (let index = 0; index < low.length; index += 1) {
        low[index] = bytes[index * 2 + 1];
      }
      return decodePdfBytes(low);
    }
  }
  return decodePdfBytes(bytes);
}

type PdfOperand =
  | { kind: "string"; text: string }
  | { kind: "array"; items: (string | number)[] }
  | { kind: "number"; value: number }
  | { kind: "other" };

/** Lê uma string literal "(...)" do PDF a partir de `start`. */
function readPdfLiteral(
  content: string,
  start: number,
): { text: string; next: number } {
  let depth = 1;
  let raw = "";
  let index = start + 1;
  while (index < content.length && depth > 0) {
    const char = content[index];
    if (char === "\\") {
      const escaped = content[index + 1] ?? "";
      const escapes: Record<string, string> = {
        n: "\n",
        r: "\r",
        t: "\t",
        b: "\b",
        f: "\f",
        "(": "(",
        ")": ")",
        "\\": "\\",
      };
      if (escaped in escapes) {
        raw += escapes[escaped];
        index += 2;
      } else if (/[0-7]/.test(escaped)) {
        const octal = content.slice(index + 1, index + 4).match(/^[0-7]{1,3}/);
        raw += String.fromCharCode(
          Number.parseInt(octal?.[0] ?? "0", 8) & 0xff,
        );
        index += 1 + (octal?.[0].length ?? 1);
      } else if (escaped === "\n" || escaped === "\r") {
        // Barra no fim da linha: continuação, não entra no texto.
        index += escaped === "\r" && content[index + 2] === "\n" ? 3 : 2;
      } else {
        raw += escaped;
        index += 2;
      }
    } else if (char === "(") {
      depth += 1;
      raw += char;
      index += 1;
    } else if (char === ")") {
      depth -= 1;
      if (depth > 0) raw += char;
      index += 1;
    } else {
      raw += char;
      index += 1;
    }
  }
  return { text: decodePdfBytes(latin1ToBytes(raw)), next: index };
}

/** Lê uma string hexadecimal "<...>" do PDF a partir de `start`. */
function readPdfHex(
  content: string,
  start: number,
): { text: string; next: number } {
  const end = content.indexOf(">", start + 1);
  const hex = content
    .slice(start + 1, end < 0 ? content.length : end)
    .replace(/[^0-9a-fA-F]/g, "");
  const padded = hex.length % 2 === 1 ? `${hex}0` : hex;
  const bytes = new Uint8Array(padded.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(padded.slice(index * 2, index * 2 + 2), 16);
  }
  return {
    text: decodePdfHex(bytes),
    next: end < 0 ? content.length : end + 1,
  };
}

/**
 * Texto de um fluxo de conteúdo do PDF: interpreta só os operadores
 * de mostrar texto (Tj, TJ, ' e ") e os de quebra de linha
 * (T*, Td/TD com deslocamento vertical, Tm, ET). Posição fina,
 * colunas e ordem de leitura complexa ficam fora — é um extrator
 * mínimo para PDF de letra gerado por editor de texto, não um
 * leitor de PDF completo.
 */
function pdfContentText(content: string): string {
  let out = "";
  const stack: PdfOperand[] = [];
  const newline = () => {
    if (out && !out.endsWith("\n")) out += "\n";
  };
  const lastString = () => {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const operand = stack[index];
      if (operand.kind === "string") return operand.text;
    }
    return "";
  };

  let index = 0;
  while (index < content.length) {
    const char = content[index];
    if (/\s/.test(char)) {
      index += 1;
    } else if (char === "%") {
      const end = content.indexOf("\n", index);
      index = end < 0 ? content.length : end + 1;
    } else if (char === "(") {
      const literal = readPdfLiteral(content, index);
      stack.push({ kind: "string", text: literal.text });
      index = literal.next;
    } else if (char === "<" && content[index + 1] === "<") {
      const end = content.indexOf(">>", index + 2);
      stack.push({ kind: "other" });
      index = end < 0 ? content.length : end + 2;
    } else if (char === "<") {
      const hex = readPdfHex(content, index);
      stack.push({ kind: "string", text: hex.text });
      index = hex.next;
    } else if (char === "[") {
      // Matriz do TJ: strings e ajustes numéricos entre colchetes.
      const items: (string | number)[] = [];
      index += 1;
      while (index < content.length && content[index] !== "]") {
        const inner = content[index];
        if (inner === "(") {
          const literal = readPdfLiteral(content, index);
          items.push(literal.text);
          index = literal.next;
        } else if (inner === "<" && content[index + 1] !== "<") {
          const hex = readPdfHex(content, index);
          items.push(hex.text);
          index = hex.next;
        } else {
          const number = content
            .slice(index)
            .match(/^[+-]?(?:\d+\.?\d*|\.\d+)/);
          if (number) {
            items.push(Number(number[0]));
            index += number[0].length;
          } else {
            index += 1;
          }
        }
      }
      index += 1; // fecha o "]" (ou passa do fim, e o laço encerra)
      stack.push({ kind: "array", items });
    } else if (char === "/") {
      const name = content.slice(index).match(/^\/[^\s[\]<>()/%]+/);
      stack.push({ kind: "other" });
      index += name?.[0].length ?? 1;
    } else {
      const rest = content.slice(index);
      const number = rest.match(/^[+-]?(?:\d+\.?\d*|\.\d+)(?=[\s[\]<>()/%]|$)/);
      if (number) {
        stack.push({ kind: "number", value: Number(number[0]) });
        index += number[0].length;
        continue;
      }
      const word = rest.match(/^[^\s[\]<>()/%]+/);
      if (!word) {
        index += 1;
        continue;
      }
      const operator = word[0];
      index += operator.length;

      if (operator === "Tj") {
        out += lastString();
      } else if (operator === "TJ") {
        const array = [...stack]
          .reverse()
          .find((operand) => operand.kind === "array");
        if (array?.kind === "array") {
          for (const item of array.items) {
            if (typeof item === "string") {
              out += item;
            } else if (item < -120 && out && !/[\s\n]$/.test(out)) {
              // Ajuste negativo grande = espaço entre palavras.
              out += " ";
            }
          }
        }
      } else if (operator === "'" || operator === '"') {
        newline();
        out += lastString();
      } else if (operator === "T*" || operator === "ET") {
        newline();
      } else if (operator === "Td" || operator === "TD") {
        const numbers = stack.filter(
          (operand): operand is Extract<PdfOperand, { kind: "number" }> =>
            operand.kind === "number",
        );
        if (numbers.length >= 2 && numbers[numbers.length - 1].value !== 0) {
          newline();
        }
      } else if (operator === "Tm") {
        newline();
      }
      stack.length = 0;
    }
  }
  return out;
}

const MAX_PDF_STREAMS = 1_000;

/**
 * Extrai o texto de um PDF simples: localiza os fluxos (stream),
 * infla os FlateDecode e lê os operadores de texto. PDF escaneado
 * (só imagem), protegido ou com fonte de codificação complexa não
 * rende texto — o erro diz isso, em vez de importar lixo.
 * Título: primeira linha curta, quando sobra letra depois dela.
 * Frases: uma por linha não vazia (linha longa é quebrada).
 */
export async function parsePdfText(
  bytes: Uint8Array,
): Promise<ExternalImportResult> {
  if (bytes.length === 0) {
    return fail("Este arquivo está vazio. Nada foi importado.");
  }
  if (bytes.length > MAX_FILE_BYTES) {
    return fail(
      `Este PDF é grande demais para importar (limite de ${MAX_FILE_BYTES / (1024 * 1024)} MB). Nada foi importado.`,
    );
  }
  const head = bytesToLatin1(bytes.subarray(0, 1024));
  if (!head.includes("%PDF-")) {
    return fail(
      "Este arquivo não é um PDF válido: não encontrei a assinatura %PDF- dele. Nada foi importado.",
    );
  }

  const raw = bytesToLatin1(bytes);
  const streamPattern = /(?<![A-Za-z])stream(\r\n|\n|\r)/g;
  const lines: string[] = [];
  let streamsSeen = 0;
  const budget = new ImportBudget();
  let totalChars = 0;

  for (const match of raw.matchAll(streamPattern)) {
    streamsSeen += 1;
    if (streamsSeen > MAX_PDF_STREAMS) break;
    const dataStart = match.index + match[0].length;
    // Dicionário do objeto fica logo antes do "stream".
    const dictionary = raw.slice(Math.max(0, match.index - 2048), match.index);
    // Fluxo de objetos/xref/imagem/fonte não é conteúdo de página.
    if (/\/(ObjStm|XRef|Image|FontFile)/.test(dictionary)) continue;

    let dataEnd = raw.indexOf("endstream", dataStart);
    if (dataEnd < 0) continue;
    // /Length declarado é mais confiável que procurar "endstream"
    // dentro de dados binários — usa quando fecha com o marcador.
    const lengthMatch = [...dictionary.matchAll(/\/Length\s+(\d+)/g)].pop();
    if (lengthMatch) {
      const declaredEnd = dataStart + Number(lengthMatch[1]);
      if (
        declaredEnd <= bytes.length &&
        raw.slice(declaredEnd, declaredEnd + 16).includes("endstream")
      ) {
        dataEnd = declaredEnd;
      }
    }
    // O fim de linha antes de "endstream" não faz parte dos dados.
    let end = dataEnd;
    if (raw[end - 1] === "\n") end -= 1;
    if (raw[end - 1] === "\r") end -= 1;
    const data = bytes.subarray(dataStart, Math.max(dataStart, end));

    let contentBytes: Uint8Array;
    if (/\/FlateDecode\b/.test(dictionary)) {
      try {
        contentBytes = await inflateLimited(data, "deflate", MAX_ENTRY_BYTES, budget);
      } catch (error) {
        if (error instanceof ImportBudgetError) return fail(error.message + ". Nada foi importado.");
        try {
          contentBytes = await inflateLimited(
            data,
            "deflate-raw",
            MAX_ENTRY_BYTES,
            budget,
          );
        } catch (fallbackError) {
          if (fallbackError instanceof ImportBudgetError) return fail(fallbackError.message + ". Nada foi importado.");
          continue; // fluxo ilegível: tenta o próximo
        }
      }
    } else if (/\/Filter\b/.test(dictionary)) {
      continue; // outro filtro (imagem etc.): fora do extrator mínimo
    } else {
      try { budget.consume(data.length); }
      catch (error) { return fail(String(error) + ". Nada foi importado."); }
      contentBytes = data;
    }

    const content = bytesToLatin1(contentBytes);
    if (!/(?:Tj|TJ|'|")/.test(content)) continue;
    for (const line of pdfContentText(content).split("\n")) {
      const clean = line.replace(/\s+/g, " ").trim();
      if (!clean || !/[\p{L}\p{N}]/u.test(clean)) continue;
      totalChars += clean.length;
      if (totalChars > MAX_TOTAL_CHARS) {
        return fail(
          "O texto deste PDF é longo demais para importar de uma vez. Nada foi importado.",
        );
      }
      lines.push(clean);
    }
  }

  // Texto majoritariamente ilegível (código de glifo sem tabela)
  // não vira música: melhor o erro honesto.
  const joined = lines.join("\n");
  const readable = (joined.match(/[\p{L}\p{N}\s.,;:!?'"()\-–—]/gu) ?? []).length;
  if (lines.length === 0 || (joined.length > 0 && readable / joined.length < 0.7)) {
    return fail(
      "Não consegui extrair texto deste PDF. Ele pode ser escaneado (só imagem), " +
        "protegido, ou usar uma fonte com codificação complexa. " +
        "Copie a letra do PDF e cole no cadastro da música, ou exporte a letra em .txt/.xml. Nada foi importado.",
    );
  }

  let title = "Música importada do PDF";
  let lyricLines = lines;
  if (lines.length > 1 && lines[0].length <= 80) {
    title = lines[0];
    lyricLines = lines.slice(1);
  }

  const phrases = lyricLines.flatMap((line) =>
    splitLongLine(line).map((chunk) => makePhrase(chunk)),
  );
  if (phrases.length > MAX_PHRASES) {
    return fail(
      `Este PDF passa de ${MAX_PHRASES} frases e foi recusado. Nada foi importado.`,
    );
  }

  const song = importedSong(
    { title, phrases },
    "Importada de PDF",
  );
  return { ok: true, songs: [song], source: "pdf" };
}

// ---- Despacho por extensão ----

/**
 * Ponto de entrada da importação externa: despacha pela extensão do
 * arquivo (.xml → OpenLyrics, .pptx, .pdf). Extensão desconhecida é
 * erro claro — ChordPro (.cho/.chordpro) é tratado em outro módulo.
 */
export async function parseExternalSongFile(
  fileName: string,
  bytes: Uint8Array,
): Promise<ExternalImportResult> {
  if (bytes.length === 0) {
    return fail("Este arquivo está vazio. Nada foi importado.");
  }
  if (bytes.length > MAX_FILE_BYTES) {
    return fail(
      `Este arquivo é grande demais para importar (limite de ${MAX_FILE_BYTES / (1024 * 1024)} MB). Nada foi importado.`,
    );
  }
  const extension = fileName.trim().toLowerCase().match(/\.([a-z0-9]+)$/)?.[1];
  if (extension === "xml") {
    return parseOpenLyrics(new TextDecoder("utf-8").decode(bytes));
  }
  if (extension === "pptx") return parsePptx(bytes);
  if (extension === "pdf") return parsePdfText(bytes);
  return fail(
    `Formato não suportado${extension ? ` (.${extension})` : ""}. ` +
      "Importe OpenLyrics (.xml), PowerPoint (.pptx) ou PDF (.pdf). Nada foi importado.",
  );
}
