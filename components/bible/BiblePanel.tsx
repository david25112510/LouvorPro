"use client";

import { useState } from "react";
import {
  BIBLE_CREDIT,
  BIBLE_VERSION_NAME,
  type BiblePassage,
} from "@/lib/bible";
import { btn, btnPrimary, btnSmall, input } from "@/components/ui/styles";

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
    <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="mb-1 text-lg font-bold">Bíblia na tela</h2>
      <p className="mb-4 text-sm text-white/50">
        Digite a referência como falar: <em>joao 3 16</em>, <em>sl 23</em>,{" "}
        <em>1co 13 4-7</em>. Atalho <strong>B</strong> ou <strong>Ctrl+K</strong>.
        Texto da {BIBLE_VERSION_NAME}.
      </p>
      <form
        className="flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          search(query);
        }}
      >
        <input
          ref={inputRef}
          className={input}
          placeholder="Ex.: João 3:16"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          aria-label="Referência bíblica"
        />
        <button type="submit" className={btn} disabled={loading || !query.trim()}>
          {loading ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {error && <p className="mt-3 text-red-300">{error}</p>}

      {passage && (
        <div className="mt-4 rounded-xl bg-black/30 p-4">
          <p className="font-bold text-amber-300">
            {passage.label}
            <span className="ml-2 text-sm font-semibold text-white/50">
              {BIBLE_VERSION_NAME}
              {pageCount > 1 ? ` · tela ${page + 1} de ${pageCount}` : ""}
            </span>
          </p>
          <p className="mt-2 leading-relaxed text-white/90">
            {passage.verses.map((verse) => (
              <span key={verse.number}>
                <sup className="mr-1 font-bold text-amber-400">{verse.number}</sup>
                {verse.text}{" "}
              </span>
            ))}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {projecting ? (
              <button type="button" className={btnPrimary} onClick={onBackToSong}>
                Voltar ao louvor
              </button>
            ) : (
              <button type="button" className={btnPrimary} onClick={onProject}>
                Projetar versículo
              </button>
            )}
            <button
              type="button"
              className={btnSmall}
              disabled={loading}
              onClick={() => void run(() => onShiftVerse(-1))}
            >
              ← Versículo anterior
            </button>
            <button
              type="button"
              className={btnSmall}
              disabled={loading}
              onClick={() => void run(() => onShiftVerse(1))}
            >
              Próximo versículo →
            </button>
            {pageCount > 1 && (
              <>
                <button
                  type="button"
                  className={btnSmall}
                  disabled={page === 0}
                  onClick={() => onPage(page - 1)}
                >
                  Tela anterior
                </button>
                <button
                  type="button"
                  className={btnSmall}
                  disabled={page >= pageCount - 1}
                  onClick={() => onPage(page + 1)}
                >
                  Próxima tela
                </button>
              </>
            )}
          </div>
          {projecting && (
            <p className="mt-3 text-sm text-white/50">
              No telão agora. Espaço/setas navegam as telas e os versículos;
              “Voltar ao louvor” retoma a música de onde parou.
            </p>
          )}
        </div>
      )}

      {history.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-sm font-semibold text-white/50">
            Projetados recentemente
          </p>
          <div className="flex flex-wrap gap-2">
            {history.map((label) => (
              <button
                key={label}
                type="button"
                className={btnSmall}
                disabled={loading}
                onClick={() => {
                  setQuery(label);
                  search(label);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}
      <p className="mt-4 text-xs text-white/35">{BIBLE_CREDIT}</p>
    </div>
  );
}
