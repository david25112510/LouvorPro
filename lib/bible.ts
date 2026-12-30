/**
 * Bíblia na tela — Fase 2; módulo profissional na Fase 10 da evolução
 * (busca por palavra-chave, listas de referências, trechos entre
 * capítulos, leitura responsiva, arquitetura multi-tradução com
 * importação pelo usuário). Decisão D19 em docs/DECISIONS.md.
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

/** Remove acentos e baixa a caixa (busca tolerante a acentos). */
export function foldText(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

export interface BibleReference {
  bookCode: string;
  bookName: string;
  chapter: number;
  /** Ausente = capítulo(s) inteiro(s). */
  verseStart?: number;
  /** Versículo final; com `chapterEnd`, é o versículo no capítulo final. */
  verseEnd?: number;
  /** Capítulo final quando o trecho atravessa capítulos (Fase 10). */
  chapterEnd?: number;
}

export type ParseResult =
  | { ok: true; reference: BibleReference }
  | { ok: false; error: string };

function normalize(input: string): string {
  return foldText(input)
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
 * "sl 23" (capítulo inteiro), "1co 13 4-7", "sl 23-24" (capítulos
 * inteiros), "gn 1:31-2:3" (atravessa capítulos), "jd 5" (livro de um
 * capítulo: o número é o versículo), "jd 5-6". Com ou sem acento, nome
 * por extenso ou abreviação.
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

  // Formas aceitas depois do livro (capítulo C, versículo V):
  // "C" · "C:V" · "C V" · "C:V-V" · "C V-V" · "C-C" (capítulos) ·
  // "C:V-C:V" (atravessa capítulos). Livro de 1 capítulo: "V", "V-V",
  // "1:V", "1 V".
  if (!rest) {
    return {
      ok: false,
      error: `Faltou o capítulo em "${raw}". Ex.: ${book.name} 1 ou ${book.name} 1:1.`,
    };
  }
  const match =
    /^(\d+)(?:\s*[: ]\s*(\d+))?(?:\s*-\s*(?:(\d+)\s*:\s*)?(\d+))?$/.exec(rest);
  if (!match) {
    return {
      ok: false,
      error: `Não entendi "${raw}". Use livro capítulo:versículo, ex.: ${book.name} 1:1-3, ou o capítulo inteiro: ${book.name} 1.`,
    };
  }
  const [, firstRaw, secondRaw, endChapterRaw, endRaw] = match;
  const first = Number(firstRaw);
  const second = secondRaw === undefined ? undefined : Number(secondRaw);
  const endChapter =
    endChapterRaw === undefined ? undefined : Number(endChapterRaw);
  const end = endRaw === undefined ? undefined : Number(endRaw);
  if ([first, second, endChapter, end].some((n) => n !== undefined && n < 1)) {
    return {
      ok: false,
      error: `Capítulo e versículo começam em 1 em "${raw}".`,
    };
  }

  let chapter: number;
  let verseStart: number | undefined;
  let verseEnd: number | undefined;
  let chapterEnd: number | undefined;

  if (book.chapters === 1) {
    // Livro de um capítulo só: o primeiro número é o versículo
    // ("jd 5", "jd 5-6"); "jd 1:5"/"jd 1" também valem.
    chapter = 1;
    if (second === undefined && end === undefined) {
      verseStart = first > 1 ? first : undefined;
    } else if (second !== undefined && end === undefined) {
      if (first !== 1) {
        return {
          ok: false,
          error: `${book.name} tem só 1 capítulo. Use ${book.name} ${second} ou ${book.name} 1:${second}.`,
        };
      }
      verseStart = second;
    } else if (second === undefined && end !== undefined && endChapter === undefined) {
      verseStart = first;
      verseEnd = end;
    } else if (
      second !== undefined &&
      end !== undefined &&
      (endChapter === undefined || endChapter === 1)
    ) {
      if (first !== 1) {
        return {
          ok: false,
          error: `${book.name} tem só 1 capítulo. Use ${book.name} ${second}-${end}.`,
        };
      }
      verseStart = second;
      verseEnd = end;
    } else {
      return {
        ok: false,
        error: `${book.name} tem só 1 capítulo — o trecho não atravessa capítulos.`,
      };
    }
  } else if (second === undefined && end === undefined) {
    chapter = first;
  } else if (second === undefined && end !== undefined) {
    // "sl 23-24": capítulos inteiros.
    if (endChapter !== undefined) {
      return {
        ok: false,
        error: `Não entendi "${raw}". Para atravessar capítulos, informe os versículos: ex.: ${book.name} ${first}:1-${endChapter}:${end}.`,
      };
    }
    chapter = first;
    chapterEnd = end;
  } else if (second !== undefined && end === undefined) {
    chapter = first;
    verseStart = second;
  } else if (second !== undefined && end !== undefined && endChapter === undefined) {
    chapter = first;
    verseStart = second;
    verseEnd = end;
  } else {
    // "gn 1:31-2:3": atravessa capítulos.
    chapter = first;
    verseStart = second;
    chapterEnd = endChapter;
    verseEnd = end;
  }

  if (chapter > book.chapters) {
    return {
      ok: false,
      error: `${book.name} tem ${book.chapters} capítulo${book.chapters > 1 ? "s" : ""}. O capítulo ${chapter} não existe.`,
    };
  }
  if (chapterEnd !== undefined) {
    if (chapterEnd > book.chapters) {
      return {
        ok: false,
        error: `${book.name} tem ${book.chapters} capítulos. O capítulo ${chapterEnd} não existe.`,
      };
    }
    if (chapterEnd < chapter) {
      return {
        ok: false,
        error: `O capítulo final (${chapterEnd}) é menor que o inicial (${chapter}).`,
      };
    }
    if (chapterEnd === chapter) {
      // "gn 1:1-1:3" é só um intervalo no mesmo capítulo.
      chapterEnd = undefined;
    }
  }
  if (
    verseEnd !== undefined &&
    verseStart !== undefined &&
    chapterEnd === undefined &&
    verseEnd < verseStart
  ) {
    return {
      ok: false,
      error: `O versículo final (${verseEnd}) é menor que o inicial (${verseStart}).`,
    };
  }

  return {
    ok: true,
    reference: {
      bookCode: book.code,
      bookName: book.name,
      chapter,
      verseStart,
      verseEnd,
      ...(chapterEnd !== undefined ? { chapterEnd } : {}),
    },
  };
}

export type ParseListResult =
  | { ok: true; references: BibleReference[] }
  | { ok: false; error: string };

/**
 * Lista de referências (Fase 10): separadas por ";" ("Jo 3:16; Rm 8:28")
 * ou versículos do mesmo capítulo por "," ("Jo 3:16,18-20"). Cada item
 * pode ser capítulo inteiro, intervalo ou trecho entre capítulos.
 */
export function parseReferences(input: string): ParseListResult {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Digite uma referência, ex.: João 3:16" };
  const references: BibleReference[] = [];
  for (const segment of raw.split(";")) {
    const part = segment.trim();
    if (!part) continue;
    const commaParts = part.split(",").map((item) => item.trim()).filter(Boolean);
    if (commaParts.length <= 1) {
      const parsed = parseReference(part);
      if (!parsed.ok) return parsed;
      references.push(parsed.reference);
      continue;
    }
    // "Jo 3:16,18-20": os itens depois da vírgula herdam livro/capítulo.
    const head = parseReference(commaParts[0]);
    if (!head.ok) return head;
    if (head.reference.verseStart === undefined || head.reference.chapterEnd) {
      return {
        ok: false,
        error: `Na lista "${part}", informe o versículo antes da vírgula, ex.: ${head.reference.bookName} ${head.reference.chapter}:1,3-5.`,
      };
    }
    references.push(head.reference);
    for (const extra of commaParts.slice(1)) {
      const verseMatch = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(extra);
      if (!verseMatch) {
        // Item completo depois da vírgula ("Jo 3:16, Rm 8:28") também vale.
        const parsed = parseReference(extra);
        if (!parsed.ok) return parsed;
        references.push(parsed.reference);
        continue;
      }
      const verseStart = Number(verseMatch[1]);
      const verseEnd =
        verseMatch[2] === undefined ? undefined : Number(verseMatch[2]);
      if (verseStart < 1 || (verseEnd !== undefined && verseEnd < verseStart)) {
        return { ok: false, error: `Versículo inválido em "${part}".` };
      }
      references.push({
        bookCode: head.reference.bookCode,
        bookName: head.reference.bookName,
        chapter: head.reference.chapter,
        verseStart,
        verseEnd,
      });
    }
  }
  if (references.length === 0) {
    return { ok: false, error: "Digite uma referência, ex.: João 3:16" };
  }
  if (references.length > 30) {
    return { ok: false, error: "Lista longa demais (máximo de 30 referências)." };
  }
  return { ok: true, references };
}

export function formatReference(ref: BibleReference): string {
  if (ref.verseStart === undefined) {
    return ref.chapterEnd !== undefined && ref.chapterEnd !== ref.chapter
      ? `${ref.bookName} ${ref.chapter}-${ref.chapterEnd}`
      : `${ref.bookName} ${ref.chapter}`;
  }
  if (ref.chapterEnd !== undefined && ref.chapterEnd !== ref.chapter) {
    return `${ref.bookName} ${ref.chapter}:${ref.verseStart}-${ref.chapterEnd}:${ref.verseEnd ?? ""}`.replace(/:$/, "");
  }
  if (ref.verseEnd === undefined || ref.verseEnd === ref.verseStart) {
    return `${ref.bookName} ${ref.chapter}:${ref.verseStart}`;
  }
  return `${ref.bookName} ${ref.chapter}:${ref.verseStart}-${ref.verseEnd}`;
}

export function formatReferences(references: BibleReference[]): string {
  return references.map(formatReference).join("; ");
}

export interface BibleVerse {
  number: number;
  text: string;
  /** Capítulo do versículo (trecho entre capítulos / lista). */
  chapter?: number;
  /** Referência do segmento, em lista de referências. */
  referenceLabel?: string;
}

export interface BiblePassage {
  reference: BibleReference;
  /** Todas as referências (lista); com uma só, é [reference]. */
  references: BibleReference[];
  /** Rótulo pronto para a tela, ex.: "João 3:16". */
  label: string;
  verses: BibleVerse[];
  /** Total de versículos do capítulo inicial (navegar anterior/próximo). */
  chapterVerseCount: number;
  /** Tradução de onde o texto veio. */
  translationId: string;
  translationName: string;
  translationCredit: string;
}

export interface BookData {
  livro: string;
  capitulos: string[][];
}

/**
 * Fonte de texto de um livro. A embutida busca /biblia/<codigo>.json;
 * uma tradução importada lê do armazenamento local do operador.
 */
export type BookProvider = (code: string) => Promise<BookData>;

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

export interface PassageSource {
  provider?: BookProvider;
  translationId?: string;
  translationName?: string;
  translationCredit?: string;
}

async function versesForReference(
  ref: BibleReference,
  provider: BookProvider,
  labelSegments: boolean,
): Promise<
  | { ok: true; verses: BibleVerse[]; chapterVerseCount: number }
  | { ok: false; error: string }
> {
  let data: BookData;
  try {
    data = await provider(ref.bookCode);
  } catch {
    return {
      ok: false,
      error:
        "Não consegui carregar o texto bíblico. Verifique a conexão na primeira abertura deste livro — depois ele fica em cache no navegador. Se a tradução é importada, confira se o arquivo foi importado neste computador.",
    };
  }
  const endChapter = ref.chapterEnd ?? ref.chapter;
  const firstChapter = data.capitulos[ref.chapter - 1];
  if (!firstChapter) {
    return { ok: false, error: `${ref.bookName} ${ref.chapter} não foi encontrado nesta tradução.` };
  }
  const verses: BibleVerse[] = [];
  for (let chapter = ref.chapter; chapter <= endChapter; chapter += 1) {
    const chapterVerses = data.capitulos[chapter - 1];
    if (!chapterVerses) {
      return { ok: false, error: `${ref.bookName} ${chapter} não foi encontrado nesta tradução.` };
    }
    const start =
      chapter === ref.chapter ? (ref.verseStart ?? 1) : 1;
    const end =
      chapter === endChapter
        ? (ref.verseEnd ?? (ref.verseStart !== undefined && endChapter === ref.chapter ? ref.verseStart : chapterVerses.length))
        : chapterVerses.length;
    if (start > chapterVerses.length) {
      return {
        ok: false,
        error: `${ref.bookName} ${chapter} tem ${chapterVerses.length} versículos. O versículo ${start} não existe.`,
      };
    }
    if (end > chapterVerses.length) {
      return {
        ok: false,
        error: `${ref.bookName} ${chapter} tem ${chapterVerses.length} versículos. O trecho vai até o ${chapterVerses.length}.`,
      };
    }
    for (let number = start; number <= end; number += 1) {
      const text = chapterVerses[number - 1];
      if (!text) {
        return {
          ok: false,
          error: `${ref.bookName} ${chapter}:${number} não consta nesta tradução (pode vir fundido ao versículo anterior).`,
        };
      }
      verses.push({
        number,
        text,
        chapter,
        referenceLabel: labelSegments ? formatReference(ref) : undefined,
      });
    }
  }
  return { ok: true, verses, chapterVerseCount: firstChapter.length };
}

/** Busca o trecho na tradução indicada (padrão: Bíblia Livre embutida). */
export async function fetchPassage(
  ref: BibleReference,
  source: PassageSource = {},
): Promise<PassageResult> {
  return fetchPassages([ref], source);
}

/** Busca uma lista de referências como um trecho só (telas por segmento). */
export async function fetchPassages(
  references: BibleReference[],
  source: PassageSource = {},
): Promise<PassageResult> {
  if (references.length === 0) {
    return { ok: false, error: "Digite uma referência, ex.: João 3:16" };
  }
  const provider = source.provider ?? loadBook;
  const verses: BibleVerse[] = [];
  let chapterVerseCount = 0;
  for (const [index, ref] of references.entries()) {
    const result = await versesForReference(ref, provider, references.length > 1);
    if (!result.ok) return result;
    if (index === 0) chapterVerseCount = result.chapterVerseCount;
    verses.push(...result.verses);
  }
  return {
    ok: true,
    passage: {
      reference: references[0],
      references,
      label: formatReferences(references),
      verses,
      chapterVerseCount,
      translationId: source.translationId ?? BUILTIN_TRANSLATION_ID,
      translationName: source.translationName ?? BIBLE_VERSION_NAME,
      translationCredit: source.translationCredit ?? BIBLE_CREDIT,
    },
  };
}

/** Capítulo inteiro para leitura navegável no operador. */
export async function fetchChapter(
  bookCode: string,
  chapter: number,
  source: PassageSource = {},
): Promise<PassageResult> {
  const book = bookByCode(bookCode);
  if (!book) return { ok: false, error: "Livro não reconhecido." };
  if (chapter < 1 || chapter > book.chapters) {
    return {
      ok: false,
      error: `${book.name} tem ${book.chapters} capítulo${book.chapters > 1 ? "s" : ""}.`,
    };
  }
  return fetchPassage(
    { bookCode, bookName: book.name, chapter },
    source,
  );
}

// ---- Traduções (Fase 10) ----

export const BUILTIN_TRANSLATION_ID = "blivre";

export interface BibleTranslationInfo {
  id: string;
  name: string;
  language: string;
  credit: string;
  license: string;
  source: "embutida" | "importada";
  /** Livros disponíveis; ausente = os 66. */
  bookCodes?: string[];
}

/**
 * Traduções embutidas: somente a Bíblia Livre (CC BY 3.0 BR). Nenhuma
 * outra tradução livre em pt-BR com fonte acessível e licença
 * verificável foi embutida nesta fase — quem tiver direito de uso de
 * outra tradução importa o arquivo (formato documentado no guia).
 */
export const BUILTIN_TRANSLATIONS: BibleTranslationInfo[] = [
  {
    id: BUILTIN_TRANSLATION_ID,
    name: BIBLE_VERSION_NAME,
    language: "pt-BR",
    credit: BIBLE_CREDIT,
    license: "Creative Commons Atribuição 3.0 Brasil (CC BY 3.0 BR)",
    source: "embutida",
  },
];

export interface ImportedTranslation {
  info: BibleTranslationInfo;
  /** Texto por código de livro: capítulos → versículos. */
  books: Record<string, string[][]>;
}

export type ImportTranslationResult =
  | { ok: true; translation: ImportedTranslation; warnings: string[] }
  | { ok: false; error: string };

const MAX_IMPORTED_CHARS = 16_000_000;
const MAX_VERSE_CHARS = 4_000;

/**
 * Valida um arquivo de tradução importado pelo usuário. Formato
 * documentado (docs/USER_GUIDE.md):
 * `{ "formato": "louvorpro-biblia", "versao": 1, "nome": "…",
 *    "idioma": "pt-BR", "credito": "…", "licenca": "…",
 *    "livros": { "jo": { "capitulos": [["v1", "v2"], …] } } }`
 * `livros.<codigo>` também aceita direto a lista de capítulos.
 * Só entram os 66 códigos canônicos; o resto vira aviso, sem perda do
 * que é válido. O LouvorPro não verifica direitos: quem importa declara
 * crédito/licença e responde pelo uso (aviso na tela de importação).
 */
export function parseImportedTranslation(
  input: string | unknown,
): ImportTranslationResult {
  let value: unknown = input;
  if (typeof input === "string") {
    if (input.length > MAX_IMPORTED_CHARS) {
      return { ok: false, error: "Arquivo grande demais para uma tradução (limite de ~16 MB de texto)." };
    }
    try {
      value = JSON.parse(input);
    } catch {
      return { ok: false, error: "Este arquivo não é um JSON válido de tradução do LouvorPro." };
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Este arquivo não é uma tradução no formato do LouvorPro." };
  }
  const raw = value as Record<string, unknown>;
  if (raw.formato !== "louvorpro-biblia") {
    return {
      ok: false,
      error: 'Formato não reconhecido: o arquivo precisa ter "formato": "louvorpro-biblia" (veja o guia do usuário).',
    };
  }
  if (raw.versao !== undefined && raw.versao !== 1) return { ok: false, error: "Versão do formato de tradução não reconhecida (use versao 1)." };
  const name = typeof raw.nome === "string" ? raw.nome.trim().slice(0, 120) : "";
  if (!name) return { ok: false, error: 'A tradução precisa de um "nome".' };
  const credit =
    typeof raw.credito === "string" ? raw.credito.trim().slice(0, 300) : "";
  if (!credit) {
    return {
      ok: false,
      error: 'Informe o "credito" da tradução — ele é exibido junto ao texto projetado.',
    };
  }
  const license =
    typeof raw.licenca === "string" ? raw.licenca.trim().slice(0, 300) : "";
  const language =
    typeof raw.idioma === "string" && raw.idioma.trim()
      ? raw.idioma.trim().slice(0, 20)
      : "pt-BR";
  const rawBooks = raw.livros;
  if (!rawBooks || typeof rawBooks !== "object" || Array.isArray(rawBooks)) {
    return { ok: false, error: 'A tradução precisa do objeto "livros" com os textos por código de livro.' };
  }
  const warnings: string[] = [];
  const books: Record<string, string[][]> = {};
  let totalChars = 0;
  for (const [code, entry] of Object.entries(rawBooks as Record<string, unknown>)) {
    const book = bookByCode(code);
    if (!book) {
      warnings.push(`Livro "${code}" ignorado (código fora dos 66 canônicos).`);
      continue;
    }
    const chaptersRaw = Array.isArray(entry)
      ? entry
      : entry && typeof entry === "object"
        ? (entry as Record<string, unknown>).capitulos
        : undefined;
    if (!Array.isArray(chaptersRaw) || chaptersRaw.length === 0) {
      warnings.push(`${book.name} ignorado (sem capítulos).`);
      continue;
    }
    if (chaptersRaw.length > book.chapters) {
      warnings.push(
        `${book.name}: ${chaptersRaw.length} capítulos no arquivo, mais que os ${book.chapters} canônicos — capítulos extras ignorados.`,
      );
    }
    const chapters: string[][] = [];
    for (const chapterRaw of chaptersRaw.slice(0, book.chapters)) {
      if (!Array.isArray(chapterRaw)) {
        chapters.push([]);
        continue;
      }
      const verses: string[] = [];
      if (chapterRaw.length > 200) return { ok: false, error: `${book.name}: capítulo com mais de 200 posições de versículos. Confira o formato da tradução.` };
      for (const verseRaw of chapterRaw) {
        const text = typeof verseRaw === "string" ? verseRaw.trim() : "";
        if (text.length > MAX_VERSE_CHARS) return { ok: false, error: `${book.name}: versículo acima do limite de ${MAX_VERSE_CHARS} caracteres. O arquivo não foi importado.` };
        totalChars += text.length;
        verses.push(text);
      }
      chapters.push(verses);
    }
    if (chapters.some((chapter) => chapter.some(Boolean))) {
      books[code] = chapters;
    } else {
      warnings.push(`${book.name} ignorado (capítulos vazios).`);
    }
  }
  const bookCodes = Object.keys(books);
  if (bookCodes.length === 0) {
    return { ok: false, error: "Nenhum livro válido no arquivo — confira os códigos (ex.: \"jo\" para João) e os capítulos." };
  }
  if (totalChars > MAX_IMPORTED_CHARS) {
    return { ok: false, error: "Tradução grande demais (limite de ~16 MB de texto)." };
  }
  const slug = foldText(name).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return {
    ok: true,
    warnings,
    translation: {
      info: {
        id: `importada-${slug || "traducao"}`,
        name,
        language,
        credit,
        license: license || "Licença informada por quem importou",
        source: "importada",
        bookCodes,
      },
      books,
    },
  };
}

/** Provider de leitura a partir do texto importado guardado localmente. */
export function importedBookProvider(
  books: Record<string, string[][]>,
): BookProvider {
  return async (code: string) => {
    const capitulos = books[code];
    const book = bookByCode(code);
    if (!capitulos || !book) {
      throw new Error(`Livro ${code} ausente na tradução importada.`);
    }
    return { livro: book.name, capitulos };
  };
}

// ---- Busca por palavra-chave (Fase 10) ----

export interface KeywordSearchResult {
  bookCode: string;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
  label: string;
  /** Versículo anterior/posterior do capítulo (contexto), quando há. */
  contextBefore?: string;
  contextAfter?: string;
}

/** Termos da busca: "frase entre aspas" é frase; resto são termos (E). */
export function keywordTerms(query: string): string[] {
  const terms: string[] = [];
  const phrasePattern = /"([^"]+)"/g;
  let match: RegExpExecArray | null;
  let rest = query;
  while ((match = phrasePattern.exec(query)) !== null) {
    const phrase = foldText(match[1]).trim();
    if (phrase) terms.push(phrase);
    rest = rest.replace(match[0], " ");
  }
  for (const word of foldText(rest).split(/\s+/)) {
    if (word) terms.push(word);
  }
  return terms;
}

