import { moveItem } from "./lyrics";
import type { Song } from "./types";

/**
 * Regras puras do setlist.
 *
 * O setlist guarda só ids; quando uma música é excluída (ou um backup /
 * snapshot de outra aba chega), ids órfãos precisam sair da lista —
 * senão a reordenação por índice da lista exibida opera sobre o array
 * bruto e move o item errado.
 */

/** Remove ids sem música correspondente e duplicados, preservando a ordem. */
export function pruneSetlist(
  setlist: readonly string[],
  songs: readonly Song[] | readonly string[],
): string[] {
  const valid = new Set(
    songs.map((song) => (typeof song === "string" ? song : song.id)),
  );
  const seen = new Set<string>();
  const pruned: string[] = [];
  for (const id of setlist) {
    if (!valid.has(id) || seen.has(id)) continue;
    seen.add(id);
    pruned.push(id);
  }
  return pruned;
}

/**
 * Reordena usando os índices da lista já podada (a que o operador vê),
 * nunca os do array bruto com órfãos.
 */
export function reorderSetlist(
  setlist: readonly string[],
  songs: readonly Song[],
  from: number,
  to: number,
): string[] {
  return moveItem(pruneSetlist(setlist, songs), from, to);
}
