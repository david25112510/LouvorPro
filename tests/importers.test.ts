import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { deflateRawSync, deflateSync } from "node:zlib";
import {
  parseExternalSongFile,
  parseOpenLyrics,
  parsePdfText,
  parsePptx,
  type ExternalImportResult,
} from "../lib/importers";
import type { Song } from "../lib/types";

function unwrap(result: ExternalImportResult): Song[] {
  if (!result.ok) assert.fail(result.error);
  return result.songs;
}

// ---- OpenLyrics ----

const OPENLYRICS = `<?xml version="1.0" encoding="UTF-8"?>
<song xmlns="http://openlyrics.info/namespace/2009/song" version="0.8">
  <properties>
    <titles>
      <title>Santo &amp; Poderoso</title>
      <title>Santo Poderoso (alternativo)</title>
    </titles>
    <authors>
      <author>Maria Compositora</author>
      <author>João Autor</author>
      <author>Maria Compositora</author>
    </authors>
    <verseOrder>v1 c v2 c b</verseOrder>
    <key>G</key>
    <ccliNo>1234567</ccliNo>
    <copyright>© Editora Exemplo</copyright>
  </properties>
  <lyrics>
    <verse name="v1">
      <lines>Primeira linha do verso<br/>Segunda linha do verso<br/>Terceira linha do verso</lines>
    </verse>
    <verse name="c">
      <lines><chord name="G"/>Santo, santo &#233; o Senhor<br/>Toda a terra canta</lines>
    </verse>
    <verse name="p">
      <lines>Linha do pr&#xE9;-refr&#xE3;o</lines>
    </verse>
    <verse name="b">
      <lines>Linha da ponte</lines>
    </verse>
    <verse name="i">
      <lines>Linha da introdução</lines>
    </verse>
    <verse name="e">
      <lines>Coro final aqui</lines>
    </verse>
  </lyrics>
</song>`;

test("OpenLyrics completo: metadados, seções e frases de até 2 linhas", () => {
  const result = parseOpenLyrics(OPENLYRICS);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.source, "openlyrics");
  const [song] = result.songs;
  assert.equal(song.title, "Santo & Poderoso");
  assert.equal(song.alternateTitle, "Santo Poderoso (alternativo)");
  assert.deepEqual(song.composers, ["Maria Compositora", "João Autor"]);
  assert.equal(song.musicalKey, "G");
  assert.equal(song.ccli, "1234567");
  assert.equal(song.copyright, "© Editora Exemplo");
  assert.deepEqual(song.arrangement, [
    "Verso 1",
    "Refrão",
    "Verso 2",
    "Refrão",
    "Ponte",
  ]);
  assert.deepEqual(
    song.phrases.map((phrase) => [phrase.section, phrase.text]),
    [
      [
        "Verso 1",
        "Primeira linha do verso\nSegunda linha do verso",
      ],
      ["Verso 1", "Terceira linha do verso"],
      ["Refrão", "Santo, santo é o Senhor\nToda a terra canta"],
      ["Pré-refrão", "Linha do pré-refrão"],
      ["Ponte", "Linha da ponte"],
      ["Introdução", "Linha da introdução"],
      ["Coro final", "Coro final aqui"],
    ],
  );
  assert.ok(song.id);
  assert.ok(song.phrases.every((phrase) => phrase.id));
});

test("OpenLyrics inválido ou sem letra volta erro claro", () => {
  const naoXml = parseOpenLyrics("isto não é xml nenhum");
  assert.equal(naoXml.ok, false);
  if (!naoXml.ok) assert.match(naoXml.error, /OpenLyrics/);

  const semLetra = parseOpenLyrics(
    "<song><properties><titles><title>Sem letra</title></titles></properties></song>",
  );
  assert.equal(semLetra.ok, false);
  if (!semLetra.ok) assert.match(semLetra.error, /letra/);

  const versosVazios = parseOpenLyrics(
    "<song><lyrics><verse name=\"v1\"><lines>  </lines></verse></lyrics></song>",
  );
  assert.equal(versosVazios.ok, false);

  const comEntidade = parseOpenLyrics(
    `<!DOCTYPE song [<!ENTITY x "y">]><song><lyrics><verse name="v1"><lines>&x;</lines></verse></lyrics></song>`,
  );
  assert.equal(comEntidade.ok, false);
  if (!comEntidade.ok) assert.match(comEntidade.error, /segurança/);
});

