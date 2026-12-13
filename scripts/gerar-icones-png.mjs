/**
 * Gera os ícones PNG do PWA (192/512 + maskable) a partir dos SVG
 * oficiais em public/icons/. Os SVG já bastam para o manifest; os PNG
 * são um reforço para navegadores que exigem raster na instalação.
 *
 * Requer um rasterizador SVG no PATH: rsvg-convert, inkscape ou
 * ImageMagick (magick/convert). Sem nenhum deles, o script avisa e
 * sai sem gerar nada — o app continua funcionando só com SVG.
 *
 * Uso: node scripts/gerar-icones-png.mjs
 * Os PNG gerados são binários: entram no repositório por commit git
 * comum (o push de snapshot do conector só aceita UTF-8).
 */

import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const alvos = [
  { svg: "public/icons/icon.svg", png: "public/icons/icon-192.png", tamanho: 192 },
  { svg: "public/icons/icon.svg", png: "public/icons/icon-512.png", tamanho: 512 },
  {
    svg: "public/icons/icon-maskable.svg",
    png: "public/icons/icon-maskable-512.png",
    tamanho: 512,
  },
];

function tem(comando) {
  return spawnSync("which", [comando], { encoding: "utf8" }).status === 0;
}

function gerar({ svg, png, tamanho }) {
  const entrada = join(raiz, svg);
  const saida = join(raiz, png);
  if (!existsSync(entrada)) throw new Error(`SVG não encontrado: ${svg}`);
  if (tem("rsvg-convert")) {
    execFileSync("rsvg-convert", ["-w", String(tamanho), "-h", String(tamanho), entrada, "-o", saida]);
  } else if (tem("inkscape")) {
    execFileSync("inkscape", [entrada, `--export-type=png`, `--export-filename=${saida}`, `-w`, String(tamanho), `-h`, String(tamanho)]);
  } else if (tem("magick")) {
    execFileSync("magick", ["-background", "none", "-resize", `${tamanho}x${tamanho}`, entrada, saida]);
  } else if (tem("convert")) {
    execFileSync("convert", ["-background", "none", "-resize", `${tamanho}x${tamanho}`, entrada, saida]);
  } else {
    return false;
  }
  console.log(`gerado ${png} (${tamanho}x${tamanho})`);
  return true;
}

let gerou = false;
for (const alvo of alvos) gerou = gerar(alvo) || gerou;
if (!gerou) {
  console.error(
    "Nenhum rasterizador SVG encontrado (rsvg-convert, inkscape ou ImageMagick). " +
      "Instale um deles e rode de novo — ou siga só com os ícones SVG do manifest.",
  );
  process.exit(1);
}
console.log(
  "Pronto. Para usar os PNG, adicione-os ao manifest.webmanifest e commite os binários via git.",
);
