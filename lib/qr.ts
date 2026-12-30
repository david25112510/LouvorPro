/**
 * QR code gerado localmente (decisão D31 — letra no celular).
 *
 * Implementação própria mínima e auditável do padrão QR
 * (ISO/IEC 18004): modo byte (UTF-8), nível de correção M,
 * versões 1–20 (até 666 bytes — inclui Pix e eventos iCalendar), máscara escolhida pela menor penalidade
 * das regras do padrão. Nenhuma dependência nova e nenhuma chamada
 * a serviço externo de QR: o endereço da igreja nunca sai do
 * computador do operador para virar imagem.
 *
 * Por que não uma biblioteca: o uso é local (endereço no painel/telão,
 * Pix e calendário), a superfície é pequena e testável (estrutura,
 * BCH de formato/versão, Reed–Solomon, vetores conhecidos em
 * tests/qr.test.ts) e dependência nova num produto que roda
 * offline na igreja é custo de auditoria sem benefício aqui.
 * Limite declarado: sem modos numérico/alfanumérico/kanji, sem
 * ECI e sem versões acima de 20 — texto longo demais devolve
 * `null` e a interface sinaliza o limite sem truncar o conteúdo.
 */

export interface QrMatrix {
  version: number;
  /** Lado da matriz em módulos (sem zona de silêncio). */
  size: number;
  /** modules[y][x] — true = módulo escuro. */
  modules: boolean[][];
}

interface VersionSpec {
  /** Codewords de dados por bloco: [quantidade de blocos, dados/bloco]. */
  groups: [number, number][];
  /** Codewords de correção por bloco (nível M). */
  ecPerBlock: number;
  alignmentCenters: number[];
  remainderBits: number;
}

// Tabela do padrão para o nível M, versões 1–20.
const VERSIONS: VersionSpec[] = [
  { groups: [[1, 16]], ecPerBlock: 10, alignmentCenters: [], remainderBits: 0 },
  { groups: [[1, 28]], ecPerBlock: 16, alignmentCenters: [6, 18], remainderBits: 7 },
  { groups: [[1, 44]], ecPerBlock: 26, alignmentCenters: [6, 22], remainderBits: 7 },
  { groups: [[2, 32]], ecPerBlock: 18, alignmentCenters: [6, 26], remainderBits: 7 },
  { groups: [[2, 43]], ecPerBlock: 24, alignmentCenters: [6, 30], remainderBits: 7 },
  { groups: [[4, 27]], ecPerBlock: 16, alignmentCenters: [6, 34], remainderBits: 7 },
  { groups: [[4, 31]], ecPerBlock: 18, alignmentCenters: [6, 22, 38], remainderBits: 0 },
  { groups: [[2, 38], [2, 39]], ecPerBlock: 22, alignmentCenters: [6, 24, 42], remainderBits: 0 },
  { groups: [[3, 36], [2, 37]], ecPerBlock: 22, alignmentCenters: [6, 26, 46], remainderBits: 0 },
  { groups: [[4, 43], [1, 44]], ecPerBlock: 26, alignmentCenters: [6, 28, 50], remainderBits: 0 },
  { groups: [[1, 50], [4, 51]], ecPerBlock: 30, alignmentCenters: [6, 30, 54], remainderBits: 0 },
  { groups: [[6, 36], [2, 37]], ecPerBlock: 22, alignmentCenters: [6, 32, 58], remainderBits: 0 },
  { groups: [[8, 37], [1, 38]], ecPerBlock: 22, alignmentCenters: [6, 34, 62], remainderBits: 0 },
  { groups: [[4, 40], [5, 41]], ecPerBlock: 24, alignmentCenters: [6, 26, 46, 66], remainderBits: 3 },
  { groups: [[5, 41], [5, 42]], ecPerBlock: 24, alignmentCenters: [6, 26, 48, 70], remainderBits: 3 },
  { groups: [[7, 45], [3, 46]], ecPerBlock: 28, alignmentCenters: [6, 26, 50, 74], remainderBits: 3 },
  { groups: [[10, 46], [1, 47]], ecPerBlock: 28, alignmentCenters: [6, 30, 54, 78], remainderBits: 3 },
  { groups: [[9, 43], [4, 44]], ecPerBlock: 26, alignmentCenters: [6, 30, 56, 82], remainderBits: 3 },
  { groups: [[3, 44], [11, 45]], ecPerBlock: 26, alignmentCenters: [6, 30, 58, 86], remainderBits: 3 },
  { groups: [[3, 41], [13, 42]], ecPerBlock: 26, alignmentCenters: [6, 34, 62, 90], remainderBits: 3 },
];