// ---- PowerPoint (.pptx): ZIP montado no próprio teste ----

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let crc = index;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
  }
  return crc >>> 0;
});

function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface ZipTestEntry {
  name: string;
  data: Uint8Array;
  method?: 0 | 8;
  declaredSize?: number;
}

/** ZIP mínimo válido (cabeçalhos locais + diretório central + fim). */
function buildZip(entries: ZipTestEntry[]): Uint8Array {
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const name = encoder.encode(entry.name);
    const method = entry.method ?? 0;
    const stored =
      method === 8 ? deflateRawSync(entry.data) : entry.data;
    const crc = crc32(entry.data);

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(8, method, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, stored.length, true);
    local.setUint32(22, entry.declaredSize ?? entry.data.length, true);
    local.setUint16(26, name.length, true);
    chunks.push(new Uint8Array(local.buffer), name, stored);

    const header = new DataView(new ArrayBuffer(46));
    header.setUint32(0, 0x02014b50, true);
    header.setUint16(4, 20, true);
    header.setUint16(6, 20, true);
    header.setUint16(10, method, true);
    header.setUint32(16, crc, true);
    header.setUint32(20, stored.length, true);
    header.setUint32(24, entry.declaredSize ?? entry.data.length, true);
    header.setUint16(28, name.length, true);
    header.setUint32(42, offset, true);
    central.push(new Uint8Array(header.buffer), name);

    offset += 30 + name.length + stored.length;
  }

  const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, entries.length, true);
  end.setUint16(10, entries.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const all = [...chunks, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((sum, chunk) => sum + chunk.length, 0));
  let cursor = 0;
  for (const chunk of all) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

function slideXml(lines: string[]): Uint8Array {
  const escape = (text: string) =>
    text.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const paragraphs = lines
    .map(
      (line) =>
        `<a:p><a:r><a:t>${escape(line)}</a:t></a:r></a:p>`,
    )
    .join("");
  return new TextEncoder().encode(
    `<?xml version="1.0"?><p:sld xmlns:a="urn:a" xmlns:p="urn:p"><p:cSld><p:spTree><p:sp><p:txBody>${paragraphs}</p:txBody></p:sp></p:spTree></p:cSld></p:sld>`,
  );
}

test("pptx: capa vira título, um slide por frase, ordem numérica", async () => {
  const bytes = buildZip([
    // Fora de ordem de propósito: slide10 depois do slide2.
    { name: "ppt/slides/slide10.xml", data: slideXml(["Última linha"]) },
    { name: "ppt/slides/slide1.xml", data: slideXml(["Santo & Poderoso"]) },
    {
      name: "ppt/slides/slide2.xml",
      data: slideXml(["Primeira linha", "Segunda linha"]),
      method: 8, // deflate, como o PowerPoint grava
    },
    { name: "[Content_Types].xml", data: new TextEncoder().encode("<Types/>") },
  ]);
  const result = await parsePptx(bytes);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.source, "pptx");
  const [song] = result.songs;
  assert.equal(song.title, "Santo & Poderoso");
  assert.deepEqual(
    song.phrases.map((phrase) => phrase.text),
    ["Primeira linha\nSegunda linha", "Última linha"],
  );
});

