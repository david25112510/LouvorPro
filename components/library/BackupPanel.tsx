"use client";

import { useRef, useState } from "react";
import {
  backupFileName,
  parseBackup,
  serializeBackup,
  type BackupData,
} from "@/lib/backup";
import { btn } from "@/components/ui/styles";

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
        message: `Backup exportado com ${data.songs.length} música(s). Guarde o arquivo em lugar seguro.`,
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
      `Importar backup com ${parsed.data.songs.length} música(s) e setlist de ${parsed.data.setlist.length} item(ns)?\n\nIsso substitui as músicas, o setlist e as preferências atuais neste navegador.`,
    );
    if (!confirmed) {
      setFeedback({ kind: "ok", message: "Importação cancelada. Nada foi alterado." });
      return;
    }
    onImport(parsed.data);
    setFeedback({
      kind: "ok",
      message: `Backup importado: ${parsed.data.songs.length} música(s) restauradas.`,
    });
  };

  return (
    <section className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
      <h2 className="mb-1 text-lg font-bold">Backup</h2>
      <p className="mb-4 text-sm text-white/50">
        Exporte um arquivo com músicas, setlist e preferências para guardar
        fora do navegador, ou restaure um backup exportado antes. Importar
        substitui os dados atuais — o arquivo é validado antes e você
        confirma a troca.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={btn} onClick={exportBackup}>
          Exportar backup
        </button>
        <button
          type="button"
          className={btn}
          onClick={() => fileInputRef.current?.click()}
        >
          Importar backup
        </button>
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
        <p
          role={feedback.kind === "erro" ? "alert" : "status"}
          className={`mt-3 ${feedback.kind === "erro" ? "text-red-300" : "text-emerald-300"}`}
        >
          {feedback.message}
        </p>
      )}
    </section>
  );
}
