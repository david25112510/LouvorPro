"use client";

import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  archiveSong,
  createSong,
  duplicateSong,
  emptyTrash,
  filterSongs,
  formatDuration,
  isActiveSong,
  libraryFacets,
  parseCommaList,
  restoreSong,
  toggleFavorite,
  trashDaysLeft,
  trashSong,
  TRASH_RETENTION_DAYS,
  type LibrarySort,
  type LibraryView,
} from "@/lib/library";
import { parseLyrics } from "@/lib/lyrics";
import {
  libraryFileName,
  libraryToText,
  serializeSongFile,
  songFileName,
  songToText,
} from "@/lib/song-io";
import { lazyPanel } from "@/components/LazyPanel";
import { LIST_PAGE_SIZE, visibleSlice } from "@/lib/performance";
import type { ThemeMediaMap } from "@/lib/repository";
import type { Settings, Song } from "@/lib/types";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { downloadTextFile } from "./download";
const ThemeStudio = lazyPanel(
  () => import("@/components/themes/ThemeStudio").then((m) => ({ default: m.ThemeStudio })),
  "o estúdio de temas",
);
const ImportPanel = lazyPanel(
  () => import("./ImportPanel").then((m) => ({ default: m.ImportPanel })),
  "a importação de músicas",
);
const OnlineSearchPanel = lazyPanel(
  () => import("./OnlineSearchPanel").then((m) => ({ default: m.OnlineSearchPanel })),
  "a busca de música online",
);
const SongEditor = lazyPanel(
  () => import("./SongEditor").then((m) => ({ default: m.SongEditor })),
  "o editor da música",
);

const VIEWS: { value: LibraryView; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "favoritas", label: "Favoritas" },
  { value: "recentes", label: "Recentes" },
  { value: "mais-utilizadas", label: "Mais utilizadas" },
  { value: "arquivadas", label: "Arquivadas" },
  { value: "lixeira", label: "Lixeira" },
];

const SORTS: { value: LibrarySort; label: string }[] = [
  { value: "titulo", label: "Título (A–Z)" },
  { value: "mais-utilizadas", label: "Mais utilizadas" },
  { value: "ultima-utilizacao", label: "Última utilização" },
  { value: "atualizadas", label: "Atualizadas por último" },
  { value: "criacao", label: "Criadas por último" },
];

/**
 * Biblioteca profissional de louvores (Fase 5): cadastro colando a
 * letra, busca instantânea sem acento, filtros combináveis,
 * favoritos, duplicar, arquivar, lixeira com restauração, editor
 * completo, importação com prévia e exportação JSON/texto.
 */
