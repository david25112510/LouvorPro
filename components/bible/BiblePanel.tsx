"use client";

import { useMemo, useRef, useState } from "react";
import {
  BIBLE_BOOKS,
  bookByCode,
  highlightSegments,
  type BibleReference,
} from "@/lib/bible";
import {
  addBookmark,
  addToBibleList,
  isFavorite,
  noteForReference,
  toggleFavorite,
  upsertNote,
} from "@/lib/bible-library";
import type { UseBible } from "@/hooks/useBible";
import { lazyPanel } from "@/components/LazyPanel";

const BibleLibrary = lazyPanel(
  () => import("./BibleLibrary").then((m) => ({ default: m.BibleLibrary })),
  "a biblioteca da Bíblia",
);
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Select,
  Tabs,
  Textarea,
} from "@/components/ui";

type SearchMode = "referencia" | "palavra";

/**
 * Painel da Bíblia no operador (Fase 10): busca por referência (com
 * listas e trechos entre capítulos) ou palavra-chave tolerante a
 * acentos, capítulo navegável, prévia com comparação de traduções,
 * projeção em blocos/versículo/leitura responsiva e a biblioteca
 * pessoal (favoritos, histórico, listas, traduções, versículo do dia).
 * Atalho B ou Ctrl+K foca a busca rápida.
 */
