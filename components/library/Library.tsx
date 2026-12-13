"use client";

import { useState } from "react";
import { moveItem, newId, parseLyrics } from "@/lib/lyrics";
import type { Phrase, Song } from "@/lib/types";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Input,
  Textarea,
} from "@/components/ui";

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
      <Card>
        <CardTitle>Nova música</CardTitle>
        <p className="mt-1 mb-4 text-sm text-texto-suave">
          Cole a letra: cada linha vira uma frase na tela. Use [Verso], [Refrão]
          para marcar as seções.
        </p>
        <div className="space-y-3">
          <Input
            label="Título da música"
            placeholder="Ex.: Nome do louvor"
            maxLength={500}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
          <Input
            label="Artista / ministério (opcional)"
            placeholder="Quem canta ou compôs"
            maxLength={500}
            value={artist}
            onChange={(event) => setArtist(event.target.value)}
          />
          <Textarea
            label="Letra"
            className="min-h-56"
            placeholder={"[Verso]\nPrimeira frase da letra\nSegunda frase da letra\n[Refrão]\nFrase do refrão"}
            value={lyrics}
            onChange={(event) => setLyrics(event.target.value)}
          />
          <Button
            variant="primary"
            onClick={create}
            disabled={!title.trim() || parseLyrics(lyrics).length === 0}
          >
            Salvar música
          </Button>
        </div>
      </Card>

      <Card>
        <CardTitle className="mb-4">Biblioteca ({songs.length})</CardTitle>
        <Input
          label="Buscar na biblioteca"
          labelHidden
          wrapperClassName="mb-4"
          type="search"
          placeholder="Buscar por título ou trecho da letra…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <ul className="space-y-3">
          {filtered.map((song) => (
            <li
              key={song.id}
              className="rounded-campo border border-linha/70 bg-superficie-fundo p-4 transition duration-200 ease-suave hover:border-linha-forte"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-display font-bold text-texto">
                    {song.title}
                    {setlist.includes(song.id) && (
                      <Badge tone="dourado" className="ml-2 align-middle">
                        No setlist
                      </Badge>
                    )}
                  </p>
                  <p className="text-sm text-texto-suave">
                    {song.artist ? `${song.artist} · ` : ""}
                    {song.phrases.length} frases
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    disabled={setlist.includes(song.id)}
                    onClick={() => onAddToSetlist(song.id)}
                  >
                    {setlist.includes(song.id) ? "No setlist" : "+ Setlist"}
                  </Button>
                  <Button
                    size="sm"
                    aria-expanded={editingId === song.id}
                    onClick={() =>
                      setEditingId(editingId === song.id ? null : song.id)
                    }
                  >
                    {editingId === song.id ? "Fechar" : "Editar frases"}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      if (window.confirm(`Excluir "${song.title}"?`)) {
                        onChange(songs.filter((item) => item.id !== song.id));
                      }
                    }}
                  >
                    Excluir
                  </Button>
                </div>
              </div>
              {editingId === song.id && (
                <PhraseEditor song={song} onChange={updateSong} />
              )}
            </li>
          ))}
          {filtered.length === 0 && (
            <li>
              <EmptyState
                title="Nenhuma música encontrada"
                description={
                  search.trim()
                    ? "Tente outro trecho do título ou da letra."
                    : "Cadastre a primeira música colando a letra ao lado."
                }
              />
            </li>
          )}
        </ul>
      </Card>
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
          <span className="w-16 shrink-0 text-xs font-bold tracking-wider text-texto-suave uppercase">
            {phrase.section ?? ""}
          </span>
          <input
            aria-label={`Frase ${index + 1}`}
            className="min-w-0 flex-1 rounded-campo border border-linha bg-superficie-fundo px-3 py-2 text-texto transition duration-200 ease-suave outline-none hover:border-linha-forte focus:border-dourado focus:ring-2 focus:ring-dourado/30"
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
          <Button
            size="sm"
            disabled={index === 0}
            onClick={() => setPhrases(moveItem(song.phrases, index, index - 1))}
            aria-label="Mover frase para cima"
          >
            ↑
          </Button>
          <Button
            size="sm"
            disabled={index === song.phrases.length - 1}
            onClick={() => setPhrases(moveItem(song.phrases, index, index + 1))}
            aria-label="Mover frase para baixo"
          >
            ↓
          </Button>
          <Button
            size="sm"
            variant="danger"
            onClick={() =>
              setPhrases(song.phrases.filter((item) => item.id !== phrase.id))
            }
            aria-label="Excluir frase"
          >
            ✕
          </Button>
        </div>
      ))}
      <Button
        size="sm"
        onClick={() =>
          setPhrases([
            ...song.phrases,
            { id: newId("frase"), text: "Nova frase" },
          ])
        }
      >
        + Adicionar frase
      </Button>
    </div>
  );
}
