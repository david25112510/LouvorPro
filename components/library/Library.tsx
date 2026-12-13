"use client";

import { useState } from "react";
import { moveItem, newId, parseLyrics } from "@/lib/lyrics";
import type { Phrase, Song } from "@/lib/types";
import { btnPrimary, btnSmall, input } from "@/components/ui/styles";

/** Biblioteca de músicas: cadastro colando a letra, busca e edição de frases. */
export function Library({
  songs,
  onChange,
  onAddToSetlist,
  setlist,
}: {
  songs: Song[];
  onChange: (songs: Song[]) => void;
  onAddToSetlist: (id: string) => void;
  setlist: string[];
}) {
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const filtered = songs.filter((song) => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return (
      song.title.toLowerCase().includes(term) ||
      (song.artist ?? "").toLowerCase().includes(term) ||
      song.phrases.some((phrase) => phrase.text.toLowerCase().includes(term))
    );
  });

  const create = () => {
    const phrases = parseLyrics(lyrics);
    if (!title.trim() || phrases.length === 0) return;
    const now = new Date().toISOString();
    onChange([
      ...songs,
      {
        id: newId("musica"),
        title: title.trim(),
        artist: artist.trim() || undefined,
        phrases,
        createdAt: now,
        updatedAt: now,
      },
    ]);
    setTitle("");
    setArtist("");
    setLyrics("");
  };

  const updateSong = (song: Song) =>
    onChange(
      songs.map((item) =>
        item.id === song.id
          ? { ...song, updatedAt: new Date().toISOString() }
          : item,
      ),
    );

  return (
    <section className="grid gap-6 lg:grid-cols-2">
      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-1 text-lg font-bold">Nova música</h2>
        <p className="mb-4 text-sm text-white/50">
          Cole a letra: cada linha vira uma frase na tela. Use [Verso], [Refrão]
          para marcar as seções.
        </p>
        <div className="space-y-3">
          <input
            className={input}
            placeholder="Título da música"
            maxLength={500}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <input
            className={input}
            placeholder="Artista / ministério (opcional)"
            maxLength={500}
            value={artist}
            onChange={(event) => setArtist(event.target.value)}
          />
          <textarea
            className={`${input} min-h-56`}
            placeholder={"[Verso]\nPrimeira frase da letra\nSegunda frase da letra\n[Refrão]\nFrase do refrão"}
            value={lyrics}
            onChange={(event) => setLyrics(event.target.value)}
          />
          <button
            type="button"
            className={btnPrimary}
            onClick={create}
            disabled={!title.trim() || parseLyrics(lyrics).length === 0}
          >
            Salvar música
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="mb-4 text-lg font-bold">Biblioteca ({songs.length})</h2>
        <input
          className={`${input} mb-4`}
          placeholder="Buscar por título ou trecho da letra…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="space-y-3">
          {filtered.map((song) => (
            <li key={song.id} className="rounded-xl bg-black/30 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-bold">{song.title}</p>
                  <p className="text-sm text-white/50">
                    {song.artist ? `${song.artist} · ` : ""}
                    {song.phrases.length} frases
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={btnSmall}
                    disabled={setlist.includes(song.id)}
                    onClick={() => onAddToSetlist(song.id)}
                  >
                    {setlist.includes(song.id) ? "No setlist" : "+ Setlist"}
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() =>
                      setEditingId(editingId === song.id ? null : song.id)
                    }
                  >
                    {editingId === song.id ? "Fechar" : "Editar frases"}
                  </button>
                  <button
                    type="button"
                    className={btnSmall}
                    onClick={() => {
                      if (window.confirm(`Excluir "${song.title}"?`)) {
                        onChange(songs.filter((item) => item.id !== song.id));
                      }
                    }}
                  >
                    Excluir
                  </button>
                </div>
              </div>
              {editingId === song.id && (
                <PhraseEditor song={song} onChange={updateSong} />
              )}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="text-white/50">Nenhuma música encontrada.</li>
          )}
        </ul>
      </div>
    </section>
  );
}

function PhraseEditor({
  song,
  onChange,
}: {
  song: Song;
  onChange: (song: Song) => void;
}) {
  const setPhrases = (phrases: Phrase[]) => onChange({ ...song, phrases });

  return (
    <div className="mt-4 space-y-2">
      {song.phrases.map((phrase, index) => (
        <div key={phrase.id} className="flex items-center gap-2">
          <span className="w-16 shrink-0 text-xs font-bold tracking-wider text-white/40 uppercase">
            {phrase.section ?? ""}
          </span>
          <input
            className="min-w-0 flex-1 rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-white outline-none focus:border-amber-400"
            maxLength={2000}
            value={phrase.text}
            onChange={(event) =>
              setPhrases(
                song.phrases.map((item) =>
                  item.id === phrase.id
                    ? { ...item, text: event.target.value }
                    : item,
                ),
              )
            }
          />
          <button
            type="button"
            className={btnSmall}
            disabled={index === 0}
            onClick={() => setPhrases(moveItem(song.phrases, index, index - 1))}
            aria-label="Mover frase para cima"
          >
            ↑
          </button>
          <button
            type="button"
            className={btnSmall}
            disabled={index === song.phrases.length - 1}
            onClick={() => setPhrases(moveItem(song.phrases, index, index + 1))}
            aria-label="Mover frase para baixo"
          >
            ↓
          </button>
          <button
            type="button"
            className={btnSmall}
            onClick={() =>
              setPhrases(song.phrases.filter((item) => item.id !== phrase.id))
            }
            aria-label="Excluir frase"
          >
            ✕
          </button>
        </div>
      ))}
      <button
        type="button"
        className={btnSmall}
        onClick={() =>
          setPhrases([
            ...song.phrases,
            { id: newId("frase"), text: "Nova frase" },
          ])
        }
      >
        + Adicionar frase
      </button>
    </div>
  );
}
