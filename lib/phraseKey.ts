/**
 * Identidade da frase projetada e tamanho da letra no telão.
 *
 * A chave inclui o conteúdo do texto: editar a frase que está no telão
 * muda a chave e a animação palavra por palavra recomeça de forma
 * consistente, em vez de o contador de palavras reveladas dessincronizar
 * do texto novo.
 */

/** Hash curto e estável (FNV-1a) — só para identidade, não é segurança. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export interface PhraseKeyParts {
  songId?: string | null;
  phraseIndex: number;
  phraseText: string;
  nextPhraseText?: string;
  emergency?: boolean;
  /** Rótulo/página da Bíblia quando o versículo está no telão. */
  bibleKey?: string;
}

export function buildPhraseKey(parts: PhraseKeyParts): string {
  const textHash = hashText(
    `${parts.phraseText}\n${parts.nextPhraseText ?? ""}\n${parts.bibleKey ?? ""}`,
  );
  return [
    parts.songId ?? "sem-musica",
    parts.phraseIndex,
    parts.emergency ? "e" : "n",
    textHash,
    parts.phraseText.length,
  ].join("-");
}

/** Palavras reveladas nunca passam do total (nem ficam abaixo de 1 com texto). */
export function clampRevealed(revealed: number, totalWords: number): number {
  if (totalWords <= 0) return 0;
  if (!Number.isFinite(revealed)) return 1;
  return Math.min(totalWords, Math.max(1, Math.floor(revealed)));
}

/**
 * Faixa de tamanho da fonte conforme o comprimento da frase:
 * 0 = tamanho aprovado para frases normais; frases longas descem de
 * faixa para não estourar o telão.
 */
export function phraseSizeTier(text: string): 0 | 1 | 2 | 3 | 4 {
  const chars = text.trim().length;
  const longestWord = text
    .split(/\s+/)
    .reduce((max, word) => Math.max(max, word.length), 0);
  if (chars <= 45 && longestWord <= 18) return 0;
  if (chars <= 70 && longestWord <= 22) return 1;
  if (chars <= 100) return 2;
  if (chars <= 140) return 3;
  return 4;
}
