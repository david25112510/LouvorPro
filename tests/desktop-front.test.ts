import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { staticPrivacyPage } from "../scripts/desktop-front-privacy.mjs";

const route = readFileSync("app/privacidade/page.tsx", "utf8").replace(/\r\n/g, "\n");

for (const [name, eol] of [["LF", "\n"], ["CRLF", "\r\n"]] as const) {
  test(`desktop: torna privacidade estática com checkout ${name}`, () => {
    const source = route.replace(/\n/g, eol);
    assert.ok(source.includes('export const dynamic = "force-dynamic";'));
    const adjusted = staticPrivacyPage(source);
    assert.ok(!adjusted.includes('"force-dynamic"'));
    const replacement = `// Desktop (Fase 20): página estática — sem servidor, o canal do${eol}` +
      `// encarregado é declarado não configurado (docs/DESKTOP.md).${eol}`;
    // Confere que todo o conteúdo da página continua idêntico, salvo
    // a configuração de renderização da cópia desktop.
    assert.equal(adjusted.replace(replacement, `export const dynamic = "force-dynamic";${eol}`), source);
  });
}