/** Capacidade em bytes (modo byte, nível M) de cada versão 1–20. */
export function qrByteCapacity(version: number): number {
  const spec = VERSIONS[version - 1];
  if (!spec) return 0;
  const dataCodewords = spec.groups.reduce(
    (sum, [blocks, perBlock]) => sum + blocks * perBlock,
    0,
  );
  // Cabeçalho: modo (4 bits) + contador (8 bits até a v9; 16 a partir da v10).
  const headerBits = 4 + (version < 10 ? 8 : 16);
  return Math.floor((dataCodewords * 8 - headerBits) / 8);
}

// ------------------------------------------------------- Galois / Reed–Solomon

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
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

/** Polinômio gerador de grau `degree`: ∏ (x − α^i), i = 0..degree−1. */
function rsGenerator(degree: number): number[] {
  let poly = [1];
  for (let i = 0; i < degree; i += 1) {
    const next = new Array<number>(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= gfMul(poly[j], GF_EXP[i]);
      next[j + 1] ^= poly[j];
    }
    poly = next;
  }
  return poly; // coeficientes do menor para o maior grau; poly[degree] = 1
}

/** Codewords de correção de um bloco de dados. */
function rsErrorCorrection(data: number[], ecLength: number): number[] {
  const generator = rsGenerator(ecLength);
  const remainder = new Array<number>(ecLength).fill(0);
  for (const byte of data) {
    const factor = byte ^ remainder.shift()!;
    remainder.push(0);
    if (factor !== 0) {
      for (let i = 0; i < ecLength; i += 1) {
        // generator[ecLength - 1 - i] é o coeficiente de x^(ecLength-1-i)
        // sem o termo líder — forma clássica da divisão sintética.
        remainder[i] ^= gfMul(generator[ecLength - 1 - i], factor);
      }
    }
  }
  return remainder;
}

// ------------------------------------------------------------------ bitstream

class BitBuffer {
  bits: number[] = [];
  push(value: number, length: number): void {
    for (let i = length - 1; i >= 0; i -= 1) {
      this.bits.push((value >>> i) & 1);
    }
  }
  get length(): number {
    return this.bits.length;
  }
}

function dataCodewords(bytes: Uint8Array, version: number): number[] {
  const spec = VERSIONS[version - 1];
  const capacity = spec.groups.reduce(
    (sum, [blocks, perBlock]) => sum + blocks * perBlock,
    0,
  );
  const buffer = new BitBuffer();
  buffer.push(0b0100, 4); // modo byte
  buffer.push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) buffer.push(byte, 8);
  // Terminador + alinhamento ao byte + bytes de preenchimento EC/11.
  const capacityBits = capacity * 8;
  buffer.push(0, Math.min(4, capacityBits - buffer.length));
  while (buffer.length % 8 !== 0) buffer.push(0, 1);
  const padBytes = [0xec, 0x11];
  for (let i = 0; buffer.length < capacityBits; i += 1) {
    buffer.push(padBytes[i % 2], 8);
  }
  const codewords: number[] = [];
  for (let i = 0; i < buffer.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j += 1) byte = (byte << 1) | buffer.bits[i + j];
    codewords.push(byte);
  }
  return codewords;
}

