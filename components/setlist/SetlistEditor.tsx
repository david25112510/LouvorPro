"use client";

import { isActiveSong } from "@/lib/library";
import { pruneSetlist, reorderSetlist } from "@/lib/setlist";
import type { Song } from "@/lib/types";
import { Button, Card, CardTitle, EmptyState } from "@/components/ui";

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
  const available = songs.filter(
    (song) => isActiveSong(song) && !pruned.includes(song.id),
  );

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardTitle className="mb-4">Ordem do culto</CardTitle>
        {items.length === 0 && (
          <EmptyState
            title="Setlist vazio"
            description="Adicione músicas ao lado — sem setlist, o operador usa a biblioteca inteira."
          />
        )}
        <ol className="space-y-2">
          {items.map((song, index) => (
            <li
              key={song.id}
              className="flex items-center gap-2 rounded-campo border border-linha/70 bg-superficie-fundo p-3 transition duration-200 ease-suave hover:border-linha-forte"
            >
              <span className="font-display w-8 shrink-0 text-center text-lg font-black text-dourado">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-texto">{song.title}</span>
                <span className="text-sm text-texto-suave">
                  {song.phrases.length} frases
                  {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""}
                  {song.bpm ? ` · ${song.bpm} BPM` : ""}
                </span>
              </span>
              <Button
                size="sm"
                disabled={index === 0}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index - 1))}
                aria-label="Subir no setlist"
              >
                ↑
              </Button>
              <Button
                size="sm"
                disabled={index === items.length - 1}
                onClick={() => onChange(reorderSetlist(setlist, songs, index, index + 1))}
                aria-label="Descer no setlist"
              >
                ↓
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => onChange(pruned.filter((id) => id !== song.id))}
              >
                Remover
              </Button>
            </li>
          ))}
        </ol>
        {items.length > 0 && (
          <Button
            variant="primary"
            size="lg"
            className="mt-4"
            onClick={() => onStart(items[0].id)}
          >
            Iniciar apresentação
          </Button>
        )}
      </Card>

      <Card>
        <CardTitle className="mb-4">Adicionar da biblioteca</CardTitle>
        <ul className="space-y-2">
          {available.map((song) => (
            <li
              key={song.id}
              className="flex items-center justify-between gap-2 rounded-campo border border-linha/70 bg-superficie-fundo p-3 transition duration-200 ease-suave hover:border-linha-forte"
            >
              <span className="font-semibold text-texto">
                {song.favorite ? "★ " : ""}
                {song.title}
                {song.musicalKey ? (
                  <span className="font-normal text-texto-suave">
                    {" "}
                    · Tom {song.musicalKey}
                  </span>
                ) : null}
              </span>
              <Button
                size="sm"
                onClick={() => onChange([...pruned, song.id])}
              >
                + Adicionar
              </Button>
            </li>
          ))}
          {available.length === 0 && (
            <li>
              <EmptyState
                title="Tudo no setlist"
                description="Todas as músicas da biblioteca já estão na ordem do culto."
              />
            </li>
          )}
        </ul>
      </Card>
    </section>
  );
}
