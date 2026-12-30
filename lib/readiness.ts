import { parseReference } from "./bible";
import { checkArrangement } from "./library";
import { buildEventIcs, validatePixKey } from "./pix-event";
import type { PlanItem, ServicePlan, Song } from "./types";

/**
 * Checagem de prontidão pré-culto: varre o plano antes de começar e
 * aponta, em linguagem de voluntário, o que pode travar no telão —
 * música que sumiu da biblioteca, letra vazia, mídia que ficou em
 * outro computador, referência bíblica que o app não reconhece,
 * contraste fraco. É só aviso: nada aqui bloqueia o culto, quem
 * decide é o operador.
 *
 * Função pura, sem navegador: a existência da mídia local entra pela
 * função `mediaAvailable` de quem chama (a biblioteca de mídia mora
 * neste computador, lib/media-library.ts) e o contraste do tema pelo
 * número já calculado (lib/theme-studio.ts, `themeContrast`).
 */

export type ReadinessSeverity = "erro" | "aviso" | "info";

export interface ReadinessIssue {
  severity: ReadinessSeverity;
  /** Item do plano a que o apontamento se refere (ausente = geral). */
  itemId?: string;
  itemTitle?: string;
  /** Código estável para a tela agrupar/filtrar (ex.: "musica-arquivada"). */
  code: string;
  /** Mensagem pronta para o voluntário, em pt-BR. */
  message: string;
}

export interface ReadinessInput {
  plan: ServicePlan;
  songs: readonly Song[];
  /**
   * A mídia local (`louvorpro-media:…`) existe neste computador?
   * `undefined` = não deu para saber (não vira apontamento).
   */
  mediaAvailable?: (mediaRef: string) => boolean | undefined;
  /** Razão de contraste texto/fundo do tema (1–21), se calculada. */
  themeContrastRatio?: number;
  /** Chave padrão da igreja: mesma reserva usada no QR do telão. */
  churchPixKey?: string;
  /** Teto de caracteres por frase antes de avisar (padrão 60). */
  maxLineChars?: number;
}

const SEVERITY_RANK: Record<ReadinessSeverity, number> = {
  erro: 0,
  aviso: 1,
  info: 2,
};

/** Tipos que não precisam de duração estimada (transição/tela fixa). */
const NO_DURATION_TYPES = new Set(["black", "logo", "clock"]);

