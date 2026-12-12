import assert from "node:assert/strict";
import { test } from "node:test";
import { moveItem, parseLyrics, phrasesToLyrics } from "../lib/lyrics";

test("quebra a letra em frases, uma linha por frase", () => {
  const phrases = parseLyrics("Primeira frase\nSegunda frase\n\nTerceira frase");
  assert.deepEqual(
    phrases.map((phrase) => phrase.text),
    ["Primeira frase", "Segunda frase", "Terceira frase"],
  );
});

test("marcadores [Verso]/[Refrão] viram seção das frases seguintes", () => {
  const phrases = parseLyrics(
    "[Verso]\nLinha do verso\n[Refrão]\nLinha do refrão\nOutra do refrão",
  );
  assert.equal(phrases.length, 3);
  assert.equal(phrases[0].section, "Verso");
  assert.equal(phrases[1].section, "Refrão");
  assert.equal(phrases[2].section, "Refrão");
});

test("aceita marcadores com parênteses e dois-pontos", () => {
  const phrases = parseLyrics("(ponte):\nLinha da ponte");
  assert.equal(phrases[0].section, "Ponte");
  assert.equal(phrases[0].text, "Linha da ponte");
});

test("ignora linhas vazias e espaços nas bordas", () => {
  const phrases = parseLyrics("\n  \n  Frase com espaços  \n\n");
  assert.equal(phrases.length, 1);
  assert.equal(phrases[0].text, "Frase com espaços");
});

test("letra vazia gera zero frases", () => {
  assert.deepEqual(parseLyrics(""), []);
  assert.deepEqual(parseLyrics("[Verso]\n"), []);
});

test("phrasesToLyrics reconstrói seções sem repetir marcador", () => {
  const phrases = parseLyrics("[Verso]\nA\nB\n[Refrão]\nC");
  assert.equal(phrasesToLyrics(phrases), "[Verso]\nA\nB\n[Refrão]\nC");
});

test("moveItem reordena sem mutar o original", () => {
  const items = ["a", "b", "c"];
  assert.deepEqual(moveItem(items, 0, 2), ["b", "c", "a"]);
  assert.deepEqual(items, ["a", "b", "c"]);
  assert.deepEqual(moveItem(items, 1, 1), ["a", "b", "c"]);
  assert.deepEqual(moveItem(items, 5, 0), ["a", "b", "c"]);
});
