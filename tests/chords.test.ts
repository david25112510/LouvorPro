import assert from "node:assert/strict";
import test from "node:test";
import {
  chordLineForDisplay,
  chordProToSong,
  hasChords,
  isChordToken,
  parseChordPro,
  songToChordPro,
  stripChords,
  transposeChord,
  transposeChordLine,
  transposeKey,
} from "../lib/chords";
import { publicStateFromProjection } from "../lib/follow-along";
import { parseSongs, parseProjectionState } from "../lib/schemas";
import { chordLineForRole } from "../lib/stage-monitor";
import type { ProjectionState } from "../lib/types";

test("D37: token de acorde válido x marcador de seção", () => {
  for (const ok of ["G", "Bb7M", "F#m7", "G/B", "D/F#", "Asus4", "C#dim", "N.C."]) {
    assert.equal(isChordToken(ok), true, ok);
  }
  for (const nao of ["Refrão", "Verso 1", "Deus", "Ponte", ""]) {
    assert.equal(isChordToken(nao), false, nao);
  }
});

test("D37: transposição de acorde, baixo e tom", () => {
  assert.equal(transposeChord("G", 2), "A");
  assert.equal(transposeChord("Bb7M", 2), "C7M");
  assert.equal(transposeChord("G/B", 2), "A/C#");
  assert.equal(transposeChord("F#m", -1), "Fm");
  assert.equal(transposeChord("Eb", 1), "E");
  assert.equal(transposeChord("Refrão", 2), "Refrão");
  assert.equal(transposeKey("Bb", 2), "C");
  assert.equal(transposeKey(undefined, 2), undefined);
  assert.equal(
    transposeChordLine("[G]Santo, [D/F#]santo [Refrão]", 2),
    "[A]Santo, [E/G#]santo [Refrão]",
  );
});

test("D37: letra limpa e exibição alinhada", () => {
  assert.equal(stripChords("[G]Santo, [D]santo é o Senhor"), "Santo, santo é o Senhor");
  assert.equal(hasChords("[G]Santo"), true);
  assert.equal(hasChords("[Refrão] Santo"), false);
  const display = chordLineForDisplay("[G]Santo, [D]santo", 2);
  assert.equal(display.lyrics, "Santo, santo");
  assert.ok(display.chords.startsWith("A"));
  assert.ok(display.chords.includes("E"));
});

const CHORDPRO = `{title: Santo é o Senhor}
{artist: Ministério Exemplo}
{key: G}
{ccli: 123456}

{start_of_verse}
[G]Santo, [D]santo é o Senhor
[Em]Deus todo-[C]poderoso
{end_of_verse}

[Refrão]
[G]Aleluia, [D]aleluia
`;

test("D37: ChordPro com diretivas, seções e cifras por frase", () => {
  const parsed = parseChordPro(CHORDPRO);
  assert.ok(parsed);
  assert.equal(parsed.title, "Santo é o Senhor");
  assert.equal(parsed.artist, "Ministério Exemplo");
  assert.equal(parsed.musicalKey, "G");
  assert.equal(parsed.ccli, "123456");
  assert.equal(parsed.phrases.length, 3);
  assert.equal(parsed.phrases[0].section, "Verso");
  assert.equal(parsed.phrases[0].text, "Santo, santo é o Senhor");
  assert.equal(parsed.phrases[0].chords, "[G]Santo, [D]santo é o Senhor");
  assert.equal(parsed.phrases[2].section, "Refrão");

  const song = chordProToSong(parsed, "2026-12-30T00:00:00.000Z");
  assert.equal(song.lyricsSource, "Importada de arquivo ChordPro");
  // Ida e volta: exportar e reler preserva título, tom e cifras.
  const again = parseChordPro(songToChordPro(song));
  assert.ok(again);
  assert.equal(again.title, song.title);
  assert.equal(again.musicalKey, "G");
  assert.equal(again.phrases[0].chords, parsed.phrases[0].chords);
});

