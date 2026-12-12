/**
 * Bíblia na tela — Fase 2.
 *
 * Texto: Bíblia Livre (BLIVRE), atualização em português do Brasil da
 * tradução de 1819 de João Ferreira de Almeida, sob licença Creative
 * Commons Atribuição 3.0 Brasil (uso inclusive comercial, com crédito).
 * Crédito obrigatório, exibido junto ao texto projetado:
 * "Bíblia Livre (BLIVRE), Copyright © Diego Santos, Mario Sérgio e Marco
 * Teles. Licença Creative Commons Atribuição 3.0 Brasil."
 *
 * Os dados ficam em public/biblia/<codigo>.json (um arquivo por livro,
 * gerados por scripts/gerar-biblia.mjs a partir dos arquivos-fonte oficiais
 * de https://github.com/blivre/BibliaLivre) e são carregados sob demanda,
 * então a busca funciona offline depois que o livro foi aberto uma vez
 * (cache do navegador) e não depende de API externa no culto.
 */

export const BIBLE_VERSION_NAME = "Bíblia Livre (BLIVRE)";
export const BIBLE_CREDIT =
  "Bíblia Livre (BLIVRE), Copyright © Diego Santos, Mario Sérgio e Marco Teles. " +
  "Licença Creative Commons Atribuição 3.0 Brasil.";

export interface BibleBook {
  code: string;
  name: string;
  chapters: number;
  /** Nomes e abreviações aceitos na busca (sem acento, minúsculas). */
  aliases: string[];
}

