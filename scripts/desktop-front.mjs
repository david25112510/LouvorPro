#!/usr/bin/env node
/**
 * Front-end do aplicativo Windows (Fase 20, decisão D29).
 *
 * Monta uma cópia temporária do fonte SEM as rotas de servidor
 * (app/api/** e proxy.ts — no desktop não há servidor local), roda a
 * exportação estática do Next (LOUVORPRO_DESKTOP=1, ver
 * next.config.ts) reaproveitando o node_modules do projeto e entrega
 * o resultado em out/ na raiz, que é o `frontendDist` do Tauri
 * (src-tauri/tauri.conf.json).
 *
 * Nada é apagado nem alterado no repositório: a cópia vive em
 * .desktop-front/ (ignorada pelo git), é limpa ao final e o build
 * web continua exatamente como era. Único ajuste dentro da CÓPIA:
 * app/privacidade/page.tsx perde o `force-dynamic` (o canal do
 * encarregado vem de variável de ambiente do servidor; no desktop a
 * página é estática e declara o canal não configurado, como já faz
 * sem as variáveis). Se outra página ganhar force-dynamic, este
 * script falha alto em vez de gerar um desktop quebrado em silêncio.
 *
 * Uso: npm run desktop:front [-- --keep]  (--keep mantém a cópia
 * temporária para depurar o build estático).
 */
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const staging = join(root, ".desktop-front");
const output = join(root, "out");
const keep = process.argv.includes("--keep");

/** Pastas/arquivos do fonte que entram na cópia desktop. */
const INCLUDE = [
  "app",
  "components",
  "hooks",
  "lib",
  "public",
  "package.json",
  "next.config.ts",
  "tsconfig.json",
  "postcss.config.mjs",
];

/** Caminhos relativos que NUNCA entram (servidor, segredo, artefato). */
const EXCLUDE = new Set([
  join("app", "api"),
  "proxy.ts",
  ".env",
  "node_modules",
  ".next",
  "out",
  "src-tauri",
]);

function fail(message) {
  console.error(`\n[desktop:front] ERRO: ${message}`);
  process.exit(1);
}

if (!existsSync(join(root, "node_modules", "next"))) {
  fail("node_modules não encontrado — rode `npm install` antes.");
}

const apiBase = process.env.NEXT_PUBLIC_LOUVORPRO_API_BASE?.trim();
if (apiBase) {
  console.warn(
    `[desktop:front] NEXT_PUBLIC_LOUVORPRO_API_BASE=${apiBase}\n` +
      "  Lembrete: a origem exata dessa API também precisa entrar no\n" +
      "  connect-src de src-tauri/tauri.conf.json, senão a CSP do\n" +
      "  aplicativo bloqueia as chamadas (docs/DESKTOP.md).",
  );
}

// ------------------------------------------------------------ cópia limpa
rmSync(staging, { recursive: true, force: true });
mkdirSync(staging, { recursive: true });

for (const entry of INCLUDE) {
  const from = join(root, entry);
  if (!existsSync(from)) fail(`fonte esperado não encontrado: ${entry}`);
  cpSync(from, join(staging, entry), {
    recursive: true,
    filter: (source) => {
      const rel = relative(root, source);
      if (EXCLUDE.has(rel)) return false;
      // Nenhum .env* entra na cópia, em pasta nenhuma.
      const base = rel.split(sep).pop() ?? "";
      if (base.startsWith(".env")) return false;
      return true;
    },
  });
}

// node_modules reaproveitado por link (junction no Windows, sem admin).
symlinkSync(
  join(root, "node_modules"),
  join(staging, "node_modules"),
  process.platform === "win32" ? "junction" : "dir",
);

// Cache do Next (fonte Archivo embutida etc.) quando já existe:
// acelera e permite recompilar o front sem rede depois da 1ª vez.
const nextCache = join(root, ".next", "cache");
if (existsSync(nextCache)) {
  mkdirSync(join(staging, ".next"), { recursive: true });
  cpSync(nextCache, join(staging, ".next", "cache"), { recursive: true });
}

// ------------------------------------------- privacidade estática na cópia
const privacyPage = join(staging, "app", "privacidade", "page.tsx");
if (existsSync(privacyPage)) {
  const source = readFileSync(privacyPage, "utf8");
  const adjusted = source.replace(
    /export const dynamic = "force-dynamic";\n/,
    "// Desktop (Fase 20): página estática — sem servidor, o canal do\n" +
      "// encarregado é declarado não configurado (docs/DESKTOP.md).\n",
  );
  if (adjusted !== source) writeFileSync(privacyPage, adjusted);
}

// Nenhuma outra página dinâmica pode passar em silêncio.
function scanForceDynamic(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) scanForceDynamic(path);
    else if (/\.(ts|tsx)$/.test(entry.name)) {
      if (readFileSync(path, "utf8").includes('"force-dynamic"')) {
        fail(
          `${relative(staging, path)} usa force-dynamic e não exporta ` +
            "estático. Trate a rota no desktop antes de compilar " +
            "(docs/DESKTOP.md).",
        );
      }
    }
  }
}
scanForceDynamic(join(staging, "app"));

// ------------------------------------------------------------- build Next
console.log("[desktop:front] exportando o front estático (Next)…");
const nextBin = join(root, "node_modules", "next", "dist", "bin", "next");
const build = spawnSync(process.execPath, [nextBin, "build"], {
  cwd: staging,
  stdio: "inherit",
  env: {
    ...process.env,
    LOUVORPRO_DESKTOP: "1",
    NEXT_TELEMETRY_DISABLED: "1",
  },
});
if (build.status !== 0) {
  fail(
    `next build (estático) saiu com código ${build.status}. ` +
      (keep ? "A cópia ficou em .desktop-front/ para depurar." : "Rode com --keep para inspecionar a cópia."),
  );
}

const stagedOut = join(staging, "out");
if (!existsSync(join(stagedOut, "index.html"))) {
  fail("a exportação não gerou out/index.html.");
}

// ------------------------------------------------------- entrega em out/
rmSync(output, { recursive: true, force: true });
cpSync(stagedOut, output, { recursive: true });

const expected = [
  "index.html",
  join("projecao", "index.html"),
  join("projecao", "palco", "index.html"),
  join("projecao", "transmissao", "index.html"),
  join("projecao", "celular", "index.html"),
  join("privacidade", "index.html"),
];
for (const file of expected) {
  if (!existsSync(join(output, file))) {
    fail(`rota esperada ausente na exportação: ${file}`);
  }
}
const bibleBooks = readdirSync(join(output, "biblia")).filter((name) =>
  name.endsWith(".json"),
).length;
if (bibleBooks === 0) fail("public/biblia não chegou à exportação.");

function dirSize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(path) : statSync(path).size;
  }
  return total;
}

if (!keep) rmSync(staging, { recursive: true, force: true });

console.log(
  `[desktop:front] pronto: out/ com operador, projeção e saídas, ` +
    `${bibleBooks} livros da Bíblia, ` +
    `${(dirSize(output) / 1024 / 1024).toFixed(1)} MB no total.`,
);
