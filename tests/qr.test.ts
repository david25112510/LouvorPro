import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { QrCode } from "../components/follow/QrCode";
import { buildEventIcs, buildPixPayload } from "../lib/pix-event";
import {
  encodeQr,
  qrByteCapacity,
  qrFormatBits,
  qrSvgPath,
  qrVersionBits,
  type QrMatrix,
} from "../lib/qr";

/**
 * QR local (D31): codificador próprio (byte/UTF-8, correção M,
 * versões 1–20) sem dependência e sem serviço externo. A prova
 * aqui é estrutural + decodificação independente dentro do teste:
 * extrai os codewords da matriz (desmascara, desintercala),
 * confere a síndrome Reed–Solomon zerada e o conteúdo de volta.
 * Na implementação, a matriz foi ainda conferida contra uma
 * biblioteca de referência e decodificada por leitor real
 * (OpenCV) fora da suíte — registro em docs/DECISIONS.md (D31).
 */

// Tabela do padrão (nível M) espelhada para desintercalar no teste.
const BLOCKS: Record<number, { groups: [number, number][]; ec: number }> = {
  1: { groups: [[1, 16]], ec: 10 },
  2: { groups: [[1, 28]], ec: 16 },
  3: { groups: [[1, 44]], ec: 26 },
  4: { groups: [[2, 32]], ec: 18 },
  5: { groups: [[2, 43]], ec: 24 },
  6: { groups: [[4, 27]], ec: 16 },
  7: { groups: [[4, 31]], ec: 18 },
  8: { groups: [[2, 38], [2, 39]], ec: 22 },
  9: { groups: [[3, 36], [2, 37]], ec: 22 },
  10: { groups: [[4, 43], [1, 44]], ec: 26 },
  11: { groups: [[1, 50], [4, 51]], ec: 30 },
  12: { groups: [[6, 36], [2, 37]], ec: 22 },
  13: { groups: [[8, 37], [1, 38]], ec: 22 },
  14: { groups: [[4, 40], [5, 41]], ec: 24 },
  15: { groups: [[5, 41], [5, 42]], ec: 24 },
  16: { groups: [[7, 45], [3, 46]], ec: 28 },
  17: { groups: [[10, 46], [1, 47]], ec: 28 },
  18: { groups: [[9, 43], [4, 44]], ec: 26 },
  19: { groups: [[3, 44], [11, 45]], ec: 26 },
  20: { groups: [[3, 41], [13, 42]], ec: 26 },
};
const ALIGNMENT: Record<number, number[]> = {
  1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
  6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70],
  16: [6, 26, 50, 74],
  17: [6, 30, 54, 78],
  18: [6, 30, 56, 82],
  19: [6, 30, 58, 86],
  20: [6, 34, 62, 90],
};

const MASKS: ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0,
  (_x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function isFunctionModule(qr: QrMatrix, x: number, y: number): boolean {
  const { size, version } = qr;
  if (x < 9 && y < 9) return true;
  if (x >= size - 8 && y < 9) return true;
  if (x < 9 && y >= size - 8) return true;
  if (x === 6 || y === 6) return true;
  if (version >= 7) {
    if (x >= size - 11 && x < size - 8 && y < 6) return true;
    if (y >= size - 11 && y < size - 8 && x < 6) return true;
  }
  const centers = ALIGNMENT[version];
  for (const cy of centers) {
    for (const cx of centers) {
      const corner =
        (cx === centers[0] && cy === centers[0]) ||
        (cx === centers[centers.length - 1] && cy === centers[0]) ||
        (cx === centers[0] && cy === centers[centers.length - 1]);
      if (corner) continue;
      if (Math.abs(x - cx) <= 2 && Math.abs(y - cy) <= 2) return true;
    }
  }
  return false;
}

function readMask(qr: QrMatrix): number {
  // Primeira cópia do formato: bit i na posição i da lista.
  const positions: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  let format = 0;
  positions.forEach(([x, y], i) => {
    if (qr.modules[y][x]) format |= 1 << i;
  });
  const data = (format ^ 0b101010000010010) >>> 10;
  assert.equal(data >>> 3, 0, "nível de correção M (00)");
  return data & 0b111;
}

function extractCodewords(qr: QrMatrix): number[] {
  const mask = readMask(qr);
  const bits: number[] = [];
  for (let right = qr.size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < qr.size; vertical += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? qr.size - 1 - vertical : vertical;
        if (isFunctionModule(qr, x, y)) continue;
        let dark = qr.modules[y][x];
        if (MASKS[mask](x, y)) dark = !dark;
        bits.push(dark ? 1 : 0);
      }
    }
  }
  const codewords: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | bits[i + j];
    codewords.push(byte);
  }
  return codewords;
}

