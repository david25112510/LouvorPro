import assert from "node:assert/strict";
import { test } from "node:test";
import {
  lyricsToSlides,
  pastedLyricsToPhrases,
  slidesToPhrases,
} from "../lib/lyrics-slides";

test("marcadores variados viram seção dos slides seguintes", () => {
  const slides = lyricsToSlides(
    [
      "[Verso 1]",
      "Primeira linha do verso",
      "Segunda linha do verso",
      "",
      "(Ponte)",
      "Linha da ponte",
      "",
      "Refrão:",
      "Linha do refrão",
      "",
      "Verso 2 -",
      "Outro verso",
      "",
      "Pré-refrão",
      "Linha do pré-refrão",
      "",
      "[chorus]",
      "Chorus line",
    ].join("\n"),
  );
  assert.deepEqual(
    slides.map((slide) => slide.section),
    ["Verso 1", "Ponte", "Refrão", "Verso 2", "Pré-refrão", "Refrão"],
  );
  assert.deepEqual(slides[0].lines, [
    "Primeira linha do verso",
    "Segunda linha do verso",
  ]);
});

test("seção é herdada pelos blocos seguintes até o próximo marcador", () => {
  const slides = lyricsToSlides(
    "[Verso]\nLinha um\nLinha dois\n\nLinha três\nLinha quatro\n\n[Refrão]\nLinha do refrão",
  );
  assert.deepEqual(
    slides.map((slide) => slide.section),
    ["Verso", "Verso", "Refrão"],
  );
});

test("linha de letra com dois-pontos não vira marcador", () => {
  const slides = lyricsToSlides("Ele disse:\nVinde a mim\n\n[Parte A]\nLinha livre");
  assert.deepEqual(slides[0].lines, ["Ele disse:", "Vinde a mim"]);
  assert.equal(slides[0].section, undefined);
  // Nome livre entre colchetes é marcador explícito.
  assert.equal(slides[1].section, "Parte A");
});

test("respeita o limite de linhas por slide sem fundir blocos", () => {
  const raw = "Um\nDois\nTrês\nQuatro\nCinco\n\nSeis";
  const slides = lyricsToSlides(raw);
  assert.deepEqual(
    slides.map((slide) => slide.lines),
    [["Um", "Dois"], ["Três", "Quatro"], ["Cinco"], ["Seis"]],
  );

  const deTres = lyricsToSlides(raw, { maxLinesPerSlide: 3 });
  assert.deepEqual(
    deTres.map((slide) => slide.lines.length),
    [3, 2, 1],
  );

  const deUma = lyricsToSlides(raw, { maxLinesPerSlide: 1 });
  assert.equal(deUma.length, 6);
});

test("linha longa é quebrada no limite de caracteres", () => {
  const longa =
    "Eu te louvarei de todo o meu coração e cantarei as tuas maravilhas";
  const slides = lyricsToSlides(longa);
  const lines = slides.flatMap((slide) => slide.lines);
  assert.ok(lines.length >= 2);
  for (const line of lines) assert.ok(line.length <= 42, line);
  assert.equal(lines.join(" "), longa);

  const apertado = lyricsToSlides(longa, { maxCharsPerLine: 25 });
  for (const line of apertado.flatMap((slide) => slide.lines)) {
    assert.ok(line.length <= 25, line);
  }
});

test("bloco repetido sem marcador ganha seção Refrão", () => {
  const raw = [
    "Verso inicial linha um",
    "Verso inicial linha dois",
    "",
    "Santo, santo é o Senhor",
    "Toda a terra canta",
    "",
    "Segundo verso linha um",
    "Segundo verso linha dois",
    "",
    "SANTO, SANTO E O SENHOR",
    "toda a terra canta",
  ].join("\n");
  const slides = lyricsToSlides(raw);
  assert.equal(slides.length, 4);
  // Só a repetição é rotulada; a primeira ocorrência fica como estava.
  assert.equal(slides[1].section, undefined);
  assert.equal(slides[3].section, "Refrão");

  const semDetectar = lyricsToSlides(raw, { detectRepeatedChorus: false });
  assert.equal(semDetectar[3].section, undefined);
});

test("bloco repetido com seção própria não é re-rotulado", () => {
  const slides = lyricsToSlides(
    "[Verso 1]\nMesma linha\nOutra linha\n\n[Verso 2]\nMesma linha\nOutra linha",
  );
  assert.deepEqual(
    slides.map((slide) => slide.section),
    ["Verso 1", "Verso 2"],
  );
});

test("texto sem marcador vira slides sem seção", () => {
  const slides = lyricsToSlides("Linha um\nLinha dois\n\nLinha três");
  assert.deepEqual(slides, [
    { section: undefined, lines: ["Linha um", "Linha dois"] },
    { section: undefined, lines: ["Linha três"] },
  ]);
});

test("texto vazio ou só com marcadores gera zero slides", () => {
  assert.deepEqual(lyricsToSlides(""), []);
  assert.deepEqual(lyricsToSlides("  \n\n  "), []);
  assert.deepEqual(lyricsToSlides("[Refrão]\n\n(Ponte)"), []);
  assert.deepEqual(pastedLyricsToPhrases(""), []);
});

test("slidesToPhrases: uma frase por slide, linhas unidas por quebra", () => {
  const phrases = slidesToPhrases([
    { section: "Refrão", lines: ["Linha um", "Linha dois"] },
    { lines: ["Sozinha"] },
    { lines: [] },
  ]);
  assert.equal(phrases.length, 2);
  assert.equal(phrases[0].text, "Linha um\nLinha dois");
  assert.equal(phrases[0].section, "Refrão");
  assert.equal(phrases[1].section, undefined);
  assert.ok(phrases[0].id);
  assert.notEqual(phrases[0].id, phrases[1].id);
});

test("pastedLyricsToPhrases compõe slides e frases", () => {
  const phrases = pastedLyricsToPhrases(
    "[Verso]\nUm\nDois\nTrês\n\n[Refrão]\nQuatro",
  );
  assert.deepEqual(
    phrases.map((phrase) => [phrase.section, phrase.text]),
    [
      ["Verso", "Um\nDois"],
      ["Verso", "Três"],
      ["Refrão", "Quatro"],
    ],
  );
});
