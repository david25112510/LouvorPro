"use client";

import { useMemo, useState } from "react";
import {
  checkArrangement,
  describeSongChanges,
  formatArrangement,
  formatDuration,
  parseArrangement,
  parseCommaList,
  parseDuration,
  songSections,
  withHistory,
} from "@/lib/library";
import {
  moveItem,
  newId,
  normalizeSectionName,
  parseLyrics,
  phrasesToLyrics,
  SECTION_KINDS,
} from "@/lib/lyrics";
import { ThemePicker } from "@/components/themes/ThemePicker";
import { pastedLyricsToPhrases } from "@/lib/lyrics-slides";
import { parseChordPro } from "@/lib/chords";
import type { CustomTheme, Phrase, Song } from "@/lib/types";
import { Alert, Badge, Button, Input, Select, Textarea } from "@/components/ui";

/**
 * Editor completo da música (Fase 5): cadastro, letra/frases com
 * seções e slides personalizados, ordem de execução e histórico.
 * Trabalha em rascunho — nada muda na biblioteca até "Salvar
 * alterações", e o salvamento registra o resumo no histórico.
 */
export function SongEditor({
  song,
  customThemes,
  onSave,
  onCancel,
}: {
  song: Song;
  customThemes: readonly CustomTheme[];
  onSave: (song: Song) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<Song>(song);
  const [composersText, setComposersText] = useState(song.composers.join(", "));
  const [tagsText, setTagsText] = useState(song.tags.join(", "));
  const [categoriesText, setCategoriesText] = useState(
    song.categories.join(", "),
  );
  const [durationText, setDurationText] = useState(
    formatDuration(song.durationSec),
  );
  const [arrangementText, setArrangementText] = useState(
    formatArrangement(song.arrangement),
  );
  const [lyricsText, setLyricsText] = useState<string | null>(null);

  const sections = useMemo(() => songSections(draft), [draft]);
  const arrangementCheck = useMemo(
    () =>
      checkArrangement({
        ...draft,
        arrangement: parseArrangement(arrangementText),
      }),
    [arrangementText, draft],
  );

  const set = (patch: Partial<Song>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const setPhrases = (phrases: Phrase[]) => set({ phrases });

  const save = () => {
    if (!draft.title.trim() || draft.phrases.length === 0) return;
    const now = new Date().toISOString();
    const next: Song = {
      ...draft,
      title: draft.title.trim(),
      composers: parseCommaList(composersText),
      tags: parseCommaList(tagsText),
      categories: parseCommaList(categoriesText),
      durationSec: parseDuration(durationText),
      arrangement: parseArrangement(arrangementText),
      updatedAt: now,
    };
    const summary = describeSongChanges(song, next);
    onSave(summary ? withHistory(next, summary, now) : next);
  };

  const textField = (
    label: string,
    value: string | undefined,
    apply: (value: string | undefined) => void,
    maxLength = 500,
    placeholder?: string,
  ) => (
    <Input
      label={label}
      maxLength={maxLength}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={(event) => apply(event.target.value || undefined)}
    />
  );

  return (
    <div className="mt-4 space-y-5 border-t border-linha/70 pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {textField("Título", draft.title, (v) => set({ title: v ?? "" }))}
        {textField("Título alternativo", draft.alternateTitle, (v) =>
          set({ alternateTitle: v }),
        )}
        {textField("Intérprete / ministério", draft.artist, (v) =>
          set({ artist: v }),
        )}
        <Input
          label="Compositores / autores (separados por vírgula)"
          value={composersText}
          onChange={(event) => setComposersText(event.target.value)}
        />
        {textField("Álbum", draft.album, (v) => set({ album: v }))}
        <Input
          label="Ano"
          type="number"
          min={1000}
          max={2100}
          value={draft.year ?? ""}
          onChange={(event) =>
            set({ year: Number(event.target.value) || undefined })
          }
        />
        <Input
          label="Idioma"
          maxLength={40}
          placeholder="pt-BR"
          value={draft.language}
          onChange={(event) => set({ language: event.target.value })}
        />
        {textField("Tom", draft.musicalKey, (v) => set({ musicalKey: v }), 20, "Ex.: G, D#m, Bb")}
        <Input
          label="BPM"
          type="number"
          min={20}
          max={300}
          value={draft.bpm ?? ""}
          onChange={(event) =>
            set({ bpm: Number(event.target.value) || undefined })
          }
        />
        {textField(
          "Compasso",
          draft.timeSignature,
          (v) => set({ timeSignature: v }),
          20,
          "Ex.: 4/4, 6/8",
        )}
        <Input
          label="Duração (min:seg)"
          placeholder="Ex.: 4:30"
          value={durationText}
          onChange={(event) => setDurationText(event.target.value)}
        />
        <Input
          label="Etiquetas (separadas por vírgula)"
          placeholder="Ex.: ceia, batismo"
          value={tagsText}
          onChange={(event) => setTagsText(event.target.value)}
        />
        <Input
          label="Categorias (separadas por vírgula)"
          placeholder="Ex.: Adoração, Celebração"
          value={categoriesText}
          onChange={(event) => setCategoriesText(event.target.value)}
        />
        {textField("CCLI ou código interno", draft.ccli, (v) => set({ ccli: v }), 120)}
        {textField("Direitos autorais", draft.copyright, (v) =>
          set({ copyright: v }),
          1000,
        )}
        {textField("Fonte da letra", draft.lyricsSource, (v) =>
          set({ lyricsSource: v }),
          1000,
          "Quem forneceu a letra",
        )}
        <ThemePicker
          label="Tema da música"
          value={draft.themeId}
          customThemes={customThemes}
          inheritLabel="Herdar do culto/padrão"
          hint="Vale quando esta música projeta, salvo tema próprio do item do plano."
          onChange={(themeId) => set({ themeId })}
        />
      </div>
      <Textarea
        label="Observações"
        maxLength={4000}
        value={draft.notes ?? ""}
        onChange={(event) => set({ notes: event.target.value || undefined })}
      />

      <div>
        <h4 className="font-bold text-texto">Letra e slides</h4>
        <p className="mt-1 mb-3 text-sm text-texto-suave">
          Cada frase é uma tela. A seção agrupa as frases (Verso, Refrão,
          Ponte…); slide personalizado é aviso/leitura, não letra.
        </p>
        <div className="space-y-2">
          {draft.phrases.map((phrase, index) => (
            <div key={phrase.id} className="flex flex-wrap items-center gap-2">
              <Select
                label={`Seção da frase ${index + 1}`}
                labelHidden
                wrapperClassName="w-40 shrink-0"
                value={phrase.section ?? ""}
                onChange={(event) =>
                  setPhrases(
                    draft.phrases.map((item) =>
                      item.id === phrase.id
                        ? {
                            ...item,
                            section: event.target.value || undefined,
                          }
                        : item,
                    ),
                  )
                }
              >
                <option value="">Sem seção</option>
                {SECTION_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {kind}
                  </option>
                ))}
                {sections
                  .filter(
                    (section) =>
                      !(SECTION_KINDS as readonly string[]).includes(section),
                  )
                  .map((section) => (
                    <option key={section} value={section}>
                      {section}
                    </option>
                  ))}
                {phrase.section &&
                  !sections.includes(phrase.section) && (
                    <option value={phrase.section}>{phrase.section}</option>
                  )}
              </Select>
              <input
                aria-label={`Frase ${index + 1}`}
                className="min-w-40 flex-1 rounded-campo border border-linha bg-superficie-fundo px-3 py-2 text-texto transition duration-200 ease-suave outline-none hover:border-linha-forte focus:border-dourado focus:ring-2 focus:ring-dourado/30"
                maxLength={2000}
                value={phrase.text}
                onChange={(event) =>
                  setPhrases(
                    draft.phrases.map((item) =>
                      item.id === phrase.id
                        ? { ...item, text: event.target.value }
                        : item,
                    ),
                  )
                }
              />
              <input
                aria-label={`Cifra da frase ${index + 1} (ChordPro, opcional)`}
                placeholder="Cifra (opcional): [G]Santo, [D]santo"
                className="min-w-40 flex-1 rounded-campo border border-dashed border-linha bg-superficie-fundo px-3 py-2 font-mono text-sm text-texto transition duration-200 ease-suave outline-none hover:border-linha-forte focus:border-dourado focus:ring-2 focus:ring-dourado/30"
                maxLength={2000}
                value={phrase.chords ?? ""}
                onChange={(event) =>
                  setPhrases(
                    draft.phrases.map((item) =>
                      item.id === phrase.id
                        ? {
                            ...item,
                            chords: event.target.value || undefined,
                          }
                        : item,
                    ),
                  )
                }
              />
              {phrase.custom && <Badge tone="info">personalizado</Badge>}
              <Button
                size="sm"
                variant={phrase.custom ? "primary" : "ghost"}
                aria-pressed={Boolean(phrase.custom)}
                title="Marcar como slide personalizado (aviso/leitura)"
                onClick={() =>
                  setPhrases(
                    draft.phrases.map((item) =>
                      item.id === phrase.id
                        ? { ...item, custom: item.custom ? undefined : true }
                        : item,
                    ),
                  )
                }
              >
                Slide
              </Button>
              <Button
                size="sm"
                disabled={index === 0}
                onClick={() =>
                  setPhrases(moveItem(draft.phrases, index, index - 1))
                }
                aria-label="Mover frase para cima"
              >
                ↑
              </Button>
              <Button
                size="sm"
                disabled={index === draft.phrases.length - 1}
                onClick={() =>
                  setPhrases(moveItem(draft.phrases, index, index + 1))
                }
                aria-label="Mover frase para baixo"
              >
                ↓
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() =>
                  setPhrases(
                    draft.phrases.filter((item) => item.id !== phrase.id),
                  )
                }
                aria-label="Excluir frase"
              >
                ✕
              </Button>
            </div>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              setPhrases([
                ...draft.phrases,
                {
                  id: newId("frase"),
                  text: "Nova frase",
                  section: draft.phrases[draft.phrases.length - 1]?.section,
                },
              ])
            }
          >
            + Adicionar frase
          </Button>
          <Button
            size="sm"
            onClick={() =>
              setPhrases([
                ...draft.phrases,
                {
                  id: newId("frase"),
                  text: "Aviso para a igreja",
                  section: "Aviso",
                  custom: true,
                },
              ])
            }
          >
            + Slide personalizado
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              setLyricsText(
                lyricsText === null ? phrasesToLyrics(draft.phrases) : null,
              )
            }
          >
            {lyricsText === null
              ? "Editar letra como texto"
              : "Fechar texto da letra"}
          </Button>
        </div>
        {lyricsText !== null && (
          <div className="mt-3 space-y-2">
            <Textarea
              label="Letra em texto (uma frase por linha; [Verso], [Refrão] marcam seções)"
              className="min-h-48"
              value={lyricsText}
              onChange={(event) => setLyricsText(event.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={parseLyrics(lyricsText).length === 0}
                onClick={() => {
                  setPhrases(parseLyrics(lyricsText));
                  setLyricsText(null);
                }}
              >
                Substituir frases por este texto
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={pastedLyricsToPhrases(lyricsText).length === 0}
                title="Detecta verso/refrão/ponte e quebra em slides de até 2 linhas"
                onClick={() => {
                  setPhrases(pastedLyricsToPhrases(lyricsText));
                  setLyricsText(null);
                }}
              >
                Gerar slides automáticos (colar letra)
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!parseChordPro(lyricsText)}
                title="Texto ChordPro com {title:}, {key:} e [G]acordes inline"
                onClick={() => {
                  const parsed = parseChordPro(lyricsText);
                  if (!parsed) return;
                  setPhrases(parsed.phrases);
                  setLyricsText(null);
                }}
              >
                Importar como ChordPro (com cifras)
              </Button>
            </div>
            <p className="text-sm text-texto-suave">
              Cole a letra inteira e use “Gerar slides automáticos”:
              marcadores como [Refrão] ou “Refrão:” viram seções, blocos
              repetidos são reconhecidos como refrão e cada slide fica
              com até 2 linhas. Confira e ajuste as frases acima antes
              de salvar. Cifra (ChordPro) só aparece no retorno de palco
              e no celular do músico — nunca no telão.
            </p>
          </div>
        )}
      </div>

      <div>
        <h4 className="font-bold text-texto">Ordem de execução</h4>
        <p className="mt-1 mb-3 text-sm text-texto-suave">
          Sequência de seções como a música é cantada, podendo repetir —
          ex.: Verso 1, Refrão, Verso 2, Refrão, Ponte, Refrão. Vazio =
          ordem natural da letra. A projeção segue esta ordem.
        </p>
        <Input
          label="Ordem de execução (seções separadas por vírgula)"
          labelHidden
          placeholder="Ex.: Verso 1, Refrão, Verso 2, Refrão, Ponte, Refrão"
          value={arrangementText}
          onChange={(event) => setArrangementText(event.target.value)}
        />
        {sections.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {sections.map((section) => (
              <Button
                key={section}
                size="sm"
                variant="ghost"
                onClick={() =>
                  setArrangementText((current) =>
                    current.trim()
                      ? `${current.replace(/,\s*$/, "")}, ${section}`
                      : section,
                  )
                }
              >
                + {section}
              </Button>
            ))}
            {arrangementText.trim() && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setArrangementText("")}
              >
                Limpar ordem
              </Button>
            )}
          </div>
        )}
        {arrangementCheck.unknown.length > 0 && (
          <Alert tone="alerta" className="mt-3 text-sm">
            Seção não encontrada na letra:{" "}
            {arrangementCheck.unknown
              .map((token) => normalizeSectionName(token))
              .join(", ")}
            . Ela será ignorada na projeção — confira o nome ou crie a
            seção na letra.
          </Alert>
        )}
        {arrangementText.trim() && arrangementCheck.unused.length > 0 && (
          <Alert tone="info" className="mt-3 text-sm">
            Fora da ordem de execução (não projeta):{" "}
            {arrangementCheck.unused.join(", ")}.
          </Alert>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        <Button
          variant="primary"
          disabled={!draft.title.trim() || draft.phrases.length === 0}
          onClick={save}
        >
          Salvar alterações
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancelar
        </Button>
      </div>

      {song.history.length > 0 && (
        <div>
          <h4 className="font-bold text-texto">Histórico de alterações</h4>
          <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-sm text-texto-suave">
            {[...song.history].reverse().map((entry, index) => (
              <li key={`${entry.at}-${index}`}>
                {new Date(entry.at).toLocaleString("pt-BR")} — {entry.summary}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