// Galois para conferir a síndrome (polinômio avaliado nas raízes).
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let value = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = value;
    GF_LOG[value] = i;
    value <<= 1;
    if (value & 0x100) value ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255];
}
function gfMul(a: number, b: number): number {
  return a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function decodePayload(qr: QrMatrix): string {
  const sequence = extractCodewords(qr);
  const spec = BLOCKS[qr.version];
  const blockSizes: number[] = [];
  for (const [count, perBlock] of spec.groups) {
    for (let i = 0; i < count; i += 1) blockSizes.push(perBlock);
  }
  const dataTotal = blockSizes.reduce((a, b) => a + b, 0);
  // Desintercala dados e correção.
  const blocks = blockSizes.map((size) => ({
    data: new Array<number>(size),
    ec: new Array<number>(spec.ec),
  }));
  let index = 0;
  const maxData = Math.max(...blockSizes);
  for (let i = 0; i < maxData; i += 1) {
    blocks.forEach((block, b) => {
      if (i < blockSizes[b]) block.data[i] = sequence[index++];
    });
  }
  for (let i = 0; i < spec.ec; i += 1) {
    blocks.forEach((block) => {
      block.ec[i] = sequence[index++];
    });
  }
  assert.equal(index, dataTotal + spec.ec * blocks.length);
  // Síndrome zerada: dados+correção avaliados em α^0..α^(ec−1) = 0.
  for (const block of blocks) {
    const codeword = [...block.data, ...block.ec];
    for (let root = 0; root < spec.ec; root += 1) {
      let result = 0;
      for (const byte of codeword) {
        result = gfMul(result, GF_EXP[root]) ^ byte;
      }
      assert.equal(result, 0, `síndrome na raiz ${root}`);
    }
  }
  // Conteúdo: modo byte + contador + bytes + preenchimento EC/11.
  const data = blocks.flatMap((block) => block.data);
  const bits: number[] = [];
  for (const byte of data) {
    for (let i = 7; i >= 0; i -= 1) bits.push((byte >>> i) & 1);
  }
  const read = (from: number, length: number) =>
    bits.slice(from, from + length).reduce((acc, bit) => (acc << 1) | bit, 0);
  assert.equal(read(0, 4), 0b0100, "modo byte");
  const countBits = qr.version < 10 ? 8 : 16;
  const length = read(4, countBits);
  const bytes = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) {
    bytes[i] = read(4 + countBits + i * 8, 8);
  }
  return new TextDecoder().decode(bytes);
}

test("capacidades byte/M das versões 1–20 são as da tabela do padrão", () => {
  assert.deepEqual(
    Array.from({ length: 20 }, (_, i) => i + 1).map(qrByteCapacity),
    [14, 26, 42, 62, 84, 106, 122, 152, 180, 213, 251, 287, 331, 362, 412, 450, 504, 560, 624, 666],
  );
});

test("formato e versão: âncoras conhecidas e BCH divisível", () => {
  assert.equal(qrFormatBits(0).toString(2).padStart(15, "0"), "101010000010010");
  assert.equal(
    qrVersionBits(7).toString(2).padStart(18, "0"),
    "000111110010010100",
  );
  for (let mask = 0; mask < 8; mask += 1) {
    let value = qrFormatBits(mask) ^ 0b101010000010010;
    const generator = 0b10100110111;
    for (let i = 14; i >= 10; i -= 1) {
      if ((value >>> i) & 1) value ^= generator << (i - 10);
    }
    assert.equal(value, 0, `formato da máscara ${mask} divisível`);
  }
});

test("estrutura: localização, temporização, módulo escuro, alinhamento", () => {
  const qr = encodeQr("http://192.168.0.10:3000/acompanhar")!;
  assert.equal(qr.version, 3);
  assert.equal(qr.size, 29);
  // Padrões de localização (centro escuro, anel claro, borda escura).
  for (const [cx, cy] of [[3, 3], [25, 3], [3, 25]] as const) {
    assert.equal(qr.modules[cy][cx], true);
    assert.equal(qr.modules[cy - 2][cx], false);
    assert.equal(qr.modules[cy - 3][cx], true);
  }
  // Temporização alterna entre os padrões.
  assert.equal(qr.modules[6][8], true);
  assert.equal(qr.modules[6][9], false);
  assert.equal(qr.modules[8][6], true);
  // Módulo escuro fixo e separador claro.
  assert.equal(qr.modules[qr.size - 8][8], true);
  assert.equal(qr.modules[7][0], false);
  // Alinhamento da v3 no centro (22,22).
  assert.equal(qr.modules[22][22], true);
  assert.equal(qr.modules[21][22], false);
  assert.equal(qr.modules[20][22], true);
});