/** Sequência final intercalada (dados, depois correção) + bits restantes. */
function finalBits(bytes: Uint8Array, version: number): number[] {
  const spec = VERSIONS[version - 1];
  const data = dataCodewords(bytes, version);
  const blocks: { data: number[]; ec: number[] }[] = [];
  let offset = 0;
  for (const [count, perBlock] of spec.groups) {
    for (let i = 0; i < count; i += 1) {
      const blockData = data.slice(offset, offset + perBlock);
      offset += perBlock;
      blocks.push({
        data: blockData,
        ec: rsErrorCorrection(blockData, spec.ecPerBlock),
      });
    }
  }
  const sequence: number[] = [];
  const maxData = Math.max(...blocks.map((block) => block.data.length));
  for (let i = 0; i < maxData; i += 1) {
    for (const block of blocks) {
      if (i < block.data.length) sequence.push(block.data[i]);
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i += 1) {
    for (const block of blocks) sequence.push(block.ec[i]);
  }
  const bits: number[] = [];
  for (const byte of sequence) {
    for (let i = 7; i >= 0; i -= 1) bits.push((byte >>> i) & 1);
  }
  for (let i = 0; i < spec.remainderBits; i += 1) bits.push(0);
  return bits;
}

// --------------------------------------------------------------------- matriz

type Cell = boolean | null; // null = ainda livre para dados

function emptyMatrix(size: number): Cell[][] {
  return Array.from({ length: size }, () => new Array<Cell>(size).fill(null));
}

function placeFunctionPatterns(matrix: Cell[][], version: number): void {
  const size = matrix.length;
  const set = (x: number, y: number, dark: boolean) => {
    if (x >= 0 && x < size && y >= 0 && y < size) matrix[y][x] = dark;
  };
  // Padrões de localização + separadores (três cantos).
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy += 1) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const distance = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, distance !== 2 && distance !== 4);
      }
    }
  };
  finder(3, 3);
  finder(size - 4, 3);
  finder(3, size - 4);
  // Padrões de alinhamento (exceto onde colidem com localização).
  const centers = VERSIONS[version - 1].alignmentCenters;
  for (const cy of centers) {
    for (const cx of centers) {
      const corner =
        (cx === centers[0] && cy === centers[0]) ||
        (cx === centers[centers.length - 1] && cy === centers[0]) ||
        (cx === centers[0] && cy === centers[centers.length - 1]);
      if (corner) continue;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }
  // Temporização (linha/coluna 6 entre os padrões de localização).
  for (let i = 0; i < size; i += 1) {
    if (matrix[6][i] === null) matrix[6][i] = i % 2 === 0;
    if (matrix[i][6] === null) matrix[i][6] = i % 2 === 0;
  }
  // Módulo escuro fixo.
  set(8, size - 8, true);
  // Reserva das informações de formato (preenchidas após a máscara).
  for (let i = 0; i < 9; i += 1) {
    if (matrix[8][i] === null) matrix[8][i] = false;
    if (matrix[i][8] === null) matrix[i][8] = false;
  }
  for (let i = 0; i < 8; i += 1) {
    if (matrix[8][size - 1 - i] === null) matrix[8][size - 1 - i] = false;
    if (matrix[size - 1 - i][8] === null) matrix[size - 1 - i][8] = false;
  }
  set(8, size - 8, true);
  // Reserva das informações de versão (v7+): dois blocos 6×3.
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      matrix[b][a] = false;
      matrix[a][b] = false;
    }
  }
}

function placeData(matrix: Cell[][], bits: number[]): void {
  const size = matrix.length;
  let index = 0;
  // Zigue-zague de duas colunas, de baixo para cima, pulando a coluna 6.
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vertical = 0; vertical < size; vertical += 1) {
      for (let j = 0; j < 2; j += 1) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vertical : vertical;
        if (matrix[y][x] === null) {
          matrix[y][x] = bits[index] === 1;
          index += 1;
        }
      }
    }
  }
  if (index !== bits.length) {
    throw new Error("Quantidade de módulos incompatível com a versão do QR.");
  }
}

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

function applyMask(matrix: Cell[][], reserved: boolean[][], mask: number): void {
  const size = matrix.length;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (!reserved[y][x] && MASKS[mask](x, y)) {
        matrix[y][x] = !(matrix[y][x] as boolean);
      }
    }
  }
}

/** Informação de formato (15 bits): nível M (00) + máscara, BCH + máscara fixa. */
export function qrFormatBits(mask: number): number {
  const data = mask; // (nível M = 0b00) << 3 | máscara
  let remainder = data << 10;
  const generator = 0b10100110111;
  for (let i = 14; i >= 10; i -= 1) {
    if ((remainder >>> i) & 1) remainder ^= generator << (i - 10);
  }
  return ((data << 10) | remainder) ^ 0b101010000010010;
}

/** Informação de versão (18 bits, v7+): versão + BCH. */
export function qrVersionBits(version: number): number {
  let remainder = version << 12;
  const generator = 0b1111100100101;
  for (let i = 17; i >= 12; i -= 1) {
    if ((remainder >>> i) & 1) remainder ^= generator << (i - 12);
  }
  return (version << 12) | remainder;
}