export function checkServiceReadiness(
  input: ReadinessInput,
): ReadinessIssue[] {
  const { plan, songs } = input;
  const maxLineChars =
    input.maxLineChars !== undefined &&
    Number.isFinite(input.maxLineChars) &&
    input.maxLineChars > 0
      ? Math.floor(input.maxLineChars)
      : 60;
  const songsById = new Map(songs.map((song) => [song.id, song]));

  // `order` guarda a posição no plano para ordenar por severidade
  // sem embaralhar a ordem do culto dentro de cada grupo.
  const collected: { issue: ReadinessIssue; order: number }[] = [];
  const report = (issue: ReadinessIssue, order: number) => {
    collected.push({ issue, order });
  };

  if (plan.items.length === 0) {
    report(
      {
        severity: "erro",
        code: "plano-vazio",
        message:
          "O plano do culto está vazio. Adicione músicas e itens antes de começar.",
      },
      -1,
    );
  }

  const contrast = input.themeContrastRatio;
  if (contrast !== undefined && Number.isFinite(contrast)) {
    const shown = contrast.toFixed(1).replace(".", ",");
    if (contrast < 3) {
      report(
        {
          severity: "erro",
          code: "contraste-tema-insuficiente",
          message: `O contraste do tema está muito baixo (${shown}:1): a letra pode ficar ilegível no telão. Escolha um tema com texto bem mais claro ou mais escuro que o fundo.`,
        },
        -1,
      );
    } else if (contrast < 4.5) {
      report(
        {
          severity: "aviso",
          code: "contraste-tema-baixo",
          message: `O contraste do tema está baixo (${shown}:1). Confira na prévia se a letra lê bem de longe.`,
        },
        -1,
      );
    }
  }

  plan.items.forEach((item, index) => {
    checkItem(item, index);
  });

  function checkItem(item: PlanItem, index: number): void {
    const song =
      item.type === "song" && item.songId
        ? songsById.get(item.songId)
        : undefined;
    const itemTitle = song?.title ?? item.title;
    const base = { itemId: item.id, itemTitle };
    // Duração efetiva conhecida? Item, música ou contagem informam.
    let durationKnown =
      typeof item.durationSec === "number" && item.durationSec > 0;
    // Item já quebrado na raiz (música/contagem) não ganha também o
    // "sem duração" — seria o mesmo problema contado duas vezes.
    let suppressDurationInfo = false;

    switch (item.type) {
      case "song": {
        if (!item.songId) {
          suppressDurationInfo = true;
          report(
            {
              ...base,
              severity: "erro",
              code: "musica-sem-id",
              message: `"${itemTitle}" está no plano sem música escolhida. Escolha a música ou tire o item do plano.`,
            },
            index,
          );
          break;
        }
        if (!song) {
          suppressDurationInfo = true;
          report(
            {
              ...base,
              severity: "erro",
              code: "musica-nao-encontrada",
              message: `A música "${itemTitle}" não está mais na biblioteca. Troque por outra ou tire o item do plano.`,
            },
            index,
          );
          break;
        }
        if (song.deletedAt) {
          report(
            {
              ...base,
              severity: "erro",
              code: "musica-excluida",
              message: `A música "${song.title}" foi excluída (está na lixeira) e não vai para o telão. Restaure a música ou troque o item.`,
            },
            index,
          );
        } else if (song.archived) {
          report(
            {
              ...base,
              severity: "erro",
              code: "musica-arquivada",
              message: `A música "${song.title}" está arquivada e não vai para o telão. Desarquive a música ou troque o item.`,
            },
            index,
          );
        }
        if (typeof song.durationSec === "number" && song.durationSec > 0) {
          durationKnown = true;
        }
        checkSongLyrics(song, base, index, maxLineChars, report);
        break;
      }

      case "bible": {
        const reference = item.bibleReference?.trim() ?? "";
        const body = item.body?.trim() ?? "";
        if (!reference && !body) {
          report(
            {
              ...base,
              severity: "erro",
              code: "biblia-sem-referencia",
              message: `"${itemTitle}" está sem referência bíblica e sem texto. Informe a referência (ex.: João 3:16) ou escreva o versículo.`,
            },
            index,
          );
        } else if (reference && !parseReference(reference).ok) {
          report(
            {
              ...base,
              severity: "aviso",
              code: "biblia-referencia-nao-reconhecida",
              message: `Não reconheci a referência "${reference}" de "${itemTitle}". Confira livro, capítulo e versículo (ex.: Salmos 23:1) antes do culto.`,
            },
            index,
          );
        }
        break;
      }

      case "image":
      case "video":
      case "audio": {
        const mediaRef = item.mediaRef?.trim() ?? "";
        if (!mediaRef) {
          report(
            {
              ...base,
              severity: "erro",
              code: "midia-sem-referencia",
              message: `"${itemTitle}" está sem mídia escolhida. Escolha o arquivo ou tire o item do plano.`,
            },
            index,
          );
        } else if (
          mediaRef.toLowerCase().startsWith("louvorpro-media:") &&
          input.mediaAvailable?.(mediaRef) === false
        ) {
          report(
            {
              ...base,
              severity: "erro",
              code: "midia-local-faltando",
              message: `A mídia de "${itemTitle}" não está neste computador (foi escolhida em outro aparelho ou excluída). Envie o arquivo de novo neste computador ou troque o item.`,
            },
            index,
          );
        }
        break;
      }

      case "offering": {
        // A chave específica prevalece; não esconda uma chave inválida
        // com a reserva da igreja.
        const key = item.pixKey ?? input.churchPixKey;
        if (!key?.trim()) {
          report({
            ...base, severity: "aviso", code: "oferta-sem-chave-pix",
            message: `"${itemTitle}" está sem chave Pix. Informe a chave no item ou nos Ajustes › Igreja / Pix da oferta e confira com a tesouraria.`,
          }, index);
        } else {
          const validation = validatePixKey(key);
          if (!validation.ok) {
            report({
              ...base, severity: "aviso", code: "oferta-chave-pix-invalida",
              message: `A chave Pix de "${itemTitle}" é inválida. ${validation.error ?? "Confira com a tesouraria."}`,
            }, index);
          }
        }
        // Meta é opcional. Sem alvo e sem arrecadação, não há campanha
        // a conferir. Pix de valor aberto continua válido.
        if ((item.goalCents !== undefined || item.goalRaisedCents !== undefined) &&
            (!Number.isFinite(item.goalCents) || (item.goalCents ?? 0) <= 0)) {
          report({
            ...base, severity: "aviso", code: "oferta-meta-sem-valor",
            message: `A meta de "${itemTitle}" está sem valor positivo. Informe a meta da campanha ou deixe os campos de meta/arrecadação vazios.`,
          }, index);
        }
        break;
      }

      case "event": {
        const startsAt = item.eventStartsAt?.trim();
        if (!startsAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(startsAt)) {
          report({
            ...base, severity: "aviso", code: "evento-sem-data-hora",
            message: `"${itemTitle}" está sem data e hora de início completas. Informe ambas para gerar o QR de agenda.`,
          }, index);
        } else {
          try {
            buildEventIcs({ title: item.title, startsAt, endsAt: item.eventEndsAt });
          } catch (error) {
            report({
              ...base, severity: "aviso", code: "evento-data-hora-invalida",
              message: `Confira a data/hora de "${itemTitle}". ${error instanceof Error ? error.message : "Não foi possível gerar o QR de agenda."}`,
            }, index);
          }
        }
        break;
      }

      case "countdown": {
        if (
          typeof item.countdownSec !== "number" ||
          !Number.isFinite(item.countdownSec) ||
          item.countdownSec <= 0
        ) {
          suppressDurationInfo = true;
          report(
            {
              ...base,
              severity: "aviso",
              code: "contagem-sem-duracao",
              message: `A contagem "${itemTitle}" está sem duração. Informe quantos minutos ela deve contar.`,
            },
            index,
          );
        } else {
          durationKnown = true;
        }
        break;
      }

      default:
        // text/custom/clock/black/logo e qualquer tipo que esta
        // versão ainda não conhece: sem apontamento específico.
        // Tipo novo nunca vira erro aqui — a checagem só aponta o
        // que sabe conferir.
        // text/custom ainda podem ganhar o info de duração abaixo;
        // tela fixa e tipo desconhecido, não.
        if (NO_DURATION_TYPES.has(item.type) || !isKnownType(item.type)) {
          suppressDurationInfo = true;
        }
        break;
    }

    if (!durationKnown && !suppressDurationInfo) {
      report(
        {
          ...base,
          severity: "info",
          code: "sem-duracao-estimada",
          message: `"${itemTitle}" está sem duração estimada; o tempo total do culto fica incompleto.`,
        },
        index,
      );
    }
  }

  return collected
    .sort(
      (a, b) =>
        SEVERITY_RANK[a.issue.severity] - SEVERITY_RANK[b.issue.severity] ||
        a.order - b.order,
    )
    .map(({ issue }) => issue);
}