export function BiblePanel({
  bible,
  inputRef,
  onProject,
  onBackToSong,
  onAddToPlan,
  operatorMode = "direct",
  bibleLive = false,
}: {
  bible: Omit<UseBible, "inputRef">;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onProject: () => void;
  onBackToSong: () => void;
  /** Adiciona a referência ao plano do culto ativo. */
  onAddToPlan: (referenceLabel: string) => void;
  operatorMode?: "direct" | "preview";
  bibleLive?: boolean;
}) {
  const { settings, passage, comparePassage, chapterPassage } = bible;
  const [mode, setMode] = useState<SearchMode>("referencia");
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [showContext, setShowContext] = useState(false);
  const [activeState, setActiveState] = useState({ query: "", index: 0 });
  const activeResult =
    activeState.query === bible.keywordQuery ? activeState.index : 0;
  const setActiveResult = (index: number) =>
    setActiveState({ query: bible.keywordQuery, index });
  const resultRefs = useRef<(HTMLLIElement | null)[]>([]);
  const [bookCode, setBookCode] = useState("jo");
  const [chapter, setChapter] = useState(3);
  const [noteState, setNoteState] = useState({ label: "", text: "" });
  const [listId, setListId] = useState("");

  const book = bookByCode(bookCode);
  const singleRef: BibleReference | null =
    passage && passage.references.length === 1 ? passage.reference : null;
  const favorite = singleRef ? isFavorite(settings, singleRef) : false;
  const savedNote = singleRef ? noteForReference(settings, singleRef) : undefined;

  const noteDraft =
    noteState.label === (passage?.label ?? "")
      ? noteState.text
      : (savedNote?.text ?? "");
  const setNoteDraft = (text: string) =>
    setNoteState({ label: passage?.label ?? "", text });

  const run = async (action: () => Promise<string | null>) => {
    setLoading(true);
    try {
      setError(await action());
    } finally {
      setLoading(false);
    }
  };

  const submitSearch = () => {
    const value = query.trim();
    if (!value) return;
    if (mode === "palavra") {
      void run(() => bible.searchKeyword(value));
    } else {
      void run(() => bible.search(value));
    }
  };

  const openLabel = (label: string, project = false) => {
    setQuery(label);
    void run(() =>
      project ? bible.projectReference(label) : bible.search(label),
    );
    if (project) onProject();
  };

  const currentPageVerses = useMemo(
    () => new Set((bible.pages[bible.page] ?? []).map((verse) => `${verse.chapter ?? ""}:${verse.number}:${verse.referenceLabel ?? ""}`)),
    [bible.pages, bible.page],
  );

  const onResultsKeyDown = (event: React.KeyboardEvent) => {
    const total = bible.keywordResults.length;
    if (total === 0) return;
    let next: number | null = null;
    if (event.key === "ArrowDown") next = Math.min(total - 1, activeResult + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, activeResult - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = total - 1;
    else if (event.key === "Enter") {
      event.preventDefault();
      const result = bible.keywordResults[activeResult];
      if (result) openLabel(result.label, event.shiftKey);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setActiveResult(next);
    resultRefs.current[next]?.focus();
  };

  return (
    <Card className="mt-4">
      <CardTitle>Bíblia na tela</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Referência como falar: <em>joao 3 16</em>, <em>sl 23</em>,{" "}
        <em>1co 13 4-7</em>, <em>gn 1:31-2:3</em>, lista{" "}
        <em>Jo 3:16,18; Rm 8:28</em> — ou busque por palavra-chave, sem
        se preocupar com acento. Atalho <strong>B</strong> ou{" "}
        <strong>Ctrl+K</strong>.
      </p>

      <Tabs
        label="Tipo de busca bíblica"
        value={mode}
        onChange={setMode}
        items={[
          { value: "referencia", label: "Referência" },
          { value: "palavra", label: "Palavra-chave" },
        ]}
        className="mb-3"
      />
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          submitSearch();
        }}
      >
        <Input
          ref={inputRef}
          label={mode === "referencia" ? "Referência bíblica" : "Palavra-chave"}
          labelHidden
          wrapperClassName="min-w-0 flex-1"
          placeholder={
            mode === "referencia"
              ? "Ex.: João 3:16"
              : 'Ex.: amor eterno ou "não temas"'
          }
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          type="submit"
          loading={loading || bible.keywordSearching}
          disabled={!query.trim()}
        >
          {bible.keywordSearching ? "Buscando…" : "Buscar"}
        </Button>
        {bible.keywordSearching && (
          <Button type="button" onClick={bible.cancelKeywordSearch}>
            Cancelar
          </Button>
        )}
      </form>
      {error && (
        <Alert
          tone="perigo"
          className="mt-3"
          actions={
            mode === "referencia" && query.trim() ? (
              <Button
                size="sm"
                onClick={() => {
                  setMode("palavra");
                  setError(null);
                  void run(() => bible.searchKeyword(query.trim()));
                }}
              >
                Buscar como palavra-chave
              </Button>
            ) : undefined
          }
        >
          {error}
        </Alert>
      )}
      {bible.notice && (
        <Alert
          tone="alerta"
          className="mt-3"
          onDismiss={() => bible.setNotice(null)}
          dismissLabel="Entendi"
        >
          {bible.notice}
        </Alert>
      )}

      {mode === "palavra" && (bible.keywordSearching || bible.keywordResults.length > 0 || bible.keywordQuery) && (
        <div className="mt-4">
          <p className="text-sm text-texto-suave" aria-live="polite">
            {bible.keywordSearching
              ? `Buscando nos livros… ${bible.keywordProgress ? `${bible.keywordProgress.booksDone}/${bible.keywordProgress.booksTotal}` : ""} (${bible.keywordResults.length} encontrados até agora)`
              : `${bible.keywordResults.length} resultado${bible.keywordResults.length === 1 ? "" : "s"} para “${bible.keywordQuery}”${bible.keywordTruncated ? " (mostrando os primeiros — refine a busca)" : ""}.`}
            {bible.keywordFailedBooks > 0 &&
              ` ${bible.keywordFailedBooks} livro(s) não carregaram (offline na primeira busca) — conecte uma vez para baixar e depois funciona offline.`}
          </p>
          <label className="mt-2 flex items-center gap-2 text-sm text-texto-suave">
            <input
              type="checkbox"
              checked={showContext}
              onChange={(event) => setShowContext(event.target.checked)}
            />
            Mostrar versículos vizinhos (contexto)
          </label>
          <p className="mt-1 text-xs text-texto-suave">
            Teclado nos resultados: ↑/↓ navega, Enter abre na prévia,
            Shift+Enter projeta.
          </p>
          <ul
            role="listbox"
            aria-label="Resultados da busca por palavra-chave"
            className="mt-2 max-h-96 space-y-2 overflow-y-auto pr-1"
            onKeyDown={onResultsKeyDown}
          >
            {bible.keywordResults.map((result, index) => (
              <li
                key={`${result.bookCode}-${result.chapter}-${result.verse}`}
                ref={(el) => {
                  resultRefs.current[index] = el;
                }}
                role="option"
                aria-selected={index === activeResult}
                tabIndex={index === activeResult ? 0 : -1}
                onFocus={() => setActiveResult(index)}
                className={`rounded-campo border p-3 outline-none ${
                  index === activeResult
                    ? "border-dourado/70 bg-superficie-fundo"
                    : "border-linha/70"
                }`}
              >
                <p className="font-bold text-dourado-luminoso">{result.label}</p>
                {showContext && result.contextBefore && (
                  <p className="mt-1 text-sm text-texto-suave">
                    <sup className="mr-1 font-bold">{result.verse - 1}</sup>
                    {result.contextBefore}
                  </p>
                )}
                <p className="mt-1 leading-relaxed text-texto">
                  {highlightSegments(result.text, bible.keywordQuery).map(
                    (segment, segmentIndex) =>
                      segment.match ? (
                        <mark
                          key={segmentIndex}
                          className="rounded bg-dourado/40 px-0.5 text-texto"
                        >
                          {segment.text}
                        </mark>
                      ) : (
                        <span key={segmentIndex}>{segment.text}</span>
                      ),
                  )}
                </p>
                {showContext && result.contextAfter && (
                  <p className="mt-1 text-sm text-texto-suave">
                    <sup className="mr-1 font-bold">{result.verse + 1}</sup>
                    {result.contextAfter}
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => openLabel(result.label)}>
                    Abrir
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => openLabel(result.label, true)}
                  >
                    Projetar
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => onAddToPlan(result.label)}
                  >
                    + Plano do culto
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          {!bible.keywordSearching && bible.keywordQuery && bible.keywordResults.length === 0 && (
            <p className="mt-2 text-sm text-texto-suave">
              Nenhum versículo com todos os termos. Tente menos palavras ou
              uma frase entre aspas.
            </p>
          )}
        </div>
      )}

      {passage && (
        <div className="mt-4 rounded-campo border border-linha/70 bg-superficie-fundo p-4">
          <p className="flex flex-wrap items-center gap-2 font-bold text-dourado-luminoso">
            {passage.label}
            <Badge tone="dourado">{passage.translationName}</Badge>
            {bible.pages.length > 1 && (
              <span className="text-sm font-semibold text-texto-suave">
                tela {bible.page + 1} de {bible.pages.length}
              </span>
            )}
            {bible.projecting &&
              (bibleLive ? (
                <Badge tone="sucesso">No telão</Badge>
              ) : (
                <Badge tone="alerta">Na prévia</Badge>
              ))}
          </p>
          <div
            className={`mt-2 grid gap-4 ${comparePassage ? "md:grid-cols-2" : ""}`}
          >
            <div>
              <p className="leading-relaxed text-texto">
                {passage.verses.map((verse) => {
                  const onCurrentPage = currentPageVerses.has(
                    `${verse.chapter ?? ""}:${verse.number}:${verse.referenceLabel ?? ""}`,
                  );
                  return (
                    <span
                      key={`${verse.referenceLabel ?? ""}-${verse.chapter ?? ""}-${verse.number}`}
                      className={onCurrentPage ? "" : "opacity-75"}
                    >
                      <sup className="mr-1 font-bold text-dourado">
                        {verse.number}
                      </sup>
                      {verse.text}{" "}
                    </span>
                  );
                })}
              </p>
              <p className="mt-2 text-xs text-texto-suave">
                {passage.translationCredit}
              </p>
            </div>
            {comparePassage && (
              <div className="border-linha/70 md:border-l md:pl-4">
                <p className="mb-1">
                  <Badge>{comparePassage.translationName}</Badge>{" "}
                  <span className="text-xs text-texto-suave">
                    comparação só na prévia — o telão mostra a tradução
                    selecionada
                  </span>
                </p>
                <p className="leading-relaxed text-texto">
                  {comparePassage.verses.map((verse) => (
                    <span
                      key={`${verse.referenceLabel ?? ""}-${verse.chapter ?? ""}-${verse.number}`}
                    >
                      <sup className="mr-1 font-bold text-dourado">
                        {verse.number}
                      </sup>
                      {verse.text}{" "}
                    </span>
                  ))}
                </p>
                <p className="mt-2 text-xs text-texto-suave">
                  {comparePassage.translationCredit}
                </p>
              </div>
            )}
          </div>
          {bible.nextPreview && (
            <p className="mt-3 text-sm text-texto-suave">
              <strong className="text-texto-secundario">
                Próxima ({bible.nextPreview.label}):
              </strong>{" "}
              {bible.nextPreview.text}
            </p>
          )}

          <div className="mt-4 flex flex-wrap items-end gap-2">
            {bible.projecting ? (
              <Button variant="primary" onClick={onBackToSong}>
                Voltar ao louvor
              </Button>
            ) : (
              <Button variant="primary" onClick={onProject}>
                {operatorMode === "preview"
                  ? "Preparar na prévia"
                  : "Projetar versículo"}
              </Button>
            )}
            <Button
              size="sm"
              disabled={loading}
              onClick={() => void run(() => bible.shiftVerse(-1))}
            >
              ← Anterior
            </Button>
            <Button
              size="sm"
              disabled={loading}
              onClick={() => void run(() => bible.shiftVerse(1))}
            >
              Próximo →
            </Button>
            {bible.pages.length > 1 && (
              <>
                <Button
                  size="sm"
                  disabled={bible.page === 0}
                  onClick={() => bible.setPage(bible.page - 1)}
                >
                  Tela anterior
                </Button>
                <Button
                  size="sm"
                  disabled={bible.page >= bible.pages.length - 1}
                  onClick={() => bible.setPage(bible.page + 1)}
                >
                  Próxima tela
                </Button>
              </>
            )}
            <Select
              label="Modo de projeção"
              labelHidden
              wrapperClassName="min-w-44"
              value={settings.projectionMode}
              onChange={(event) =>
                bible.updateSettings((current) => ({
                  ...current,
                  projectionMode: event.target
                    .value as typeof current.projectionMode,
                }))
              }
            >
              <option value="blocos">Blocos de versículos</option>
              <option value="versiculo">Versículo a versículo</option>
              <option value="responsiva">Leitura responsiva</option>
            </Select>
            {settings.projectionMode === "responsiva" && (
              <Select
                label="Quem começa a leitura responsiva"
                labelHidden
                wrapperClassName="min-w-44"
                value={settings.responsiveStart}
                onChange={(event) =>
                  bible.updateSettings((current) => ({
                    ...current,
                    responsiveStart: event.target
                      .value as typeof current.responsiveStart,
                  }))
                }
              >
                <option value="dirigente">Começa o dirigente</option>
                <option value="congregacao">Começa a congregação</option>
              </Select>
            )}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={!singleRef}
              onClick={() =>
                singleRef &&
                bible.updateSettings((current) =>
                  toggleFavorite(current, singleRef),
                )
              }
            >
              {favorite ? "★ Favoritado" : "☆ Favoritar"}
            </Button>
            <Button
              size="sm"
              disabled={!singleRef}
              onClick={() =>
                singleRef &&
                bible.updateSettings((current) =>
                  addBookmark(current, singleRef),
                )
              }
            >
              Marcar onde parei
            </Button>
            <Button size="sm" onClick={() => onAddToPlan(passage.label)}>
              + Plano do culto
            </Button>
            {settings.lists.length > 0 && singleRef && (
              <>
                <Select
                  label="Adicionar à lista"
                  labelHidden
                  wrapperClassName="min-w-44"
                  value={listId}
                  onChange={(event) => setListId(event.target.value)}
                >
                  <option value="">Adicionar à lista…</option>
                  {settings.lists.map((list) => (
                    <option key={list.id} value={list.id}>
                      {list.name}
                    </option>
                  ))}
                </Select>
                <Button
                  size="sm"
                  disabled={!listId}
                  onClick={() => {
                    bible.updateSettings((current) =>
                      addToBibleList(current, listId, singleRef),
                    );
                    setListId("");
                  }}
                >
                  Adicionar
                </Button>
              </>
            )}
          </div>
          {singleRef && (
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Textarea
                label={`Anotação em ${passage.label}`}
                wrapperClassName="min-w-64 flex-1"
                rows={2}
                placeholder="Anotação só sua (não vai ao telão)…"
                value={noteDraft}
                onChange={(event) => setNoteDraft(event.target.value)}
              />
              <Button
                size="sm"
                onClick={() =>
                  bible.updateSettings((current) =>
                    upsertNote(current, singleRef, noteDraft),
                  )
                }
              >
                Salvar anotação
              </Button>
            </div>
          )}
          {bible.projecting && (
            <p className="mt-3 text-sm text-texto-suave">
              {bibleLive
                ? "No telão agora."
                : "Na prévia — use “Enviar ao vivo” para mostrar no telão."}{" "}
              Espaço/setas navegam as telas e os versículos; o retorno do
              palco mostra atual e próximo.
            </p>
          )}
        </div>
      )}

      <details className="mt-4 rounded-campo border border-linha/70 p-4">
        <summary className="cursor-pointer font-bold text-texto">
          Ler capítulo
        </summary>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select
            label="Livro"
            wrapperClassName="min-w-48 flex-1"
            value={bookCode}
            onChange={(event) => {
              setBookCode(event.target.value);
              setChapter(1);
            }}
          >
            {BIBLE_BOOKS.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </Select>
          <Select
            label="Capítulo"
            wrapperClassName="min-w-32"
            value={chapter}
            onChange={(event) => setChapter(Number(event.target.value))}
          >
            {Array.from({ length: book?.chapters ?? 1 }, (_, index) => (
              <option key={index + 1} value={index + 1}>
                {index + 1}
              </option>
            ))}
          </Select>
          <Button
            disabled={loading}
            onClick={() => void run(() => bible.openChapter(bookCode, chapter))}
          >
            Abrir capítulo
          </Button>
          {chapterPassage && (
            <>
              <Button
                size="sm"
                disabled={chapterPassage.reference.chapter <= 1 || loading}
                onClick={() => {
                  const prev = chapterPassage.reference.chapter - 1;
                  setChapter(prev);
                  void run(() =>
                    bible.openChapter(chapterPassage.reference.bookCode, prev),
                  );
                }}
              >
                ← Capítulo anterior
              </Button>
              <Button
                size="sm"
                disabled={
                  loading ||
                  chapterPassage.reference.chapter >=
                    (bookByCode(chapterPassage.reference.bookCode)?.chapters ?? 1)
                }
                onClick={() => {
                  const next = chapterPassage.reference.chapter + 1;
                  setChapter(next);
                  void run(() =>
                    bible.openChapter(chapterPassage.reference.bookCode, next),
                  );
                }}
              >
                Próximo capítulo →
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => openLabel(chapterPassage.label, true)}
              >
                Projetar capítulo
              </Button>
            </>
          )}
        </div>
        {chapterPassage && (
          <div className="mt-3">
            <p className="font-bold text-dourado-luminoso">
              {chapterPassage.label}{" "}
              <Badge tone="dourado">{chapterPassage.translationName}</Badge>
            </p>
            <ol className="mt-2 max-h-96 space-y-1 overflow-y-auto pr-1">
              {chapterPassage.verses.map((verse) => {
                const label = `${chapterPassage.reference.bookName} ${chapterPassage.reference.chapter}:${verse.number}`;
                return (
                  <li
                    key={verse.number}
                    className="flex items-start gap-2 rounded-campo px-2 py-1 hover:bg-superficie-fundo"
                  >
                    <button
                      type="button"
                      className="min-w-0 flex-1 text-left leading-relaxed text-texto"
                      onClick={() => openLabel(label)}
                      title={`Abrir ${label} na prévia`}
                    >
                      <sup className="mr-1 font-bold text-dourado">
                        {verse.number}
                      </sup>
                      {verse.text}
                    </button>
                    <Button
                      size="sm"
                      onClick={() => openLabel(label, true)}
                      aria-label={`Projetar ${label}`}
                    >
                      Projetar
                    </Button>
                  </li>
                );
              })}
            </ol>
            <p className="mt-2 text-xs text-texto-suave">
              {chapterPassage.translationCredit}
            </p>
          </div>
        )}
      </details>

      <BibleLibrary
        bible={bible}
        onOpen={(label) => openLabel(label)}
        onProjectLabel={(label) => openLabel(label, true)}
        onAddToPlan={onAddToPlan}
      />

      <p className="mt-4 text-xs text-texto-suave">
        {passage?.translationCredit ??
          "Bíblia Livre (BLIVRE), Copyright © Diego Santos, Mario Sérgio e Marco Teles. Licença Creative Commons Atribuição 3.0 Brasil."}
      </p>
    </Card>
  );
}

