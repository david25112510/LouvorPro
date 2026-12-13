import assert from "node:assert/strict";
import { test } from "node:test";
import {
  BIBLE_BOOKS,
  formatReference,
  paginateVerses,
  parseReference,
} from "../lib/bible";

function ok(input: string) {
  const result = parseReference(input);
  if (!result.ok) assert.fail(`esperava sucesso para "${input}": ${result.error}`);
  return result.reference;
}

function fails(input: string) {
  const result = parseReference(input);
  if (result.ok) assert.fail(`esperava erro para "${input}"`);
  return result.error;
}

test("os 66 livros estão cadastrados com capítulos", () => {
  assert.equal(BIBLE_BOOKS.length, 66);
  assert.equal(BIBLE_BOOKS.reduce((sum, book) => sum + book.chapters, 0), 1189);
});

test("referência com nome por extenso e dois-pontos", () => {
  assert.deepEqual(ok("João 3:16"), {
    bookCode: "jo",
    bookName: "João",
    chapter: 3,
    verseStart: 16,
    verseEnd: undefined,
  });
});

test("sem acento e só com espaços", () => {
  assert.equal(formatReference(ok("joao 3 16")), "João 3:16");
  assert.equal(formatReference(ok("genesis 1 1")), "Gênesis 1:1");
});

test("abreviação e capítulo inteiro", () => {
  const ref = ok("sl 23");
  assert.equal(ref.bookCode, "sl");
  assert.equal(ref.chapter, 23);
  assert.equal(ref.verseStart, undefined);
  assert.equal(formatReference(ref), "Salmos 23");
  assert.equal(formatReference(ok("Salmo 23")), "Salmos 23");
});

test("intervalo de versículos com e sem espaço no livro numerado", () => {
  assert.equal(formatReference(ok("1co 13 4-7")), "1 Coríntios 13:4-7");
  assert.equal(formatReference(ok("1 Co 13:4-7")), "1 Coríntios 13:4-7");
  assert.equal(formatReference(ok("gn 1 1-3")), "Gênesis 1:1-3");
});

test("Jó com acento é Jó; jo sem acento é João", () => {
  assert.equal(ok("Jó 1 21").bookCode, "job");
  assert.equal(ok("job 42 5").bookCode, "job");
  assert.equal(ok("jo 1 1").bookCode, "jo");
  assert.equal(ok("Joel 2 28").bookCode, "jl");
  assert.equal(ok("Jonas 1 17").bookCode, "jn");
});

test("livro de um capítulo: número sozinho é versículo", () => {
  assert.equal(formatReference(ok("jd 5")), "Judas 1:5");
  assert.equal(formatReference(ok("ob 3")), "Obadias 1:3");
  assert.equal(formatReference(ok("jd 1")), "Judas 1");
  assert.equal(formatReference(ok("jd 1 5")), "Judas 1:5");
  assert.equal(formatReference(ok("2jo 5")), "2 João 1:5");
});

test("nomes longos e abreviações comuns", () => {
  assert.equal(ok("Atos dos Apóstolos 2 38").bookCode, "at");
  assert.equal(ok("Cantares de Salomão 2 1").bookCode, "ct");
  assert.equal(ok("Ap 22 20").bookCode, "ap");
  assert.equal(ok("Rm 8 28").bookCode, "rm");
  assert.equal(ok("1Pe 5 7").bookCode, "1pe");
  assert.equal(ok("Fp 4 13").bookCode, "fp");
});

test("erros amigáveis", () => {
  assert.match(fails(""), /Digite uma referência/);
  assert.match(fails("xyz 1 1"), /Não reconheci o livro/);
  assert.match(fails("joao"), /Faltou o capítulo/);
  assert.match(fails("joao 99 1"), /tem 21 capítulos/);
  assert.match(fails("joao 3 16-10"), /menor que o inicial/);
  // Fase 10: "sl 23-24" é intervalo de capítulos inteiros (válido).
  assert.equal(formatReference(ok("sl 23-24")), "Salmos 23-24");
});

test("paginateVerses quebra trechos longos sem cortar versículo", () => {
  const verses = Array.from({ length: 7 }, (_, i) => ({
    number: i + 1,
    text: "x".repeat(50),
  }));
  const pages = paginateVerses(verses, 3, 420);
  assert.deepEqual(
    pages.map((page) => page.map((verse) => verse.number)),
    [[1, 2, 3], [4, 5, 6], [7]],
  );

  const long = [
    { number: 1, text: "a".repeat(300) },
    { number: 2, text: "b".repeat(300) },
  ];
  assert.equal(paginateVerses(long, 3, 420).length, 2);
  assert.deepEqual(paginateVerses([]), [[]]);
});