function placeFormatAndVersion(
  matrix: Cell[][],
  version: number,
  mask: number,
): void {
  const size = matrix.length;
  const format = qrFormatBits(mask);
  const bit = (i: number) => ((format >>> i) & 1) === 1;
  // Primeira cópia, ao redor do padrão de localização superior
  // esquerdo: bit i (0 = menos significativo) na posição i da lista
  // (a célula (6,8)/(8,6) é da temporização e fica de fora).
  const firstCopy: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  firstCopy.forEach(([x, y], i) => {
    matrix[y][x] = bit(i);
  });
  // Segunda cópia, dividida entre os outros dois cantos: a linha à
  // direita do padrão superior direito carrega os bits 7→0 da
  // esquerda para a direita; a coluna abaixo do módulo escuro
  // carrega os bits 8→14 de cima para baixo.
  for (let i = 0; i < 8; i += 1) matrix[8][size - 8 + i] = bit(7 - i);
  for (let i = 0; i < 7; i += 1) matrix[size - 7 + i][8] = bit(8 + i);
  matrix[size - 8][8] = true; // módulo escuro fixo
  if (version >= 7) {
    const versionBits = qrVersionBits(version);
    for (let i = 0; i < 18; i += 1) {
      const dark = ((versionBits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      matrix[b][a] = dark;
      matrix[a][b] = dark;
    }
  }
}

// Penalidades do padrão para escolher a máscara (regras 1–4).
function penaltyScore(modules: boolean[][]): number {
  const size = modules.length;
  let score = 0;
  const lines: boolean[][] = [];
  for (let y = 0; y < size; y += 1) lines.push(modules[y]);
  for (let x = 0; x < size; x += 1) {
    lines.push(modules.map((row) => row[x]));
  }
  // Regra 1: sequências de 5+ módulos iguais.
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i += 1) {
      if (i < size && line[i] === line[i - 1]) {
        run += 1;
      } else {
        if (run >= 5) score += 3 + (run - 5);
        run = 1;
      }
    }
  }
  // Regra 2: blocos 2×2 da mesma cor.
  for (let y = 0; y < size - 1; y += 1) {
    for (let x = 0; x < size - 1; x += 1) {
      const color = modules[y][x];
      if (
        modules[y][x + 1] === color &&
        modules[y + 1][x] === color &&
        modules[y + 1][x + 1] === color
      ) {
        score += 3;
      }
    }
  }
  // Regra 3: padrão 1011101 com quatro módulos claros antes ou depois.
  const pattern = [true, false, true, true, true, false, true];
  for (const line of lines) {
    for (let i = 0; i + 7 <= size; i += 1) {
      if (!pattern.every((value, j) => line[i + j] === value)) continue;
      const before =
        i >= 4 && line.slice(i - 4, i).every((value) => !value);
      const after =
        i + 11 <= size && line.slice(i + 7, i + 11).every((value) => !value);
      if (before || after) score += 40;
    }
  }
  // Regra 4: proporção de módulos escuros longe de 50%.
  const dark = modules.flat().filter(Boolean).length;
  const percent = (dark * 100) / (size * size);
  score += Math.floor(Math.abs(percent - 50) / 5) * 10;
  return score;
}

/**
 * Codifica o texto (UTF-8, modo byte, nível M) na menor versão
 * 1–20 que couber. `null` para texto vazio ou acima de 666 bytes.
 */
export function encodeQr(text: string): QrMatrix | null {
  if (!text) return null;
  const bytes = new TextEncoder().encode(text);
  let version = 0;
  for (let candidate = 1; candidate <= VERSIONS.length; candidate += 1) {
    if (bytes.length <= qrByteCapacity(candidate)) {
      version = candidate;
      break;
    }
  }
  if (version === 0) return null;
  const size = version * 4 + 17;
  const bits = finalBits(bytes, version);

  let best: boolean[][] | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let mask = 0; mask < 8; mask += 1) {
    const matrix = emptyMatrix(size);
    placeFunctionPatterns(matrix, version);
    const reserved = matrix.map((row) => row.map((cell) => cell !== null));
    placeData(matrix, bits);
    applyMask(matrix, reserved, mask);
    placeFormatAndVersion(matrix, version, mask);
    const modules = matrix.map((row) => row.map((cell) => cell === true));
    const score = penaltyScore(modules);
    if (score < bestScore) {
      bestScore = score;
      best = modules;
    }
  }
  return { version, size, modules: best! };
}

/**
 * Caminho SVG dos módulos escuros (sequências horizontais unidas),
 * com zona de silêncio — um único `<path>` leve para painel/telão.
 */
export function qrSvgPath(
  matrix: QrMatrix,
  quietZone = 4,
): { viewBox: string; path: string } {
  const total = matrix.size + quietZone * 2;
  let path = "";
  for (let y = 0; y < matrix.size; y += 1) {
    let x = 0;
    while (x < matrix.size) {
      if (!matrix.modules[y][x]) {
        x += 1;
        continue;
      }
      let run = 1;
      while (x + run < matrix.size && matrix.modules[y][x + run]) run += 1;
      path += `M${x + quietZone} ${y + quietZone}h${run}v1h${-run}z`;
      x += run;
    }
  }
  return { viewBox: `0 0 ${total} ${total}`, path };
}