function verseMatches(foldedText: string, terms: string[]): boolean {
  return terms.every((term) => foldedText.includes(term));
}

/**
 * Versículos já dobrados (sem acento/caixa) por livro carregado
 * (Fase 18): a segunda busca por palavra-chave não refaz o fold de
 * ~31 mil versículos. A chave é a identidade do array de capítulos —
 * livro recarregado/importado gera array novo e índice novo.
 */
const foldedBookCache = new WeakMap<string[][], string[][]>();

function foldedBook(capitulos: string[][]): string[][] {
  const cached = foldedBookCache.get(capitulos);
  if (cached) return cached;
  const folded = capitulos.map((verses) =>
    verses.map((text) => (text ? foldText(text) : "")),
  );
  foldedBookCache.set(capitulos, folded);
  return folded;
}

/** Busca síncrona num conjunto de livros já carregados (núcleo testável). */
export function searchInBooks(
  query: string,
  books: { code: string; capitulos: string[][] }[],
  limit = 100,
): KeywordSearchResult[] {
  const terms = keywordTerms(query);
  if (terms.length === 0) return [];
  const results: KeywordSearchResult[] = [];
  for (const { code, capitulos } of books) {
    const book = bookByCode(code);
    if (!book) continue;
    const folded = foldedBook(capitulos);
    for (const [chapterIndex, verses] of capitulos.entries()) {
      for (const [verseIndex, text] of verses.entries()) {
        if (!text || !verseMatches(folded[chapterIndex][verseIndex], terms))
          continue;
        results.push({
          bookCode: code,
          bookName: book.name,
          chapter: chapterIndex + 1,
          verse: verseIndex + 1,
          text,
          label: `${book.name} ${chapterIndex + 1}:${verseIndex + 1}`,
          contextBefore: verseIndex > 0 ? verses[verseIndex - 1] || undefined : undefined,
          contextAfter:
            verseIndex + 1 < verses.length ? verses[verseIndex + 1] || undefined : undefined,
        });
        if (results.length >= limit) return results;
      }
    }
  }
  return results;
}

