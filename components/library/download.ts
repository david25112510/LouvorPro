"use client";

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
