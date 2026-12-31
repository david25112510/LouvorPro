"use client";

import { useRef, useState } from "react";
import { findDuplicates } from "@/lib/library";
import {
  parseSongFile,
  parseSongText,
  prepareImport,
} from "@/lib/song-io";
import type { Song } from "@/lib/types";
import { chordProToSong, parseChordPro } from "@/lib/chords";
import { checkImportFileSize } from "@/lib/file-import";
import { MAX_FILE_BYTES, parseExternalSongFile } from "@/lib/importers";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Textarea,
} from "@/components/ui";

interface Preview {
  songs: Song[];
  duplicates: Song[];
  source: string;
}

/**
 * Importação de músicas (Fase 5): texto colado ou arquivo .txt/.json
 * do próprio usuário, sempre com prévia e duplicadas sinalizadas —
 * nada é sobrescrito em silêncio.
 */
export function ImportPanel({
  existing,
  onImport,
}: {
  existing: Song[];
  onImport: (songs: Song[], skipped: number) => void;
}) {
  const [pasted, setPasted] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showPreview = (songs: Song[], source: Preview["source"]) => {
    setPreview({ songs, duplicates: findDuplicates(songs, existing), source });
    setFeedback(null);
  };

  const previewPasted = () => {
    const trimmed = pasted.trim();
    if (!trimmed) return;
    // D37: texto ChordPro colado (diretivas/acordes) entra com cifra.
    const chordPro = parseChordPro(trimmed);
    if (chordPro) {
      showPreview([chordProToSong(chordPro)], "ChordPro");
      return;
    }
    const result = trimmed.startsWith("{")
      ? parseSongFile(trimmed)
      : parseSongText(trimmed);
    if (!result.ok) {
      setPreview(null);
      setFeedback({ kind: "erro", message: result.error });
      return;
    }
    showPreview(result.songs, result.source);
  };

  const previewFile = async (file: File) => {
    const sizeError = checkImportFileSize(file, MAX_FILE_BYTES);
    if (sizeError) {
      setPreview(null);
      setFeedback({ kind: "erro", message: sizeError });
      return;
    }
    const name = file.name.toLowerCase();
    // D41: formatos externos (OpenLyrics/PowerPoint/PDF) são binários
    // ou XML — leitura por bytes, prévia igual à dos demais.
    if (
      name.endsWith(".xml") ||
      name.endsWith(".pptx") ||
      name.endsWith(".pdf")
    ) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const result = await parseExternalSongFile(file.name, bytes);
        if (!result.ok) {
          setPreview(null);
          setFeedback({ kind: "erro", message: result.error });
          return;
        }
        showPreview(
          result.songs,
          result.source === "openlyrics"
            ? "OpenLyrics"
            : result.source === "pptx"
              ? "PowerPoint"
              : "PDF",
        );
      } catch {
        setFeedback({
          kind: "erro",
          message: "Não consegui ler este arquivo.",
        });
      }
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFeedback({ kind: "erro", message: "Não consegui ler este arquivo." });
      return;
    }
    // D37: arquivo ChordPro (.cho/.chordpro ou .txt com diretivas).
    const chordPro = parseChordPro(text);
    if (chordPro) {
      showPreview([chordProToSong(chordPro)], "ChordPro");
      return;
    }
    const isJson =
      name.endsWith(".json") || text.trim().startsWith("{");
    const result = isJson
      ? parseSongFile(text)
      : parseSongText(text, file.name.replace(/\.[^.]+$/, ""));
    if (!result.ok) {
      setPreview(null);
      setFeedback({ kind: "erro", message: result.error });
      return;
    }
    showPreview(result.songs, result.source === "json" ? "arquivo JSON" : "texto");
  };

  const confirm = (mode: "somente-novas" | "todas-como-copia") => {
    if (!preview) return;
    const { songs, skipped } = prepareImport(preview.songs, existing, mode);
    onImport(songs, skipped.length);
    setPreview(null);
    setPasted("");
    setFeedback({
      kind: "ok",
      message:
        songs.length > 0
          ? `${songs.length} música(s) importada(s)` +
            (skipped.length > 0
              ? `; ${skipped.length} duplicada(s) pulada(s).`
              : ".")
          : "Nenhuma música nova para importar — todas já existiam.",
    });
  };

  return (
    <Card as="section" className="mt-6">
      <CardTitle>Importar músicas</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Cole o texto de uma música (primeira linha é o título, ou use o
        cabeçalho exportado pelo LouvorPro) ou escolha um arquivo seu:{" "}
        <strong>.txt</strong>, <strong>.json</strong>,{" "}
        <strong>ChordPro</strong> (.cho/.chordpro, com cifras),{" "}
        <strong>OpenLyrics</strong> (.xml), <strong>PowerPoint</strong>{" "}
        (.pptx) ou <strong>PDF</strong>. Você confere a prévia antes —
        duplicadas são sinalizadas e nada é sobrescrito. Só entra
        conteúdo que você fornecer.
      </p>
      <Textarea
        label="Texto da música para importar"
        labelHidden
        className="min-h-32"
        placeholder={"Título da música\n[Verso]\nPrimeira frase\n[Refrão]\nFrase do refrão"}
        value={pasted}
        onChange={(event) => setPasted(event.target.value)}
      />
      <div className="mt-3 flex flex-wrap gap-3">
        <Button disabled={!pasted.trim()} onClick={previewPasted}>
          Conferir texto colado
        </Button>
        <Button onClick={() => fileInputRef.current?.click()}>
          Escolher arquivo
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.json,.cho,.chordpro,.xml,.pptx,.pdf,text/plain,application/json"
          className="hidden"
          aria-label="Arquivo de música para importar"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void previewFile(file);
          }}
        />
      </div>

      {preview && (
        <div className="mt-4 rounded-cartao border border-linha bg-superficie-fundo p-4">
          <p className="font-bold text-texto">
            Prévia da importação ({preview.songs.length} música(s), via{" "}
            {preview.source})
          </p>
          <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto text-sm">
            {preview.songs.map((song) => {
              const duplicate = preview.duplicates.some(
                (item) => item.id === song.id,
              );
              return (
                <li
                  key={song.id}
                  className="flex flex-wrap items-center gap-2 text-texto-secundario"
                >
                  <span className="font-semibold text-texto">{song.title}</span>
                  {song.artist && <span>· {song.artist}</span>}
                  <span>· {song.phrases.length} frases</span>
                  {duplicate && <Badge tone="alerta">já existe</Badge>}
                </li>
              );
            })}
          </ul>
          {preview.duplicates.length > 0 && (
            <p className="mt-2 text-sm text-texto-suave">
              {preview.duplicates.length} já existe(m) na biblioteca (mesmo
              título e intérprete). Importar só as novas pula as duplicadas;
              importar todas traz as duplicadas como cópia, sem apagar nada.
            </p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" onClick={() => confirm("somente-novas")}>
              {preview.duplicates.length > 0
                ? "Importar só as novas"
                : "Importar"}
            </Button>
            {preview.duplicates.length > 0 && (
              <Button onClick={() => confirm("todas-como-copia")}>
                Importar todas como cópia
              </Button>
            )}
            <Button variant="ghost" onClick={() => setPreview(null)}>
              Cancelar
            </Button>
          </div>
        </div>
      )}

      {feedback && (
        <Alert
          tone={feedback.kind === "erro" ? "perigo" : "sucesso"}
          className="mt-4"
          onDismiss={() => setFeedback(null)}
        >
          {feedback.message}
        </Alert>
      )}
    </Card>
  );
}
