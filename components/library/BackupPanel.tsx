"use client";

import { useRef, useState } from "react";
import {
  backupFileName,
  parseBackup,
  serializeBackup,
  type BackupData,
} from "@/lib/backup";
import { Alert, Button, Card, CardTitle } from "@/components/ui";

/** Exportação/importação de backup JSON validado (Fase 1 da evolução). */
export function BackupPanel({
  data,
  onImport,
}: {
  data: BackupData;
  onImport: (data: BackupData) => void;
}) {
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const exportBackup = () => {
    try {
      const blob = new Blob([serializeBackup(data)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = backupFileName();
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setFeedback({
        kind: "ok",
        message: `Backup exportado com ${data.songs.length} música(s), ${data.services.length} culto(s) e ${data.settings.customThemes.length} tema(s) personalizado(s) (arquivo de fundo local não vai no backup). Guarde o arquivo em lugar seguro.`,
      });
    } catch {
      setFeedback({
        kind: "erro",
        message: "Não consegui gerar o arquivo de backup neste navegador.",
      });
    }
  };

  const importBackup = async (file: File) => {
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFeedback({ kind: "erro", message: "Não consegui ler este arquivo." });
      return;
    }
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    const confirmed = window.confirm(
      `Importar backup com ${parsed.data.songs.length} música(s), ${parsed.data.services.length} culto(s) e ${parsed.data.settings.customThemes.length} tema(s) personalizado(s)?\n\nIsso substitui as músicas, os cultos, os temas e as preferências atuais neste navegador.`,
    );
    if (!confirmed) {
      setFeedback({ kind: "ok", message: "Importação cancelada. Nada foi alterado." });
      return;
    }
    onImport(parsed.data);
    setFeedback({
      kind: "ok",
      message: `Backup importado: ${parsed.data.songs.length} música(s), ${parsed.data.services.length} culto(s) e ${parsed.data.settings.customThemes.length} tema(s) restaurados. Fundo de mídia local pede o arquivo de novo no estúdio de temas.`,
    });
  };

  return (
    <Card as="section" className="mt-6">
      <CardTitle>Backup</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Exporte um arquivo com músicas, cultos, temas e preferências para guardar
        fora do navegador, ou restaure um backup exportado antes. Importar
        substitui os dados atuais — o arquivo é validado antes e você
        confirma a troca.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={exportBackup}>Exportar backup</Button>
        <Button onClick={() => fileInputRef.current?.click()}>
          Importar backup
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Arquivo de backup do LouvorPro"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importBackup(file);
          }}
        />
      </div>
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
