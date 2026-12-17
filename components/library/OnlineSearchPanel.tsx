"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { formatDuration } from "@/lib/library";
import {
  draftSongFromOnline,
  findExistingDuplicate,
  onlineSearcher,
  previewPhrases,
  OnlineSearchError,
  ONLINE_SEARCH_LIMITS,
  type OnlineSongResult,
} from "@/lib/online-search";
import type { Song } from "@/lib/types";
import { Alert, Badge, Button, Card, CardTitle, Input } from "@/components/ui";

type PanelState =
  | { kind: "ocioso" }
  | { kind: "buscando" }
  | { kind: "resultados"; results: OnlineSongResult[] }
  | { kind: "erro"; message: string; retryAfterSec?: number };

const DEBOUNCE_MS = 800;

/**
 * Busca de música online (D32): consulta a LRCLIB direto do
 * navegador do operador, mostra prévia da letra e entrega um
 * RASCUNHO para revisão no editor — nunca salva direto na
 * biblioteca. Duplicada avisa e oferece abrir a existente.
 *
 * A busca é um atalho de cadastro, nunca parte do culto: sem
 * internet, com a fonte fora do ar ou em pausa (429), o painel diz
 * o que houve e o cadastro manual ao lado segue intacto.
 */
export function OnlineSearchPanel({
  existing,
  onReviewDraft,
  onOpenExisting,
}: {
  existing: Song[];
  /** Abre o rascunho importado no editor para revisão. */
  onReviewDraft: (draft: Song) => void;
  /** Abre a música já existente na biblioteca (duplicada). */
  onOpenExisting: (songId: string) => void;
}) {
  const [title, setTitle] = useState("");
  const [artist, setArtist] = useState("");
  const [state, setState] = useState<PanelState>({ kind: "ocioso" });
  const [previewId, setPreviewId] = useState<number | null>(null);
  const [duplicateChoice, setDuplicateChoice] = useState<{
    result: OnlineSongResult;
    existingSong: Song;
  } | null>(null);
  const [online, setOnline] = useState(true);
  const [cooldown, setCooldown] = useState(0);
  const abortRef = useRef<AbortController | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestSeq = useRef(0);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  // Contagem regressiva da pausa pedida pela fonte (429/503).
  const cooldownActive = cooldown > 0;
  useEffect(() => {
    if (!cooldownActive) return;
    const timer = setInterval(
      () => setCooldown(onlineSearcher.cooldownRemainingSec()),
      1000,
    );
    return () => clearInterval(timer);
  }, [cooldownActive]);

  useEffect(
    () => () => {
      abortRef.current?.abort();
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    [],
  );

  const runSearch = useCallback(async (queryTitle: string, queryArtist: string) => {
    if (!queryTitle.trim() && !queryArtist.trim()) {
      setState({
        kind: "erro",
        message: "Digite o nome da música e/ou do artista para buscar.",
      });
      return;
    }
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const seq = ++requestSeq.current;
    setState({ kind: "buscando" });
    setPreviewId(null);
    setDuplicateChoice(null);
    try {
      const results = await onlineSearcher.search(
        { title: queryTitle, artist: queryArtist },
        controller.signal,
      );
      if (requestSeq.current !== seq) return;
      setState({ kind: "resultados", results });
    } catch (error) {
      if (requestSeq.current !== seq) return;
      if (error instanceof OnlineSearchError) {
        if (error.kind === "cancelada") {
          setState({ kind: "ocioso" });
          return;
        }
        setCooldown(onlineSearcher.cooldownRemainingSec());
        setState({
          kind: "erro",
          message: error.message,
          retryAfterSec: error.retryAfterSec,
        });
        return;
      }
      setState({
        kind: "erro",
        message:
          "Algo deu errado na busca. Tente de novo — ou cadastre manualmente.",
      });
    }
  }, []);

  /** Digitar agenda a busca (debounce); o botão/Enter busca na hora. */
  const scheduleSearch = (nextTitle: string, nextArtist: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (nextTitle.trim().length < 3 && nextArtist.trim().length < 3) return;
    debounceRef.current = setTimeout(
      () => void runSearch(nextTitle, nextArtist),
      DEBOUNCE_MS,
    );
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    void runSearch(title, artist);
  };

  const cancelSearch = () => {
    abortRef.current?.abort();
    requestSeq.current += 1;
    setState({ kind: "ocioso" });
  };

  const importResult = (result: OnlineSongResult) => {
    const duplicate = findExistingDuplicate(result, existing);
    if (duplicate) {
      setDuplicateChoice({ result, existingSong: duplicate });
      return;
    }
    onReviewDraft(draftSongFromOnline(result));
  };

  const searching = state.kind === "buscando";
  const statusText =
    state.kind === "buscando"
      ? "Buscando na LRCLIB…"
      : state.kind === "resultados"
        ? state.results.length === 0
          ? "Nenhuma música encontrada para essa busca."
          : `${state.results.length} resultado(s) encontrado(s). Confira a prévia antes de importar.`
        : state.kind === "erro"
          ? state.message
          : "";

  return (
    <Card as="section" className="mt-6">
      <CardTitle>Buscar música online</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Busca na <strong>LRCLIB</strong> (lrclib.net), banco aberto e
        gratuito de letras — o nome da música/artista que você digitar é
        enviado para lá. Importar abre a música no editor para você
        revisar antes de salvar; nada entra na biblioteca sem a sua
        conferência. A letra pode vir com erros: confira com a versão que
        a igreja canta e respeite os direitos dos autores.
      </p>

      {!online && (
        <Alert tone="alerta" className="mb-4 text-sm">
          Sem internet neste aparelho: a busca online está indisponível,
          mas a biblioteca, o cadastro manual e o culto funcionam
          normalmente. Música já importada também funciona offline.
        </Alert>
      )}

      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Input
          label="Nome da música"
          type="search"
          placeholder="Ex.: nome do louvor"
          maxLength={ONLINE_SEARCH_LIMITS.queryChars}
          value={title}
          onChange={(event) => {
            setTitle(event.target.value);
            scheduleSearch(event.target.value, artist);
          }}
        />
        <Input
          label="Artista / ministério (opcional)"
          type="search"
          placeholder="Quem canta"
          maxLength={ONLINE_SEARCH_LIMITS.queryChars}
          value={artist}
          onChange={(event) => {
            setArtist(event.target.value);
            scheduleSearch(title, event.target.value);
          }}
        />
        <div className="flex items-end gap-2">
          <Button
            type="submit"
            variant="primary"
            loading={searching}
            disabled={cooldown > 0}
          >
            {cooldown > 0 ? `Aguarde ${cooldown}s` : "Buscar"}
          </Button>
          {searching && <Button onClick={cancelSearch}>Cancelar</Button>}
        </div>
      </form>

      <p className="mt-3 text-sm text-texto-suave" aria-live="polite">
        {statusText}
      </p>

      {state.kind === "erro" && (
        <Alert tone="alerta" className="mt-3 text-sm">
          {state.message}
          {cooldown > 0 &&
            ` A busca volta em ${cooldown}s — enquanto isso, o cadastro manual segue disponível.`}
        </Alert>
      )}

      {duplicateChoice && (
        <Alert tone="alerta" className="mt-3 text-sm">
          <span>
            “{duplicateChoice.existingSong.title}”
            {duplicateChoice.existingSong.artist
              ? ` (${duplicateChoice.existingSong.artist})`
              : ""}{" "}
            já está na biblioteca. Abrir a existente ou importar mesmo
            assim como outra música?
          </span>
          <span className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              onClick={() => {
                onOpenExisting(duplicateChoice.existingSong.id);
                setDuplicateChoice(null);
              }}
            >
              Abrir existente
            </Button>
            <Button
              size="sm"
              onClick={() => {
                onReviewDraft(draftSongFromOnline(duplicateChoice.result));
                setDuplicateChoice(null);
              }}
            >
              Importar mesmo assim
            </Button>
            <Button size="sm" onClick={() => setDuplicateChoice(null)}>
              Cancelar
            </Button>
          </span>
        </Alert>
      )}

      {state.kind === "resultados" && state.results.length > 0 && (
        <ul className="mt-4 space-y-3">
          {state.results.map((result) => {
            const duplicate = findExistingDuplicate(result, existing);
            const preview =
              previewId === result.id ? previewPhrases(result) : null;
            return (
              <li
                key={result.id}
                className="rounded-campo border border-linha/70 bg-superficie-fundo p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-display font-bold text-texto">
                      {result.title}
                      {duplicate && (
                        <Badge tone="dourado" className="ml-2 align-middle">
                          Já está na biblioteca
                        </Badge>
                      )}
                      {result.instrumental && (
                        <Badge tone="neutro" className="ml-2 align-middle">
                          Instrumental
                        </Badge>
                      )}
                    </p>
                    <p className="text-sm text-texto-suave">
                      {[
                        result.artist,
                        result.album,
                        formatDuration(result.durationSec) || undefined,
                        result.lyrics
                          ? `${previewPhrases(result, 0).total} frases`
                          : "sem letra na fonte",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    aria-expanded={previewId === result.id}
                    disabled={!result.lyrics}
                    onClick={() =>
                      setPreviewId(previewId === result.id ? null : result.id)
                    }
                  >
                    {previewId === result.id ? "Fechar prévia" : "Ver prévia da letra"}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={!result.lyrics}
                    onClick={() => importResult(result)}
                  >
                    Importar para revisar
                  </Button>
                </div>

                {preview && (
                  <div className="mt-3 border-t border-linha/70 pt-3">
                    <p className="mb-2 text-sm font-semibold text-texto">
                      Prévia — primeiras frases, como vão para o editor
                    </p>
                    <ol className="space-y-1 text-sm text-texto-secundario">
                      {preview.phrases.map((phrase) => (
                        <li key={phrase.id}>
                          {phrase.section && (
                            <span className="mr-2 font-semibold text-dourado">
                              [{phrase.section}]
                            </span>
                          )}
                          {phrase.text}
                        </li>
                      ))}
                    </ol>
                    {preview.total > preview.phrases.length && (
                      <p className="mt-2 text-sm text-texto-suave">
                        …e mais {preview.total - preview.phrases.length}{" "}
                        frase(s) no editor.
                      </p>
                    )}
                    {result.lyricsTruncated && (
                      <p className="mt-2 text-sm text-alerta-texto">
                        A letra da fonte é muito longa e foi cortada no
                        limite do app — confira o final na revisão.
                      </p>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {state.kind === "resultados" && state.results.length === 0 && (
        <p className="mt-3 text-sm text-texto-suave">
          Nada encontrado. Confira a grafia, tente só parte do nome ou só
          o artista — nem toda música está na LRCLIB. O cadastro manual
          continua ao lado, colando a letra.
        </p>
      )}
    </Card>
  );
}
