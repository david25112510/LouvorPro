#!/usr/bin/env node
/**
 * Gera os JSONs da Bíblia Livre (BLIVRE) em public/biblia/, um arquivo por
 * livro, a partir dos arquivos-fonte oficiais do projeto Bíblia Livre.
 *
 * Fonte: https://github.com/blivre/BibliaLivre (diretório textos/f4/tr)
 * Licença do texto: Creative Commons Atribuição 3.0 Brasil.
 * Crédito: Bíblia Livre (BLIVRE), Copyright © Diego Santos, Mario Sérgio e
 * Marco Teles. Licença Creative Commons Atribuição 3.0 Brasil.
 *
 * Uso:
 *   git clone --depth 1 https://github.com/blivre/BibliaLivre.git
 *   node scripts/gerar-biblia.mjs BibliaLivre/textos/f4/tr
 *
 * Formato de saída (public/biblia/<codigo>.json):
 *   { "livro": "João", "capitulos": [["versículo 1", ...], ...] }
 * capitulos[c][v] é o texto do capítulo c+1, versículo v+1.
 * Notas de rodapé (\fn), títulos de salmo (\psalm-title) e referências
 * cruzadas (\ref) são removidos; o texto marcado como \added é mantido.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** [arquivo-fonte, código usado no app] na ordem canônica dos 66 livros. */
const BOOKS = [
  ["gen", "gn"], ["exod", "ex"], ["lev", "lv"], ["num", "nm"], ["deut", "dt"],
  ["jos", "js"], ["juiz", "jz"], ["rute", "rt"], ["1sa", "1sm"], ["2sa", "2sm"],
  ["1rs", "1rs"], ["2rs", "2rs"], ["1crn", "1cr"], ["2crn", "2cr"], ["esd", "esd"],
  ["nee", "ne"], ["est", "et"], ["jo", "job"], ["sal", "sl"], ["prov", "pv"],
  ["ecl", "ec"], ["cant", "ct"], ["isa", "is"], ["jer", "jr"], ["lam", "lm"],
  ["eze", "ez"], ["dan", "dn"], ["ose", "os"], ["joel", "jl"], ["amos", "am"],
  ["oba", "ob"], ["jon", "jn"], ["miq", "mq"], ["naum", "na"], ["hab", "hc"],
  ["sof", "sf"], ["ageu", "ag"], ["zac", "zc"], ["mal", "ml"], ["mat", "mt"],
  ["mar", "mc"], ["luc", "lc"], ["joao", "jo"], ["atos", "at"], ["rom", "rm"],
  ["1cor", "1co"], ["2cor", "2co"], ["gal", "gl"], ["efes", "ef"], ["fil", "fp"],
  ["col", "cl"], ["1tes", "1ts"], ["2tes", "2ts"], ["1tim", "1tm"], ["2tim", "2tm"],
  ["tito", "tt"], ["flm", "fm"], ["heb", "hb"], ["tiag", "tg"], ["1ped", "1pe"],
  ["2ped", "2pe"], ["1joao", "1jo"], ["2joao", "2jo"], ["3joao", "3jo"], ["jud", "jd"],
  ["apo", "ap"],
];

const sourceDir = process.argv[2];
if (!sourceDir) {
  console.error("Uso: node scripts/gerar-biblia.mjs <dir textos/f4/tr do BibliaLivre>");
  process.exit(1);
}

const outDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "biblia");
mkdirSync(outDir, { recursive: true });

const SKIP_BLOCKS = new Set(["fn", "psalm-title", "ref"]);

function parseBook(raw) {
  const lines = raw.replace(/^﻿/, "").split(/\r?\n/);
  let name = "";
  const chapters = [];
  let current = null; // { chapter, verse, parts[] }
  let skipDepth = 0;
  let headerField = null;

  const flush = () => {
    if (!current) return;
    const text = current.parts
      .join(" ")
      .replace(/\\[a-z*-]+/g, "") // marcadores inline que vazaram para o texto
      .replace(/\s+/g, " ")
      .replace(/\s+([,.;:!?])/g, "$1")
      .trim();
    while (chapters.length < current.chapter) chapters.push([]);
    const chapter = chapters[current.chapter - 1];
    while (chapter.length < current.verse - 1) chapter.push("");
    chapter[current.verse - 1] = text;
    current = null;
  };

  for (const line of lines) {
    const trimmed = line.trim();
    // A fonte tem alguns erros de digitação de marcador (ex.: "*fn" sem a
    // barra em Lc 7:28 e "\fn" no lugar de "\*fn" em Lc 14:4 e Sl 144:14).
    // Um marcador de versículo sempre encerra qualquer bloco aberto: nota de
    // rodapé nunca atravessa para o versículo seguinte.
    if (/^\\v\s/.test(trimmed)) skipDepth = 0;
    if (trimmed === "*fn") {
      skipDepth = Math.max(0, skipDepth - 1);
      continue;
    }
    const marker = trimmed.match(/^\\(\*?)([a-z-]+)(?:\s+(.*))?$/);
    if (marker) {
      const [, closing, tag, rest] = marker;
      if (SKIP_BLOCKS.has(tag)) {
        skipDepth = closing ? Math.max(0, skipDepth - 1) : skipDepth + 1;
        continue;
      }
      if (skipDepth > 0) continue;
      if (tag === "v" && !closing) {
        flush();
        const ref = (rest ?? "").match(/\.(\d+)\.(\d+)$/);
        if (!ref) throw new Error(`Referência inesperada: ${line}`);
        current = { chapter: Number(ref[1]), verse: Number(ref[2]), parts: [] };
        continue;
      }
      if (tag === "name-short") {
        headerField = closing ? null : "name";
        continue;
      }
      // \added, \key, \name-long, \abbreviation, \ubs-code etc.: só o marcador
      // sai; o texto entre eles é mantido (exceto cabeçalhos, tratados abaixo).
      if (["name-long", "abbreviation", "ubs-code"].includes(tag)) {
        headerField = closing ? null : "skip";
      }
      continue;
    }
    if (skipDepth > 0 || !trimmed) continue;
    if (headerField === "name") {
      name = trimmed;
      headerField = null;
      continue;
    }
    if (headerField === "skip") continue;
    if (current) current.parts.push(trimmed);
  }
  flush();
  return { name, chapters };
}

let totalVerses = 0;
let totalBytes = 0;
for (const [file, code] of BOOKS) {
  const raw = readFileSync(join(sourceDir, `${file}.txt`), "utf8");
  const { name, chapters } = parseBook(raw);
  const verses = chapters.reduce((sum, chapter) => sum + chapter.length, 0);
  // A fonte oficial funde/omite alguns versículos (ex.: Mc 5:19 vem junto do
  // 5:18 e Mc 7:16 não consta): ficam como texto vazio e o app avisa que o
  // versículo não consta nesta versão, em vez de inventar texto.
  const empty = chapters.flat().filter((text) => !text).length;
  if (empty > 0) console.warn(`  aviso: ${file} tem ${empty} versículo(s) sem texto na fonte`);
  const json = JSON.stringify({ livro: name, capitulos: chapters });
  writeFileSync(join(outDir, `${code}.json`), json);
  totalVerses += verses;
  totalBytes += Buffer.byteLength(json);
  console.log(`${code}.json  ${name}  ${chapters.length} capítulos  ${verses} versículos`);
}
console.log(
  `\nTotal: ${BOOKS.length} livros, ${totalVerses} versículos, ${(totalBytes / 1024 / 1024).toFixed(2)} MiB em public/biblia/`,
);