test("pptx sem capa: título genérico e todos os slides viram frases", async () => {
  const bytes = buildZip([
    {
      name: "ppt/slides/slide1.xml",
      data: slideXml(["Linha um do primeiro slide", "Linha dois"]),
    },
    { name: "ppt/slides/slide2.xml", data: slideXml(["Outro slide"]) },
  ]);
  const [song] = unwrap(await parsePptx(bytes));
  assert.equal(song.title, "Música importada do PowerPoint");
  assert.equal(song.phrases.length, 2);
});

test("pptx inválido ou sem slides volta erro claro", async () => {
  const naoZip = await parsePptx(new TextEncoder().encode("não é zip"));
  assert.equal(naoZip.ok, false);
  if (!naoZip.ok) assert.match(naoZip.error, /PowerPoint/);

  const semSlides = await parsePptx(
    buildZip([
      { name: "word/document.xml", data: new TextEncoder().encode("<w/>") },
    ]),
  );
  assert.equal(semSlides.ok, false);
  if (!semSlides.ok) assert.match(semSlides.error, /slides/);

  const semTexto = await parsePptx(
    buildZip([{ name: "ppt/slides/slide1.xml", data: slideXml([]) }]),
  );
  assert.equal(semTexto.ok, false);
});

// ---- PDF: arquivo mínimo montado no próprio teste ----

function latin1Bytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  return bytes;
}

function buildPdf(content: string, compress = false): Uint8Array {
  const contentBytes = latin1Bytes(content);
  const streamData = compress ? deflateSync(contentBytes) : contentBytes;
  const head = latin1Bytes(
    "%PDF-1.4\n" +
      "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n" +
      "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n" +
      "3 0 obj\n<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>\nendobj\n" +
      `4 0 obj\n<< /Length ${streamData.length}${compress ? " /Filter /FlateDecode" : ""} >>\nstream\n`,
  );
  const tail = latin1Bytes("\nendstream\nendobj\n%%EOF\n");
  const out = new Uint8Array(head.length + streamData.length + tail.length);
  out.set(head, 0);
  out.set(streamData, head.length);
  out.set(tail, head.length + streamData.length);
  return out;
}

test("PDF sem compressão: Tj, TJ, hex e escapes viram título e frases", async () => {
  const content = [
    "BT /F1 24 Tf 72 720 Td",
    "(Santo e Poderoso) Tj",
    "T* (Primeira linha da canção) Tj",
    "T* [(San) 120 (to) -300 (Senhor)] TJ",
    "T* <0041006c0065006c007500690061> Tj",
    "T* (Repete \\(bis\\)) Tj",
    "ET",
  ].join("\n");
  const result = await parsePdfText(buildPdf(content));
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.source, "pdf");
  const [song] = result.songs;
  assert.equal(song.title, "Santo e Poderoso");
  assert.deepEqual(
    song.phrases.map((phrase) => phrase.text),
    [
      "Primeira linha da canção",
      "Santo Senhor",
      "Aleluia",
      "Repete (bis)",
    ],
  );
});

test("PDF com FlateDecode também é lido", async () => {
  const content =
    "BT /F1 24 Tf 72 720 Td (Título do PDF) Tj T* (Linha comprimida) Tj ET";
  const [song] = unwrap(await parsePdfText(buildPdf(content, true)));
  assert.equal(song.title, "Título do PDF");
  assert.deepEqual(
    song.phrases.map((phrase) => phrase.text),
    ["Linha comprimida"],
  );
});

test("PDF sem texto ou inválido volta erro claro", async () => {
  const soDesenho = await parsePdfText(
    buildPdf("q 1 0 0 rg 10 10 100 100 re f Q"),
  );
  assert.equal(soDesenho.ok, false);
  if (!soDesenho.ok) assert.match(soDesenho.error, /escaneado/);

  const naoPdf = await parsePdfText(new TextEncoder().encode("texto puro"));
  assert.equal(naoPdf.ok, false);
  if (!naoPdf.ok) assert.match(naoPdf.error, /PDF válido/);
});

// ---- Despacho por extensão ----

