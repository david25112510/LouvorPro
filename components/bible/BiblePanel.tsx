"use client";

import { useState } from "react";
import {
  BIBLE_CREDIT,
  BIBLE_VERSION_NAME,
  type BiblePassage,
} from "@/lib/bible";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
} from "@/components/ui";

/** Painel da Bíblia no operador: busca por referência, prévia e projeção. */
export function BiblePanel({
  inputRef,
  passage,
  page,
  pageCount,
  projecting,
  history,
  onSearch,
  onProject,
  onBackToSong,
  onShiftVerse,
  onPage,
  operatorMode = "direct",
  bibleLive = false,
}: {
  inputRef: React.RefObject<HTMLInputElement | null>;
  passage: BiblePassage | null;
  page: number;
  pageCount: number;
  projecting: boolean;
  history: string[];
  onSearch: (input: string) => Promise<string | null>;
  onProject: () => void;
  onBackToSong: () => void;
  onShiftVerse: (delta: number) => Promise<string | null>;
  onPage: (page: number) => void;
  /** Fase 4: no modo prévia, projetar prepara — quem manda é Enviar ao vivo. */
  operatorMode?: "direct" | "preview";
  /** O versículo está de fato no telão agora. */
  bibleLive?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const run = async (action: () => Promise<string | null>) => {
    setLoading(true);
    try {
      setError(await action());
    } finally {
      setLoading(false);
    }
  };

  const search = (value: string) => {
    if (!value.trim()) return;
    void run(() => onSearch(value));
  };

  return (
    <Card className="mt-4">
      <CardTitle>Bíblia na tela</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Digite a referência como falar: <em>joao 3 16</em>, <em>sl 23</em>,{" "}
        <em>1co 13 4-7</em>. Atalho <strong>B</strong> ou <strong>Ctrl+K</strong>.
        Texto da {BIBLE_VERSION_NAME}.
      </p>
      <form
        className="flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(query);
        }}
      >
        <Input
          ref={inputRef}
          label="Referência bíblica"
          labelHidden
          wrapperClassName="min-w-0 flex-1"
          placeholder="Ex.: João 3:16"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button type="submit" loading={loading} disabled={!query.trim()}>
          {loading ? "Buscando…" : "Buscar"}
        </Button>
      </form>
      {error && (
        <Alert tone="perigo" className="mt-3">
          {error}
        </Alert>
      )}

      {passage && (
        <div className="mt-4 rounded-campo border border-linha/70 bg-superficie-fundo p-4">
          <p className="flex flex-wrap items-center gap-2 font-bold text-dourado-luminoso">
            {passage.label}
            <Badge tone="dourado">{BIBLE_VERSION_NAME}</Badge>
            {pageCount > 1 && (
              <span className="text-sm font-semibold text-texto-suave">
                tela {page + 1} de {pageCount}
              </span>
            )}
            {projecting &&
              (bibleLive ? (
                <Badge tone="sucesso">No telão</Badge>
              ) : (
                <Badge tone="alerta">Na prévia</Badge>
              ))}
          </p>
          <p className="mt-2 leading-relaxed text-texto">
            {passage.verses.map((verse) => (
              <span key={verse.number}>
                <sup className="mr-1 font-bold text-dourado">{verse.number}</sup>
                {verse.text}{" "}
              </span>
            ))}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {projecting ? (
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
              onClick={() => void run(() => onShiftVerse(-1))}
            >
              ← Versículo anterior
            </Button>
            <Button
              size="sm"
              disabled={loading}
              onClick={() => void run(() => onShiftVerse(1))}
            >
              Próximo versículo →
            </Button>
            {pageCount > 1 && (
              <>
                <Button
                  size="sm"
                  disabled={page === 0}
                  onClick={() => onPage(page - 1)}
                >
                  Tela anterior
                </Button>
                <Button
                  size="sm"
                  disabled={page >= pageCount - 1}
                  onClick={() => onPage(page + 1)}
                >
                  Próxima tela
                </Button>
              </>
            )}
          </div>
          {projecting && (
            <p className="mt-3 text-sm text-texto-suave">
              {bibleLive
                ? "No telão agora."
                : "Na prévia — use “Enviar ao vivo” para mostrar no telão."}{" "}
              Espaço/setas navegam as telas e os versículos; “Voltar ao
              louvor” retoma a música de onde parou.
            </p>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-texto-suave">
            Projetados recentemente
          </p>
          <div className="flex flex-wrap gap-2">
            {history.map((label) => (
              <Button
                key={label}
                size="sm"
                disabled={loading}
                onClick={() => {
                  setQuery(label);
                  search(label);
                }}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-4 text-xs text-texto-suave">{BIBLE_CREDIT}</p>
    </Card>
  );
}