/** Os 66 livros na ordem canônica. */
export const BIBLE_BOOKS: BibleBook[] = [
  { code: "gn", name: "Gênesis", chapters: 50, aliases: ["genesis", "gen", "gn"] },
  { code: "ex", name: "Êxodo", chapters: 40, aliases: ["exodo", "exo", "ex"] },
  { code: "lv", name: "Levítico", chapters: 27, aliases: ["levitico", "lev", "lv"] },
  { code: "nm", name: "Números", chapters: 36, aliases: ["numeros", "num", "nm"] },
  { code: "dt", name: "Deuteronômio", chapters: 34, aliases: ["deuteronomio", "deut", "dt"] },
  { code: "js", name: "Josué", chapters: 24, aliases: ["josue", "jos", "js"] },
  { code: "jz", name: "Juízes", chapters: 21, aliases: ["juizes", "jui", "jz"] },
  { code: "rt", name: "Rute", chapters: 4, aliases: ["rute", "rut", "rt"] },
  { code: "1sm", name: "1 Samuel", chapters: 31, aliases: ["1 samuel", "1samuel", "1 sm", "1sm", "i samuel"] },
  { code: "2sm", name: "2 Samuel", chapters: 24, aliases: ["2 samuel", "2samuel", "2 sm", "2sm", "ii samuel"] },
  { code: "1rs", name: "1 Reis", chapters: 22, aliases: ["1 reis", "1reis", "1 rs", "1rs"] },
  { code: "2rs", name: "2 Reis", chapters: 25, aliases: ["2 reis", "2reis", "2 rs", "2rs"] },
  { code: "1cr", name: "1 Crônicas", chapters: 29, aliases: ["1 cronicas", "1cronicas", "1 cr", "1cr"] },
  { code: "2cr", name: "2 Crônicas", chapters: 36, aliases: ["2 cronicas", "2cronicas", "2 cr", "2cr"] },
  { code: "esd", name: "Esdras", chapters: 10, aliases: ["esdras", "esd", "ed"] },
  { code: "ne", name: "Neemias", chapters: 13, aliases: ["neemias", "nee", "ne"] },
  { code: "et", name: "Ester", chapters: 10, aliases: ["ester", "est", "et"] },
  // "jo" sozinho é João (uso mais comum: "Jo 3:16"); Jó se busca por "jó"/"job".
  { code: "job", name: "Jó", chapters: 42, aliases: ["job"] },
  { code: "sl", name: "Salmos", chapters: 150, aliases: ["salmos", "salmo", "sal", "sl"] },
  { code: "pv", name: "Provérbios", chapters: 31, aliases: ["proverbios", "prov", "prv", "pv", "pr"] },
  { code: "ec", name: "Eclesiastes", chapters: 12, aliases: ["eclesiastes", "ecl", "ec"] },
  { code: "ct", name: "Cantares", chapters: 8, aliases: ["cantares de salomao", "cantares", "cantico dos canticos", "cant", "ct"] },
  { code: "is", name: "Isaías", chapters: 66, aliases: ["isaias", "isa", "is"] },
  { code: "jr", name: "Jeremias", chapters: 52, aliases: ["jeremias", "jer", "jr"] },
  { code: "lm", name: "Lamentações", chapters: 5, aliases: ["lamentacoes", "lam", "lm"] },
  { code: "ez", name: "Ezequiel", chapters: 48, aliases: ["ezequiel", "eze", "ez"] },
  { code: "dn", name: "Daniel", chapters: 12, aliases: ["daniel", "dan", "dn"] },
  { code: "os", name: "Oseias", chapters: 14, aliases: ["oseias", "ose", "os"] },
  { code: "jl", name: "Joel", chapters: 3, aliases: ["joel", "jl"] },
  { code: "am", name: "Amós", chapters: 9, aliases: ["amos", "am"] },
  { code: "ob", name: "Obadias", chapters: 1, aliases: ["obadias", "oba", "ob"] },
  { code: "jn", name: "Jonas", chapters: 4, aliases: ["jonas", "jon", "jn"] },
  { code: "mq", name: "Miqueias", chapters: 7, aliases: ["miqueias", "miq", "mq"] },
  { code: "na", name: "Naum", chapters: 3, aliases: ["naum", "na"] },
  { code: "hc", name: "Habacuque", chapters: 3, aliases: ["habacuque", "hab", "hc"] },
  { code: "sf", name: "Sofonias", chapters: 3, aliases: ["sofonias", "sof", "sf"] },
  { code: "ag", name: "Ageu", chapters: 2, aliases: ["ageu", "ag"] },
  { code: "zc", name: "Zacarias", chapters: 14, aliases: ["zacarias", "zac", "zc"] },
  { code: "ml", name: "Malaquias", chapters: 4, aliases: ["malaquias", "mal", "ml"] },
  { code: "mt", name: "Mateus", chapters: 28, aliases: ["mateus", "mat", "mt"] },
  { code: "mc", name: "Marcos", chapters: 16, aliases: ["marcos", "mar", "mc"] },
  { code: "lc", name: "Lucas", chapters: 24, aliases: ["lucas", "luc", "lc"] },
  { code: "jo", name: "João", chapters: 21, aliases: ["joao", "joa", "jo"] },
  { code: "at", name: "Atos", chapters: 28, aliases: ["atos dos apostolos", "atos", "at"] },
  { code: "rm", name: "Romanos", chapters: 16, aliases: ["romanos", "rom", "rm"] },
  { code: "1co", name: "1 Coríntios", chapters: 16, aliases: ["1 corintios", "1corintios", "1 co", "1co"] },
  { code: "2co", name: "2 Coríntios", chapters: 13, aliases: ["2 corintios", "2corintios", "2 co", "2co"] },
  { code: "gl", name: "Gálatas", chapters: 6, aliases: ["galatas", "gal", "gl"] },
  { code: "ef", name: "Efésios", chapters: 6, aliases: ["efesios", "efe", "ef"] },
  { code: "fp", name: "Filipenses", chapters: 4, aliases: ["filipenses", "fil", "fp"] },
  { code: "cl", name: "Colossenses", chapters: 4, aliases: ["colossenses", "col", "cl"] },
  { code: "1ts", name: "1 Tessalonicenses", chapters: 5, aliases: ["1 tessalonicenses", "1tessalonicenses", "1 ts", "1ts"] },
  { code: "2ts", name: "2 Tessalonicenses", chapters: 3, aliases: ["2 tessalonicenses", "2tessalonicenses", "2 ts", "2ts"] },
  { code: "1tm", name: "1 Timóteo", chapters: 6, aliases: ["1 timoteo", "1timoteo", "1 tm", "1tm"] },
  { code: "2tm", name: "2 Timóteo", chapters: 4, aliases: ["2 timoteo", "2timoteo", "2 tm", "2tm"] },
  { code: "tt", name: "Tito", chapters: 3, aliases: ["tito", "tt"] },
  { code: "fm", name: "Filemom", chapters: 1, aliases: ["filemom", "flm", "fm"] },
  { code: "hb", name: "Hebreus", chapters: 13, aliases: ["hebreus", "heb", "hb"] },
  { code: "tg", name: "Tiago", chapters: 5, aliases: ["tiago", "tia", "tg"] },
  { code: "1pe", name: "1 Pedro", chapters: 5, aliases: ["1 pedro", "1pedro", "1 pe", "1pe", "1 pd", "1pd"] },
  { code: "2pe", name: "2 Pedro", chapters: 3, aliases: ["2 pedro", "2pedro", "2 pe", "2pe", "2 pd", "2pd"] },
  { code: "1jo", name: "1 João", chapters: 5, aliases: ["1 joao", "1joao", "1 jo", "1jo"] },
  { code: "2jo", name: "2 João", chapters: 1, aliases: ["2 joao", "2joao", "2 jo", "2jo"] },
  { code: "3jo", name: "3 João", chapters: 1, aliases: ["3 joao", "3joao", "3 jo", "3jo"] },
  { code: "jd", name: "Judas", chapters: 1, aliases: ["judas", "jud", "jd"] },
  { code: "ap", name: "Apocalipse", chapters: 22, aliases: ["apocalipse", "apo", "ap"] },
];

