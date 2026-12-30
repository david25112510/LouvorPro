/**
 * Adapta exclusivamente a página de privacidade na cópia temporária.
 * O checkout do Git no Windows pode usar CRLF; preserve a terminação
 * de linha original, sem mudar a página web nem outras rotas dinâmicas.
 * @param {string} source
 */
export function staticPrivacyPage(source) {
  return source.replace(
    /^export const dynamic = "force-dynamic";(\r?\n)/m,
    (_line, eol) =>
      `// Desktop (Fase 20): página estática — sem servidor, o canal do${eol}` +
      `// encarregado é declarado não configurado (docs/DESKTOP.md).${eol}`,
  );
}
