"use client";

import { pruneSetlist, reorderSetlist } from "@/lib/setlist";
import type { Song } from "@/lib/types";
import { btnPrimary, btnSmall } from "@/components/ui/styles";

/** Editor do setlist do culto: ordem, adicionar/remover, iniciar apresentação. */
export function SetlistEditor({
  songs,
  setlist,
  onChange,
  onStart,
}: {
  songs: Song[];
  setlist: string[];
  onChange: (setlist: string[]) => void;
  onStart: (songId: string) => void;
}) {
  const byId = new Map(songs.map((song) => [song.id, song]));
  // Índices da tela são os da lista podada — reordenar/remover/adicionar
  // opera sobre ela, nunca sobre o array bruto com ids órfãos.
  const pruned = pruneSetlist(setlist, songs);
  const items = pruned
    .map((id) => byId.get(id))
    .filter((song): song is Song => Boolean(song));
  const available = songs.filter((song) => !pruned.includes(song.id));

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Ordem do culto</h2>
        {items.length === 0 && (
          <p className="text-white/50">
            Setlist vazio. Adicione músicas ao lado — sem setlist, o operador usa
            a biblioteca inteira.
          </p>
        )}
        <ol className="space-y-2">
          {items.map((song, index) => (
            <li
              key={song.id}
              className="flex items-center gap-2 rounded-xl bg-black/30 p-3"
            >
              <span className="w-8 text-center font-extrabold text-amber-400">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{song.title}</span>
                <span className="text-sm text-white/50">
                  {song.phrases.length} frases
                </span>
              </span>
              <button
                type="button"
                className={btnSmall}
                disabled={index === 0}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index - 1))}
                aria-label="Subir no setlist"
              >
                ↑
              </button>
              <button
                type="button"
                className={btnSmall}
                disabled={index === items.length - 1}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index + 1))}
                aria-label="Descer no setlist"
              >
                ↓
              </button>
              <button
                type="button"
                className={btnSmall}
                onClick={() => onChange(pruned.filter((id) => id !== song.id))}
              >
                Remover
              </button>
            </li>
          ))}
        </ol>
        {items.length > 0 && (
          <button
            type="button"
            className={`${btnPrimary} mt-4`}
            onClick={() => onStart(items[0].id)}
          >
            Iniciar apresentação
          </button>
        )}
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Adicionar da biblioteca</h2>
        <ul className="space-y-2">
          {available.map((song) => (
            <li
              key={song.id}
              className="flex items-center justify-between gap-2 rounded-xl bg-black/30 p-3"
            >
              <span className="font-semibold">{song.title}</span>
              <button
                type="button"
                className={btnSmall}
                onClick={() => onChange([...pruned, song.id])}
              >
                + Adicionar
              </button>
            </li>
          ))}
          {available.length === 0 && (
            <li className="text-white/50">
              Todas as músicas já estão no setlist.
            </li>
          )}
        </ul>
      </div>
    </section>
  );
}