export interface KeywordSearchProgress {
  booksDone: number;
  booksTotal: number;
  results: KeywordSearchResult[];
}

export interface KeywordSearchOutcome {
  results: KeywordSearchResult[];
  /** true quando parou pelo limite de resultados. */
  truncated: boolean;
  /** true quando o operador cancelou no meio. */
  cancelled: boolean;
  /** Livros que não carregaram (offline na primeira vez, etc.). */
  failedBooks: string[];
}

/**
 * Busca por palavra-chave nos 66 livros sem travar a tela: carrega um
 * livro por vez (cache do navegador/PWA depois da primeira vez), cede
 * o controle entre livros, reporta progresso e aceita cancelamento.
 * Na primeira busca completa, baixa os livros ainda não abertos
 * (~4 MB no total); depois funciona offline.
 */
export async function searchBibleByKeyword(
  query: string,
  options: {
    provider?: BookProvider;
    bookCodes?: string[];
    limit?: number;
    signal?: AbortSignal;
    onProgress?: (progress: KeywordSearchProgress) => void;
  } = {},
): Promise<KeywordSearchOutcome> {
  const provider = options.provider ?? loadBook;
  const limit = options.limit ?? 100;
  const codes = options.bookCodes ?? BIBLE_BOOKS.map((book) => book.code);
  const results: KeywordSearchResult[] = [];
  const failedBooks: string[] = [];
  let booksDone = 0;
  for (const code of codes) {
    if (options.signal?.aborted) {
      return { results, truncated: false, cancelled: true, failedBooks };
    }
    try {
      const data = await provider(code);
      results.push(
        ...searchInBooks(query, [{ code, capitulos: data.capitulos }], limit - results.length),
      );
    } catch {
      failedBooks.push(code);
    }
    booksDone += 1;
    options.onProgress?.({ booksDone, booksTotal: codes.length, results: [...results] });
    if (results.length >= limit) {
      return { results, truncated: true, cancelled: false, failedBooks };
    }
    // Cede o controle para a interface respirar entre livros.
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return { results, truncated: false, cancelled: false, failedBooks };
}

export interface HighlightSegment {
  text: string;
  match: boolean;
}

/**
 * Fatia o texto marcando os trechos que casam com a busca (tolerante a
 * acentos): o operador vê a palavra destacada no resultado.
 */
export function highlightSegments(text: string, query: string): HighlightSegment[] {
  const terms = keywordTerms(query).filter(Boolean);
  if (terms.length === 0 || !text) return [{ text, match: false }];
  // Mapa índice dobrado → índice original (acentos decompõem).
  const foldedChars: string[] = [];
  const originIndex: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const folded = foldText(text[i]);
    for (const char of folded) {
      foldedChars.push(char);
      originIndex.push(i);
    }
  }
  const folded = foldedChars.join("");
  const ranges: [number, number][] = [];
  for (const term of terms) {
    let from = 0;
    for (;;) {
      const found = folded.indexOf(term, from);
      if (found < 0) break;
      const start = originIndex[found];
      const end = originIndex[found + term.length - 1] + 1;
      ranges.push([start, end]);
      from = found + Math.max(1, term.length);
    }
  }
  if (ranges.length === 0) return [{ text, match: false }];
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) last[1] = Math.max(last[1], range[1]);
    else merged.push([...range]);
  }
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const [start, end] of merged) {
    if (start > cursor) segments.push({ text: text.slice(cursor, start), match: false });
    segments.push({ text: text.slice(start, end), match: true });
    cursor = end;
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), match: false });
  return segments;
}