export function bookByCode(code: string): BibleBook | undefined {
  return BIBLE_BOOKS.find((book) => book.code === code);
}

export interface BibleReference {
  bookCode: string;
  bookName: string;
  chapter: number;
  /** Ausente = capítulo inteiro. */
  verseStart?: number;
  verseEnd?: number;
}

export type ParseResult =
  | { ok: true; reference: BibleReference }
  | { ok: false; error: string };

function normalize(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[.,;]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** "Jó" com acento é o livro de Jó; sem acento, "jo" é João. */
function isJobWithAccent(input: string): boolean {
  return /^\s*jó(?=$|[\s\d:.-])/i.test(input);
}

/**
 * Interpreta a referência como a pessoa digita: "joao 3 16", "João 3:16",
 * "sl 23", "1co 13 4-7", "gn 1 1-3", "Jó 1 21", "jd 5" (livro de um capítulo:
 * o número é o versículo). Com ou sem acento, nome por extenso ou abreviação.
 */
export function parseReference(input: string): ParseResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Digite uma referência, ex.: João 3:16" };

  let book: BibleBook | undefined;
  let rest = "";

  if (isJobWithAccent(raw)) {
    book = bookByCode("job");
    rest = normalize(raw.replace(/^\s*jó/i, ""));
  } else {
    const normalized = normalize(raw);
    // Casa o alias mais longo primeiro ("1 joao" antes de "joao"/"jo").
    const candidates = BIBLE_BOOKS.flatMap((item) =>
      item.aliases.map((alias) => ({ book: item, alias })),
    ).sort((a, b) => b.alias.length - a.alias.length);
    for (const { book: candidate, alias } of candidates) {
      if (
        normalized === alias ||
        normalized.startsWith(`${alias} `) ||
        normalized.startsWith(`${alias}:`)
      ) {
        book = candidate;
        rest = normalized.slice(alias.length).trim();
        break;
      }
    }
  }

  if (!book) {
    return {
      ok: false,
      error: `Não reconheci o livro em "${raw}". Tente o nome ou a abreviação, ex.: Salmos 23, Jo 3:16, 1Co 13:4-7.`,
    };
  }

  const numbers = rest
    .replace(/[:]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : NaN));
  const hasRange = /-/.test(rest);

  if (numbers.length === 0 || numbers.some((n) => Number.isNaN(n) || n < 1)) {
    return {
      ok: false,
      error: `Faltou o capítulo em "${raw}". Ex.: ${book.name} 1 ou ${book.name} 1:1.`,
    };
  }
  if (numbers.length > 3) {
    return {
      ok: false,
      error: `Referência longa demais em "${raw}". Use livro capítulo:versículo, ex.: ${book.name} 1:1-3.`,
    };
  }

  let chapter: number;
  let verseStart: number | undefined;
  let verseEnd: number | undefined;

  if (book.chapters === 1 && numbers.length === 1 && numbers[0] > 1) {
    // Livro de um capítulo só: "jd 5" é o versículo 5.
    chapter = 1;
    verseStart = numbers[0];
  } else if (book.chapters === 1 && numbers.length === 2 && !hasRange) {
    // "jd 1 5" ou "jd 5 6" (versículos 5-6 sem hífen): aceita os dois jeitos.
    if (numbers[0] === 1) {
      chapter = 1;
      verseStart = numbers[1];
    } else {
      chapter = 1;
      [verseStart, verseEnd] = numbers;
    }
  } else {
    chapter = numbers[0];
    verseStart = numbers[1];
    verseEnd = numbers[2];
    if (hasRange && numbers.length === 2) {
      // "sl 23-24" atravessaria capítulos: não suportado nesta fase.
      return {
        ok: false,
        error: "Trecho atravessando capítulos ainda não é suportado. Projete um capítulo de cada vez.",
      };
    }
  }

  if (chapter > book.chapters) {
    return {
      ok: false,
      error: `${book.name} tem ${book.chapters} capítulo${book.chapters > 1 ? "s" : ""}. O capítulo ${chapter} não existe.`,
    };
  }
  if (verseEnd !== undefined && verseStart !== undefined && verseEnd < verseStart) {
    return {
      ok: false,
      error: `O versículo final (${verseEnd}) é menor que o inicial (${verseStart}).`,
    };
  }

  return {
    ok: true,
    reference: { bookCode: book.code, bookName: book.name, chapter, verseStart, verseEnd },
  };
}