test("D37: texto comum não é ChordPro", () => {
  assert.equal(parseChordPro("Santo é o Senhor\nAleluia"), null);
  assert.equal(parseChordPro(""), null);
});

function liveStateWithChords(): ProjectionState {
  return {
    version: 15,
    phrase: "Santo, santo é o Senhor",
    nextPhrase: "Aleluia",
    songTitle: "Santo é o Senhor",
    section: "Verso",
    themeIndex: 0,
    wordMs: 420,
    emergency: false,
    phraseKey: "teste",
    updatedAt: 1,
    stage: {
      layout: "letra",
      showClock: true,
      showTimer: true,
      showNextItem: true,
      showKeyBpm: true,
      showSection: true,
      overtimeAlert: true,
      chordLine: "[A]Santo, [E]santo é o Senhor",
      nextChordLine: "[A]Aleluia",
      displayKey: "A",
      message: {
        id: "msg",
        text: "Repete o refrão",
        sentAt: 1,
        expiresAt: Date.now() + 60_000,
      },
    },
  };
}

test("D37: cifra só no retorno de palco (isolamento por papel)", () => {
  const state = liveStateWithChords();
  assert.equal(chordLineForRole(state, "stage")?.current, "[A]Santo, [E]santo é o Senhor");
  assert.equal(chordLineForRole(state, "main"), null);
  assert.equal(chordLineForRole(state, "stream"), null);
  assert.equal(chordLineForRole(state, "mobile"), null);
});

test("D37: cifra no celular só com a opção do operador ligada", () => {
  const state = liveStateWithChords();
  const congregacao = publicStateFromProjection(state);
  assert.equal(congregacao.chordLine, undefined);
  assert.ok(!JSON.stringify(congregacao).includes("[A]Santo"));
  const musico = publicStateFromProjection(state, { showChords: true });
  assert.equal(musico.chordLine, "[A]Santo, [E]santo é o Senhor");
  // Emergência nunca vaza cifra nem letra.
  const emergencia = publicStateFromProjection(
    { ...state, emergency: true },
    { showChords: true },
  );
  assert.equal(emergencia.chordLine, undefined);
});

test("D37: cifra sobrevive à leitura saneada; música antiga migra", () => {
  const parsed = parseChordPro(CHORDPRO);
  assert.ok(parsed);
  const song = chordProToSong(parsed, "2026-12-30T00:00:00.000Z");
  const [restored] = parseSongs([JSON.parse(JSON.stringify(song))]);
  assert.equal(restored.phrases[0].chords, "[G]Santo, [D]santo é o Senhor");

  const antiga = JSON.parse(JSON.stringify(song));
  delete antiga.phrases[0].chords;
  const [migrada] = parseSongs([antiga]);
  assert.equal(migrada.phrases[0].chords, undefined);
  assert.equal(migrada.title, song.title);
});

test("D37/D39: estado v15 com oferta/evento saneia; v14 continua válido", () => {
  const base = liveStateWithChords();
  const oferta = parseProjectionState({
    ...base,
    planItemId: "item-1",
    planItem: {
      itemId: "item-1",
      kind: "offering",
      title: "Oferta",
      qrPayload: "00020101021226880014br.gov.bcb.pix",
      pixKeyLabel: "igreja@exemplo.org",
      pixAmountCents: 5000,
      goalCents: 100000,
      goalRaisedCents: 25000,
    },
  });
  assert.ok(oferta);
  assert.equal(oferta.version, 15);
  assert.equal(oferta.planItem?.kind, "offering");
  assert.equal(oferta.planItem?.goalCents, 100000);
  assert.equal(oferta.stage?.chordLine, "[A]Santo, [E]santo é o Senhor");

  const antigo = parseProjectionState({ ...base, version: 14, stage: undefined });
  assert.ok(antigo);
  assert.equal(antigo.version, 15);
});