const KNOWN_TYPES = new Set([
  "song",
  "bible",
  "text",
  "image",
  "video",
  "audio",
  "countdown",
  "clock",
  "black",
  "logo",
  "custom",
  "offering",
  "event",
]);

function isKnownType(type: string): boolean {
  return KNOWN_TYPES.has(type);
}

/** Letra da música: vazia, frase em branco, arranjo e frase longa. */
function checkSongLyrics(
  song: Song,
  base: { itemId: string; itemTitle: string },
  index: number,
  maxLineChars: number,
  report: (issue: ReadinessIssue, order: number) => void,
): void {
  const phrases = song.phrases ?? [];
  const withText = phrases.filter((phrase) => phrase.text?.trim());
  if (withText.length === 0) {
    report(
      {
        ...base,
        severity: "erro",
        code: "musica-sem-letra",
        message: `A música "${song.title}" está sem letra. Cadastre as frases ou troque o item do plano.`,
      },
      index,
    );
    return;
  }

  const emptyCount = phrases.length - withText.length;
  if (emptyCount > 0) {
    report(
      {
        ...base,
        severity: "erro",
        code: "frase-vazia",
        message:
          emptyCount === 1
            ? `A música "${song.title}" tem uma frase vazia (só o nome da seção, sem letra). Preencha ou apague essa frase.`
            : `A música "${song.title}" tem ${emptyCount} frases vazias (só o nome da seção, sem letra). Preencha ou apague essas frases.`,
      },
      index,
    );
  }

  // Arranjo apontando seção que a letra não tem (mesma regra da
  // execução, lib/library.ts): na hora, aquele trecho é pulado.
  const unknownSections = [...new Set(checkArrangement(song).unknown)];
  if (unknownSections.length > 0) {
    report(
      {
        ...base,
        severity: "aviso",
        code: "arranjo-secao-inexistente",
        message: `O arranjo de "${song.title}" pede ${unknownSections
          .map((section) => `"${section}"`)
          .join(", ")}, mas a letra não tem essa seção — esse trecho será pulado. Confira os nomes das seções.`,
      },
      index,
    );
  }

  let longest = 0;
  for (const phrase of withText) {
    longest = Math.max(longest, [...phrase.text.trim()].length);
  }
  if (longest > maxLineChars) {
    report(
      {
        ...base,
        severity: "aviso",
        code: "frase-longa",
        message: `A música "${song.title}" tem uma frase de ${longest} caracteres (acima de ${maxLineChars}); no telão ela pode ficar pequena ou apertada. Se der, quebre a frase em duas.`,
      },
      index,
    );
  }
}

/** Resumo para o selo da tela: contagens e se pode começar sem erro. */
export function readinessSummary(issues: readonly ReadinessIssue[]): {
  erros: number;
  avisos: number;
  infos: number;
  pronto: boolean;
} {
  let erros = 0;
  let avisos = 0;
  let infos = 0;
  for (const issue of issues) {
    if (issue.severity === "erro") erros += 1;
    else if (issue.severity === "aviso") avisos += 1;
    else infos += 1;
  }
  return { erros, avisos, infos, pronto: erros === 0 };
}