// ---- Paginação para o telão (Fase 10: blocos / versículo / responsiva) ----

export type BiblePageMode = "blocos" | "versiculo" | "responsiva";
export type BibleReader = "dirigente" | "congregacao";

export interface BiblePageVerse extends BibleVerse {
  role?: BibleReader;
}

/**
 * Quebra o trecho em telas navegáveis sem cortar versículo no meio:
 * - "blocos": até 3 versículos/420 caracteres por tela (comportamento
 *   aprovado); troca de segmento da lista começa tela nova;
 * - "versiculo": um versículo por tela;
 * - "responsiva": um versículo por tela, alternando dirigente e
 *   congregação a partir de quem começa.
 */
export function paginatePassage(
  verses: BibleVerse[],
  mode: BiblePageMode = "blocos",
  responsiveStart: BibleReader = "dirigente",
  maxVerses = 3,
  maxChars = 420,
): BiblePageVerse[][] {
  if (verses.length === 0) return [[]];
  if (mode === "versiculo") return verses.map((verse) => [{ ...verse }]);
  if (mode === "responsiva") {
    const other: BibleReader =
      responsiveStart === "dirigente" ? "congregacao" : "dirigente";
    return verses.map((verse, index) => [
      { ...verse, role: index % 2 === 0 ? responsiveStart : other },
    ]);
  }
  const pages: BiblePageVerse[][] = [];
  let page: BiblePageVerse[] = [];
  let chars = 0;
  for (const verse of verses) {
    const segmentChange =
      page.length > 0 &&
      verse.referenceLabel !== undefined &&
      page[0].referenceLabel !== verse.referenceLabel;
    const wouldOverflow =
      page.length > 0 &&
      (segmentChange ||
        page.length >= maxVerses ||
        chars + verse.text.length > maxChars);
    if (wouldOverflow) {
      pages.push(page);
      page = [];
      chars = 0;
    }
    page.push({ ...verse });
    chars += verse.text.length;
  }
  if (page.length > 0) pages.push(page);
  return pages.length > 0 ? pages : [[]];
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
  return paginatePassage(verses, "blocos", "dirigente", maxVerses, maxChars);
}

/**
 * Escala adaptativa da fonte do versículo no telão conforme o tamanho
 * do texto da tela: texto curto cresce, texto longo encolhe para caber
 * sem cortar (a referência continua sempre visível).
 */
export function bibleFontScale(chars: number): number {
  if (chars <= 90) return 1.18;
  if (chars <= 180) return 1;
  if (chars <= 320) return 0.86;
  if (chars <= 520) return 0.72;
  if (chars <= 800) return 0.6;
  return 0.5;
}