export function Library({
  songs,
  onChange,
  onAddToSetlist,
  setlist,
  settings,
  setSettings,
  themeMedia,
  onThemeMediaChange,
  onBeforeDestructive,
}: {
  songs: Song[];
  onChange: (songs: Song[]) => void;
  onAddToSetlist: (id: string) => void;
  setlist: string[];
  /** Fase 8: temas personalizados e acesso ao estúdio pela biblioteca. */
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  themeMedia: ThemeMediaMap;
  onThemeMediaChange: () => void;
  /**
   * Fase 19: cria ponto de restauração antes de exclusão definitiva
   * (esvaziar lixeira); false = operador desistiu sem rede local.
   */
  onBeforeDestructive?: () => boolean;
}) {
  const [studioOpen, setStudioOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<LibraryView>("todas");
  const [sort, setSort] = useState<LibrarySort>("titulo");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const [musicalKey, setMusicalKey] = useState("");
  const [language, setLanguage] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  // Fase 18: renderização incremental da lista (biblioteca grande).
  const [visibleCount, setVisibleCount] = useState(LIST_PAGE_SIZE);
  const [feedback, setFeedback] = useState<string | null>(null);
  // D32: rascunho importado da busca online, aguardando revisão no
  // editor — só entra na biblioteca quando o operador salva.
  const [reviewDraft, setReviewDraft] = useState<Song | null>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (reviewDraft) {
      reviewHeadingRef.current?.focus();
      reviewHeadingRef.current?.scrollIntoView({ block: "center" });
    }
  }, [reviewDraft]);

  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [lyrics, setLyrics] = useState("");
  const [newKey, setNewKey] = useState("");
  const [newTags, setNewTags] = useState("");
  const [newCategories, setNewCategories] = useState("");

  const facets = useMemo(() => libraryFacets(songs), [songs]);
  const filtered = useMemo(
    () =>
      filterSongs(songs, {
        query: search,
        view,
        sort,
        category: category || undefined,
        tag: tag || undefined,
        musicalKey: musicalKey || undefined,
        language: language || undefined,
      }),
    [category, language, musicalKey, search, songs, sort, tag, view],
  );
  // Mudou filtro/busca: volta ao primeiro lote (ajuste durante a
  // renderização, mesmo padrão do useLiveProjection).
  const filterKey = [search, view, sort, category, tag, musicalKey, language].join("|");
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (lastFilterKey !== filterKey) {
    setLastFilterKey(filterKey);
    setVisibleCount(LIST_PAGE_SIZE);
  }
  const page = visibleSlice(filtered, visibleCount);
  const activeCount = songs.filter(isActiveSong).length;
  const trashCount = songs.filter((song) => song.deletedAt).length;

  const replace = (next: Song) =>
    onChange(songs.map((song) => (song.id === next.id ? next : song)));

  const create = () => {
    const phrases = parseLyrics(lyrics);
    if (!title.trim() || phrases.length === 0) return;
    onChange([
      ...songs,
      createSong({
        title: title.trim(),
        artist: artist.trim() || undefined,
        musicalKey: newKey.trim() || undefined,
        tags: parseCommaList(newTags),
        categories: parseCommaList(newCategories),
        phrases,
      }),
    ]);
    setTitle("");
    setArtist("");
    setLyrics("");
    setNewKey("");
    setNewTags("");
    setNewCategories("");
    setFeedback(`"${title.trim()}" entrou na biblioteca.`);
  };

  const exportLibrary = (format: "json" | "txt") => {
    const exportable = songs.filter((song) => !song.deletedAt);
    const ok = downloadTextFile(
      libraryFileName(format),
      format === "json"
        ? serializeSongFile(exportable, "biblioteca")
        : libraryToText(exportable),
      format === "json" ? "application/json" : "text/plain",
    );
    setFeedback(
      ok
        ? `Biblioteca exportada (${exportable.length} música(s), sem a lixeira).`
        : "Não consegui gerar o arquivo neste navegador.",
    );
  };

  const exportSong = (song: Song, format: "json" | "txt") => {
    const ok = downloadTextFile(
      songFileName(song, format),
      format === "json"
        ? serializeSongFile([song], "musica")
        : songToText(song),
      format === "json" ? "application/json" : "text/plain",
    );
    setFeedback(
      ok
        ? `"${song.title}" exportada em ${format.toUpperCase()}.`
        : "Não consegui gerar o arquivo neste navegador.",
    );
  };

  const facetSelect = (
    label: string,
    value: string,
    onSelect: (value: string) => void,
    options: string[],
  ) =>
    options.length > 0 ? (
      <Select
        label={label}
        value={value}
        onChange={(event) => onSelect(event.target.value)}
      >
        <option value="">Todas</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </Select>
    ) : null;

  return (
    <>
      <section className="grid items-start gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle>Nova música</CardTitle>
          <p className="mt-1 mb-4 text-sm text-texto-suave">
            Cole a letra: cada linha vira uma frase na tela. Use [Verso],
            [Pré-refrão], [Refrão], [Ponte] para marcar as seções. Os
            demais dados (compositores, tom, CCLI…) você completa depois
            em Editar.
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
              label="Intérprete / ministério (opcional)"
              placeholder="Quem canta"
              maxLength={500}
              value={artist}
              onChange={(event) => setArtist(event.target.value)}
            />
            <div className="grid gap-3 sm:grid-cols-3">
              <Input
                label="Tom (opcional)"
                placeholder="G"
                maxLength={20}
                value={newKey}
                onChange={(event) => setNewKey(event.target.value)}
              />
              <Input
                label="Etiquetas"
                placeholder="ceia, batismo"
                value={newTags}
                onChange={(event) => setNewTags(event.target.value)}
              />
              <Input
                label="Categorias"
                placeholder="Adoração"
                value={newCategories}
                onChange={(event) => setNewCategories(event.target.value)}
              />
            </div>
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
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <CardTitle>Biblioteca ({activeCount})</CardTitle>
            <span className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => exportLibrary("json")}>
                Exportar JSON
              </Button>
              <Button size="sm" onClick={() => exportLibrary("txt")}>
                Exportar texto
              </Button>
            </span>
          </div>

          <div
            className="mb-3 flex flex-wrap gap-2"
            role="group"
            aria-label="Visões da biblioteca"
          >
            {VIEWS.map((item) => (
              <Button
                key={item.value}
                size="sm"
                variant={view === item.value ? "primary" : "secondary"}
                aria-pressed={view === item.value}
                onClick={() => setView(item.value)}
              >
                {item.label}
                {item.value === "lixeira" && trashCount > 0
                  ? ` (${trashCount})`
                  : ""}
              </Button>
            ))}
          </div>

          <Input
            label="Buscar na biblioteca"
            labelHidden
            wrapperClassName="mb-3"
            type="search"
            placeholder="Buscar por título, trecho, autor, etiqueta… (sem acento também)"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            {facetSelect("Categoria", category, setCategory, facets.categories)}
            {facetSelect("Etiqueta", tag, setTag, facets.tags)}
            {facetSelect("Tom", musicalKey, setMusicalKey, facets.musicalKeys)}
            {facetSelect("Idioma", language, setLanguage, facets.languages)}
            <Select
              label="Ordenar por"
              value={sort}
              onChange={(event) => setSort(event.target.value as LibrarySort)}
            >
              {SORTS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </div>

          {view === "lixeira" && trashCount > 0 && (
            <Alert tone="alerta" className="mb-4 text-sm">
              <span>
                A lixeira guarda as excluídas por {TRASH_RETENTION_DAYS} dias
                (prazo de referência). Restaurar devolve a música;
                esvaziar apaga de vez, sem volta.
              </span>
              <Button
                size="sm"
                variant="danger"
                className="ml-3"
                onClick={() => {
                  if (
                    window.confirm(
                      `Esvaziar a lixeira? ${trashCount} música(s) serão apagadas definitivamente. Um ponto de restauração local guarda o estado atual antes.`,
                    ) &&
                    (onBeforeDestructive?.() ?? true)
                  ) {
                    onChange(emptyTrash(songs));
                    setFeedback(
                      "Lixeira esvaziada. Se foi engano, restaure o ponto de restauração no painel de backup.",
                    );
                  }
                }}
              >
                Esvaziar lixeira
              </Button>
            </Alert>
          )}

          <p className="mb-3 text-sm text-texto-suave" aria-live="polite">
            {filtered.length === 0
              ? "Nenhuma música neste filtro."
              : `${filtered.length} música(s)${page.remaining > 0 ? ` — mostrando ${page.visible.length}` : ""}.`}
          </p>
          <ul className="space-y-3">
            {page.visible.map((song) => (
              <li
                key={song.id}
                id={`musica-${song.id}`}
                className="rounded-campo border border-linha/70 bg-superficie-fundo p-4 transition duration-200 ease-suave hover:border-linha-forte"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display font-bold text-texto">
                      {song.favorite && (
                        <span aria-label="Favorita" title="Favorita">
                          ★{" "}
                        </span>
                      )}
                      {song.title}
                      {setlist.includes(song.id) && (
                        <Badge tone="dourado" className="ml-2 align-middle">
                          No culto
                        </Badge>
                      )}
                      {song.archived && !song.deletedAt && (
                        <Badge tone="neutro" className="ml-2 align-middle">
                          Arquivada
                        </Badge>
                      )}
                    </p>
                    <p className="text-sm text-texto-suave">
                      {[
                        song.artist,
                        song.composers.length
                          ? song.composers.join(", ")
                          : undefined,
                        song.musicalKey ? `Tom ${song.musicalKey}` : undefined,
                        song.bpm ? `${song.bpm} BPM` : undefined,
                        formatDuration(song.durationSec) || undefined,
                        `${song.phrases.length} frases`,
                        song.useCount > 0
                          ? `${song.useCount}× projetada`
                          : undefined,
                        song.lastUsedAt
                          ? `última em ${new Date(song.lastUsedAt).toLocaleDateString("pt-BR")}`
                          : undefined,
                        song.deletedAt
                          ? `na lixeira (restam ${trashDaysLeft(song)} dias)`
                          : undefined,
                        song.lyricsSource
                          ? `Fonte: ${song.lyricsSource}`
                          : undefined,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {(song.categories.length > 0 || song.tags.length > 0) && (
                      <p className="mt-1.5 flex flex-wrap gap-1.5">
                        {song.categories.map((item) => (
                          <Badge key={`c-${item}`} tone="info">
                            {item}
                          </Badge>
                        ))}
                        {song.tags.map((item) => (
                          <Badge key={`t-${item}`} tone="neutro">
                            {item}
                          </Badge>
                        ))}
                      </p>
                    )}
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {song.deletedAt ? (
                    <>
                      <Button
                        size="sm"
                        variant="primary"
                        onClick={() => replace(restoreSong(song))}
                      >
                        Restaurar
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Apagar "${song.title}" definitivamente? Não tem volta.`,
                            )
                          ) {
                            onChange(
                              songs.filter((item) => item.id !== song.id),
                            );
                          }
                        }}
                      >
                        Apagar de vez
                      </Button>
                    </>
                  ) : (
                    <>
                      {isActiveSong(song) && (
                        <Button
                          size="sm"
                          disabled={setlist.includes(song.id)}
                          onClick={() => onAddToSetlist(song.id)}
                        >
                          {setlist.includes(song.id) ? "No culto" : "+ Culto"}
                        </Button>
                      )}
                      <Button
                        size="sm"
                        aria-pressed={song.favorite}
                        onClick={() => replace(toggleFavorite(song))}
                      >
                        {song.favorite ? "★ Favorita" : "☆ Favoritar"}
                      </Button>
                      <Button
                        size="sm"
                        aria-expanded={editingId === song.id}
                        onClick={() =>
                          setEditingId(editingId === song.id ? null : song.id)
                        }
                      >
                        {editingId === song.id ? "Fechar" : "Editar"}
                      </Button>
                      <Button
                        size="sm"
                        onClick={() => {
                          const copy = duplicateSong(song);
                          onChange([...songs, copy]);
                          setFeedback(`Cópia criada: "${copy.title}".`);
                        }}
                      >
                        Duplicar
                      </Button>
                      <Button
                        size="sm"
                        onClick={() =>
                          replace(archiveSong(song, !song.archived))
                        }
                      >
                        {song.archived ? "Desarquivar" : "Arquivar"}
                      </Button>
                      <Button size="sm" onClick={() => exportSong(song, "json")}>
                        JSON
                      </Button>
                      <Button size="sm" onClick={() => exportSong(song, "txt")}>
                        Texto
                      </Button>
                      <Button
                        size="sm"
                        variant="danger"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Mover "${song.title}" para a lixeira? Dá para restaurar depois.`,
                            )
                          ) {
                            replace(trashSong(song));
                            if (editingId === song.id) setEditingId(null);
                          }
                        }}
                      >
                        Excluir
                      </Button>
                    </>
                  )}
                </div>

                {editingId === song.id && !song.deletedAt && (
                  <SongEditor
                    key={`${song.id}-${song.updatedAt}`}
                    song={song}
                    customThemes={settings.customThemes}
                    onSave={(next) => {
                      replace(next);
                      setEditingId(null);
                      setFeedback(`"${next.title}" salva.`);
                    }}
                    onCancel={() => setEditingId(null)}
                  />
                )}
              </li>
            ))}
            {filtered.length === 0 && (
              <li>
                <EmptyState
                  title="Nenhuma música aqui"
                  description={
                    view === "lixeira"
                      ? "A lixeira está vazia."
                      : view === "arquivadas"
                        ? "Nenhuma música arquivada."
                        : search.trim() || category || tag || musicalKey || language
                          ? "Tente outro termo ou limpe os filtros."
                          : "Cadastre a primeira música colando a letra ao lado."
                  }
                />
              </li>
            )}
          </ul>
          {page.remaining > 0 && (
            <Button
              className="mt-4"
              onClick={() =>
                setVisibleCount((current) => current + LIST_PAGE_SIZE)
              }
            >
              Mostrar mais músicas ({page.remaining} restantes)
            </Button>
          )}
        </Card>
      </section>

      <OnlineSearchPanel
        existing={songs}
        onReviewDraft={(draft) => {
          setFeedback(null);
          setReviewDraft(draft);
        }}
        onOpenExisting={(songId) => {
          setView("todas");
          setSearch("");
          setCategory("");
          setTag("");
          setMusicalKey("");
          setLanguage("");
          setEditingId(songId);
          requestAnimationFrame(() =>
            document
              .getElementById(`musica-${songId}`)
              ?.scrollIntoView({ block: "center" }),
          );
        }}
      />

      {reviewDraft && (
        <Card as="section" className="mt-6">
          <h3
            ref={reviewHeadingRef}
            tabIndex={-1}
            className="font-display text-lg font-bold text-texto outline-none"
          >
            Revisar música importada
          </h3>
          <p className="mt-1 text-sm leading-relaxed text-texto-suave">
            “{reviewDraft.title}” veio da busca online e ainda{" "}
            <strong>não está na biblioteca</strong>. Confira título,
            artista e cada frase da letra (a fonte pode ter erros),
            complete tom/compositores se souber e salve. Cancelar descarta
            a importação sem gravar nada.
          </p>
          <SongEditor
            key={reviewDraft.id}
            song={reviewDraft}
            customThemes={settings.customThemes}
            onSave={(next) => {
              onChange([...songs, next]);
              setReviewDraft(null);
              setFeedback(`"${next.title}" entrou na biblioteca.`);
            }}
            onCancel={() => {
              setReviewDraft(null);
              setFeedback("Importação cancelada — nada foi gravado.");
            }}
          />
        </Card>
      )}

      <Card as="section" className="mt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Temas do telão</CardTitle>
            <p className="mt-1 text-sm text-texto-suave">
              {settings.customThemes.filter((theme) => !theme.builtinOverride).length} tema(s) da igreja além dos
              temas de fábrica, que também são editáveis. Cada música pode ter tema próprio em Editar.
            </p>
          </div>
          <Button
            aria-expanded={studioOpen}
            onClick={() => setStudioOpen((open) => !open)}
          >
            {studioOpen ? "Fechar estúdio de temas" : "Abrir estúdio de temas"}
          </Button>
        </div>
        {studioOpen && (
          <div className="mt-5 border-t border-linha pt-5">
            <ThemeStudio
              settings={settings}
              setSettings={setSettings}
              themeMedia={themeMedia}
              onThemeMediaChange={onThemeMediaChange}
            />
          </div>
        )}
      </Card>

      <ImportPanel
        existing={songs}
        onImport={(imported) => {
          if (imported.length > 0) onChange([...songs, ...imported]);
        }}
      />

      {feedback && (
        <Alert
          tone="sucesso"
          className="mt-4"
          onDismiss={() => setFeedback(null)}
        >
          {feedback}
        </Alert>
      )}
    </>
  );
}