test("parseExternalSongFile despacha por extensão", async () => {
  const xml = await parseExternalSongFile(
    "santo.XML",
    new TextEncoder().encode(OPENLYRICS),
  );
  assert.equal(xml.ok, true);
  if (xml.ok) assert.equal(xml.source, "openlyrics");

  const pptx = await parseExternalSongFile(
    "santo.pptx",
    buildZip([
      { name: "ppt/slides/slide1.xml", data: slideXml(["Capa"]) },
      { name: "ppt/slides/slide2.xml", data: slideXml(["Linha"]) },
    ]),
  );
  assert.equal(pptx.ok, true);
  if (pptx.ok) assert.equal(pptx.source, "pptx");

  const pdf = await parseExternalSongFile(
    "santo.pdf",
    buildPdf("BT (Título) Tj T* (Linha) Tj ET"),
  );
  assert.equal(pdf.ok, true);
  if (pdf.ok) assert.equal(pdf.source, "pdf");

  const desconhecido = await parseExternalSongFile(
    "santo.docx",
    new TextEncoder().encode("x"),
  );
  assert.equal(desconhecido.ok, false);
  if (!desconhecido.ok) assert.match(desconhecido.error, /não suportado/);

  const vazio = await parseExternalSongFile("santo.pdf", new Uint8Array(0));
  assert.equal(vazio.ok, false);
});


test("tamanho do arquivo conferido antes da leitura: limite inclusivo", async () => {
  const { checkImportFileSize } = await import("../lib/file-import");
  const { MAX_FILE_BYTES } = await import("../lib/importers");
  assert.equal(checkImportFileSize({ size: MAX_FILE_BYTES }, MAX_FILE_BYTES), null);
  assert.match(checkImportFileSize({ size: MAX_FILE_BYTES + 1 }, MAX_FILE_BYTES)!, /limite/);
  const panel = readFileSync("components/library/ImportPanel.tsx", "utf8");
  const guard = panel.indexOf("checkImportFileSize(file, MAX_FILE_BYTES)");
  assert.ok(guard >= 0 && guard < panel.indexOf("await file.arrayBuffer()"));
  assert.ok(guard < panel.indexOf("await file.text()"));
  const desktop = readFileSync("lib/platform/desktop.ts", "utf8");
  assert.ok(desktop.indexOf("await stat(path)") < desktop.indexOf("await readTextFile(path)"));
});

test("pptx limita soma de slides comprimidos mesmo com pouca letra", async () => {
  const payload = new TextEncoder().encode(" ".repeat(9 * 1024 * 1024));
  const bytes = buildZip(Array.from({length: 4}, (_, i) => ({
    name: `ppt/slides/slide${i + 1}.xml`,
    data: payload,
    method: 8 as const,
  })));
  const result = await parsePptx(bytes);
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /limite total/);
  // Cabeçalhos adulterados: não podem driblar o orçamento de saída real.
  const forged = buildZip(Array.from({length: 4}, (_, i) => ({
    name: `ppt/slides/slide${i + 1}.xml`,
    data: payload,
    method: 8 as const,
    declaredSize: 1,
  })));
  const actual = await parsePptx(forged);
  assert.equal(actual.ok, false);
  if (!actual.ok) assert.match(actual.error, /limite total/);
});

test("PDF limita soma da descompressão mesmo com pouco texto", async () => {
  // Fluxos pequenos no arquivo mas 9 MiB de espaços ao expandir.
  const stream = deflateSync(Buffer.alloc(9 * 1024 * 1024, 32));
  const chunks = [Buffer.from("%PDF-1.4\n")];
  for (let i = 0; i < 4; i++) chunks.push(Buffer.from(`${i + 1} 0 obj\n<< /Length ${stream.length} /Filter /FlateDecode >>\nstream\n`), stream, Buffer.from("\nendstream\nendobj\n"));
  const result = await parsePdfText(Buffer.concat(chunks));
  assert.equal(result.ok, false);
  if (!result.ok) assert.match(result.error, /limite total/);
});