test("ida e volta: matriz decodifica de volta ao texto (v1–v20)", () => {
  const samples = [
    "HELLO WORLD",
    "http://192.168.0.10:3000/acompanhar",
    "https://louvor.exemplo.org/acompanhar?sala=abcdefghjkmnpqrs",
    "A".repeat(100),
    "LouvorPro — letra no celular çãõ",
    "x".repeat(213),
  ];
  for (const sample of samples) {
    const qr = encodeQr(sample)!;
    assert.equal(decodePayload(qr), sample, sample.slice(0, 40));
  }
});

test("menor versão que couber; vazio/longo demais devolve null", () => {
  assert.equal(encodeQr("a".repeat(14))?.version, 1);
  assert.equal(encodeQr("a".repeat(15))?.version, 2);
  assert.equal(encodeQr("a".repeat(213))?.version, 10);
  assert.equal(encodeQr("a".repeat(214))?.version, 11);
  assert.equal(encodeQr("a".repeat(666))?.version, 20);
  assert.equal(encodeQr("a".repeat(667)), null);
  assert.equal(encodeQr(""), null);
  // UTF-8 multibyte conta bytes, não caracteres.
  assert.equal(encodeQr("ç".repeat(8))?.version, 2);
});

test("SVG: viewBox com zona de silêncio e caminho dos módulos", () => {
  const qr = encodeQr("http://10.0.0.5:3000/acompanhar")!;
  const { viewBox, path } = qrSvgPath(qr);
  assert.equal(viewBox, `0 0 ${qr.size + 8} ${qr.size + 8}`);
  assert.ok(path.startsWith("M4 4h7v1h-7z"), "primeira fileira do padrão");
  assert.ok(path.length > 200);
});

test("todas as versões novas: limites e decodificação com síndrome zero", () => {
  for (let version = 11; version <= 20; version += 1) {
    for (const length of [qrByteCapacity(version - 1) + 1, qrByteCapacity(version)]) {
      const payload = "a".repeat(length);
      const qr = encodeQr(payload)!;
      assert.equal(qr.version, version);
      assert.equal(decodePayload(qr), payload, `v${version} / ${length} bytes`);
    }
  }
});

test("evento iCalendar e Pix longos cabem no QR sem perder dados", () => {
  const payloads = [
    buildEventIcs({ title: "Culto", startsAt: "2027-01-01T20:00:00-03:00" }),
    buildEventIcs({
      title: "Celebração comunitária da família e encontro de gratidão em Contagem",
      startsAt: "2027-01-01T20:00:00-03:00",
      location: "Avenida de Exemplo, 1234 — bairro São Sebastião, Contagem, Minas Gerais",
      description: "Programação especial de boas-vindas e confraternização.",
      url: "https://exemplo.org/agenda",
    }),
    buildPixPayload({
      key: "a".repeat(59) + "@example.org",
      name: "RECEBEDOR DE TESTE EXEMPLO",
      city: "BELO HORIZONTE",
      amountCents: 123456789,
      txid: "ABCDEFGHIJKLMN12345678901",
    }),
  ];
  for (const payload of payloads) {
    assert.ok(new TextEncoder().encode(payload).length > 213);
    const qr = encodeQr(payload);
    assert.ok(qr, "payload completo deve caber");
    assert.equal(decodePayload(qr), payload);
    // O componente real utilizado pelo telão deve desenhar o QR, não
    // cair no aviso de conteúdo longo. Conferimos também o caminho SVG.
    const markup = renderToStaticMarkup(createElement(QrCode, {
      value: payload, label: "QR do culto", size: 320,
    }));
    assert.match(markup, /<svg[^>]+aria-label="QR do culto"/);
    assert.ok(markup.includes(qrSvgPath(qr).path));
  }
});

test("componente QR não oferece um link inexistente para Pix ou agenda", () => {
  const markup = renderToStaticMarkup(createElement(QrCode, {
    value: "a".repeat(667), label: "QR de evento",
  }));
  assert.match(markup, /Conteúdo longo demais/);
  assert.doesNotMatch(markup, /<svg|link copiável/);
});