export function formatReference(ref: BibleReference): string {
  if (ref.verseStart === undefined) return `${ref.bookName} ${ref.chapter}`;
  if (ref.verseEnd === undefined || ref.verseEnd === ref.verseStart) {
    return `${ref.bookName} ${ref.chapter}:${ref.verseStart}`;
  }
  return `${ref.bookName} ${ref.chapter}:${ref.verseStart}-${ref.verseEnd}`;
}

export interface BibleVerse {
  number: number;
  text: string;
}

export interface BiblePassage {
  reference: BibleReference;
  /** Rótulo pronto para a tela, ex.: "João 3:16". */
  label: string;
  verses: BibleVerse[];
  /** Total de versículos do capítulo (para navegar anterior/próximo). */
  chapterVerseCount: number;
}

interface BookData {
  livro: string;
  capitulos: string[][];
}

const bookCache = new Map<string, Promise<BookData>>();

export function loadBook(code: string): Promise<BookData> {
  let cached = bookCache.get(code);
  if (!cached) {
    cached = fetch(`/biblia/${code}.json`).then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json() as Promise<BookData>;
    });
    // Falha de rede não fica no cache: a próxima tentativa busca de novo.
    cached.catch(() => bookCache.delete(code));
    bookCache.set(code, cached);
  }
  return cached;
}

export type PassageResult =
  | { ok: true; passage: BiblePassage }
  | { ok: false; error: string };

/** Busca o trecho nos dados embutidos, com erro amigável quando não existe. */
export async function fetchPassage(ref: BibleReference): Promise<PassageResult> {
  let data: BookData;
  try {
    data = await loadBook(ref.bookCode);
  } catch {
    return {
      ok: false,
      error:
        "Não consegui carregar o texto bíblico. Verifique a conexão na primeira abertura deste livro — depois ele fica em cache no navegador.",
    };
  }

  const chapterVerses = data.capitulos[ref.chapter - 1];
  if (!chapterVerses) {
    return { ok: false, error: `${ref.bookName} ${ref.chapter} não foi encontrado.` };
  }

  const start = ref.verseStart ?? 1;
  const end = ref.verseEnd ?? ref.verseStart ?? chapterVerses.length;
  if (start > chapterVerses.length) {
    return {
      ok: false,
      error: `${ref.bookName} ${ref.chapter} tem ${chapterVerses.length} versículos. O versículo ${start} não existe.`,
    };
  }
  if (end > chapterVerses.length) {
    return {
      ok: false,
      error: `${ref.bookName} ${ref.chapter} tem ${chapterVerses.length} versículos. O trecho vai até o ${chapterVerses.length}.`,
    };
  }

  const verses: BibleVerse[] = [];
  for (let number = start; number <= end; number += 1) {
    const text = chapterVerses[number - 1];
    if (!text) {
      return {
        ok: false,
        error: `${ref.bookName} ${ref.chapter}:${number} não consta no texto da Bíblia Livre (vem fundido ao versículo anterior).`,
      };
    }
    verses.push({ number, text });
  }

  return {
    ok: true,
    passage: {
      reference: ref,
      label: formatReference(ref),
      verses,
      chapterVerseCount: chapterVerses.length,
    },
  };
}

/**
 * Quebra um trecho longo em telas navegáveis: no máximo `maxVerses`
 * versículos e `maxChars` caracteres por tela, sem cortar versículo no meio.
 */
export function paginateVerses(
  verses: BibleVerse[],
  maxVerses = 3,
  maxChars = 420,
): BibleVerse[][] {
  const pages: BibleVerse[][] = [];
  let page: BibleVerse[] = [];
  let chars = 0;
  for (const verse of verses) {
    const wouldOverflow =
      page.length > 0 &&
      (page.length >= maxVerses || chars + verse.text.length > maxChars);
    if (wouldOverflow) {
      pages.push(page);
      page = [];
      chars = 0;
    }
    page.push(verse);
    chars += verse.text.length;
  }
  if (page.length > 0) pages.push(page);
  return pages.length > 0 ? pages : [[]];
}
