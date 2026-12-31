/** Confere os bytes antes de materializar o arquivo na memória. */
export function checkImportFileSize(file: Pick<File, "size">, maxBytes: number): string | null {
  return Number.isSafeInteger(file.size) && file.size >= 0 && file.size <= maxBytes
    ? null : `Arquivo acima do limite de ${Math.round(maxBytes / 1024 / 1024)} MB. Nada foi importado.`;
}
