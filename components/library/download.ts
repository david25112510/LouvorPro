"use client";

import { saveTextFileNative } from "@/lib/platform/desktop";

/** Baixa um arquivo de texto/JSON gerado no navegador (exportações). */
export function downloadTextFile(
  fileName: string,
  content: string,
  type: "application/json" | "text/plain",
): boolean {
  try {
    const blob = new Blob([content], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

/**
 * Salva um arquivo de texto onde o operador escolher (Fase 20):
 * no aplicativo Windows, diálogo nativo "Salvar como"; na web, o
 * download de sempre. Devolve "cancelado" quando o operador fecha o
 * diálogo sem salvar (não é erro) e false só em falha de verdade.
 */
export async function saveTextFile(
  fileName: string,
  content: string,
  type: "application/json" | "text/plain",
): Promise<boolean | "cancelado"> {
  const native = await saveTextFileNative({
    fileName,
    content,
    filterName: type === "application/json" ? "Arquivo JSON" : "Arquivo de texto",
    extensions: [type === "application/json" ? "json" : "txt"],
  });
  if (native === "salvo") return true;
  if (native === "cancelado") return "cancelado";
  return downloadTextFile(fileName, content, type);
}
