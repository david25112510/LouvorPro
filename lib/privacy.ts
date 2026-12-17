import { z } from "zod";

/**
 * Privacidade e LGPD — núcleo puro (Fase 17 da evolução, decisão
 * D26). Inventário de dados pessoais, retenção, consentimento,
 * exportação e exclusão com prazo de graça como decisões
 * testáveis; a execução no banco vive em `lib/server/privacy.ts`
 * e as rotas em `app/api/conta/*`. A página pública é
 * `/privacidade` e o guia completo, `docs/PRIVACY.md`.
 *
 * Honestidade de escopo: isto é engenharia de privacidade, não
 * parecer jurídico. O checklist pré-lançamento comercial em
 * docs/PRIVACY.md declara o que depende de decisão jurídica do
 * mantenedor (controlador, encarregado, bases legais finais,
 * transferência internacional, menores).
 */

/** Versão vigente da política de privacidade exibida no app. */
export const PRIVACY_POLICY_VERSION = "2026-12-17";
export const PRIVACY_POLICY_UPDATED_AT = "17 de dezembro de 2026";

/** Prazo de graça da exclusão de conta (cancelável entrando). */
export const ACCOUNT_DELETION_GRACE_DAYS = 30;

/** Retenção definida por categoria (dias; null = enquanto a conta existir). */
export const RETENTION_DAYS = {
  /** Auditoria de conta/equipe (AuditLog). */
  auditoria: 365,
  /** Comandos do controle remoto (auditoria do culto). */
  comandosRemoto: 7,
  /** Sessões vencidas são apagadas na criação de outra e no uso. */
  sessaoValidade: 30,
  sessaoInatividade: 14,
  /** Tokens de conta vencidos/usados (limpeza oportunista). */
  tokensConta: 7,
  /** Baldes do rate limit distribuído (chave hasheada). */
  rateLimit: 2,
  /** Convites expirados/revogados (histórico da equipe). */
  convites: 180,
} as const;

export interface PersonalDataCategory {
  id: string;
  categoria: string;
  dados: string;
  finalidade: string;
  baseLegal: string;
  onde: string;
  retencao: string;
  compartilhamento: string;
}

/**
 * Inventário de dados pessoais tratados (LGPD art. 37 — registro
 * das operações). É a fonte única da página /privacidade e de
 * docs/PRIVACY.md; teste confere que toda categoria tem
 * finalidade, base legal, retenção e compartilhamento declarados.
 */
export const PERSONAL_DATA_INVENTORY: readonly PersonalDataCategory[] = [
  {
    id: "conta",
    categoria: "Conta",
    dados: "Nome (opcional), e-mail e senha guardada só como hash bcrypt",
    finalidade:
      "Criar e proteger a conta, entrar no app e sincronizar os dados entre aparelhos",
    baseLegal: "Execução de contrato (art. 7º, V)",
    onde: "Banco de dados na nuvem, quando configurado; sem nuvem, não existe conta",
    retencao: "Enquanto a conta existir; exclusão com 30 dias de graça",
    compartilhamento:
      "Provedor de banco de dados configurado pelo mantenedor (ex.: Neon)",
  },
  {
    id: "sessoes",
    categoria: "Sessões e aparelhos",
    dados:
      "Hash do token de sessão, rótulo grosseiro do aparelho (ex.: “Chrome no Windows”) e datas de criação/último uso — sem IP e sem user-agent cru",
    finalidade: "Manter o login, listar aparelhos e permitir revogar acessos",
    baseLegal: "Execução de contrato e segurança (art. 7º, V e IX)",
    onde: "Banco de dados; o token puro fica só no cookie httpOnly do navegador",
    retencao: "Validade de 30 dias e inatividade máxima de 14 dias",
    compartilhamento: "Provedor de banco de dados configurado pelo mantenedor",
  },
  {
    id: "conteudo",
    categoria: "Conteúdo da conta",
    dados:
      "Músicas e letras cadastradas, planos de culto, preferências, temas e dados bíblicos pessoais (favoritos, histórico, marcadores e anotações — que podem revelar convicção religiosa, dado sensível)",
    finalidade: "Operar a projeção e sincronizar a biblioteca entre aparelhos",
    baseLegal:
      "Execução de contrato (art. 7º, V); dado sensível só existe porque a pessoa o cadastra para o próprio uso (art. 11, II, “a”/consentimento ao cadastrar)",
    onde: "Banco de dados (conta) e navegador do operador (modo local/offline)",
    retencao: "Enquanto a conta existir; no navegador, até a pessoa limpar os dados do site",
    compartilhamento:
      "Ninguém, salvo o que a própria pessoa compartilha com a equipe da igreja",
  },
  {
    id: "equipe",
    categoria: "Igreja e equipe",
    dados: "Nome da igreja, papel de cada membro e nome/e-mail visíveis aos membros da mesma igreja",
    finalidade: "Trabalho em equipe com permissões (biblioteca e plano compartilhados)",
    baseLegal: "Execução de contrato e legítimo interesse da equipe (art. 7º, V e IX)",
    onde: "Banco de dados",
    retencao: "Enquanto o vínculo existir; sair da equipe apaga o vínculo",
    compartilhamento: "Somente membros da mesma igreja, conforme o papel",
  },
  {
    id: "convites",
    categoria: "Convites de equipe",
    dados: "E-mail alvo opcional, papel, validade e hash do código de uso único",
    finalidade: "Convidar uma pessoa para a equipe com o papel certo",
    baseLegal: "Legítimo interesse (art. 7º, IX)",
    onde: "Banco de dados; o código puro é mostrado uma vez a quem convida",
    retencao: "Convite vale até 30 dias; histórico limpo após 180 dias",
    compartilhamento: "Quem convida compartilha o código pelo canal que escolher",
  },
  {
    id: "remoto",
    categoria: "Controle remoto",
    dados:
      "Nome informado do aparelho pareado, papel no culto, hash do token e registro de comandos (quem/quando/o quê) — sem IP e sem user-agent",
    finalidade: "Permitir que voluntários comandem a projeção com aprovação do operador",
    baseLegal: "Execução de contrato e legítimo interesse (art. 7º, V e IX)",
    onde: "Banco de dados (nuvem) ou memória do servidor local da igreja",
    retencao: "Sessão de 1 a 12 horas; comandos apagados após 7 dias",
    compartilhamento: "Operador principal da mesma conta",
  },
  {
    id: "auditoria",
    categoria: "Auditoria de segurança",
    dados:
      "Eventos de conta/equipe (login, troca de senha, convite, papel) com metadados saneados — nunca senha, token ou hash",
    finalidade: "Investigar abuso, responder a incidente e provar o que aconteceu",
    baseLegal: "Legítimo interesse e cumprimento de obrigação legal (art. 7º, II e IX)",
    onde: "Banco de dados",
    retencao: "365 dias; na exclusão da conta, os metadados são apagados",
    compartilhamento: "Somente o mantenedor do servidor",
  },
  {
    id: "rate-limit",
    categoria: "Limite de tentativas",
    dados: "Hash da chave de tentativa (IP e/ou e-mail hasheados) e contagem por janela",
    finalidade: "Frear força bruta e abuso sem guardar IP nem e-mail em claro",
    baseLegal: "Legítimo interesse — segurança (art. 7º, IX)",
    onde: "Banco de dados (distribuído) ou memória do processo (sem banco)",
    retencao: "Janelas de minutos; baldes vencidos limpos em até 2 dias",
    compartilhamento: "Ninguém — fica só no servidor",
  },
  {
    id: "email",
    categoria: "E-mails da conta",
    dados: "Endereço de e-mail e link de uso único (confirmação/recuperação/troca)",
    finalidade: "Confirmar e-mail, recuperar senha e confirmar troca de endereço",
    baseLegal: "Execução de contrato (art. 7º, V)",
    onde: "Provedor de e-mail configurado pelo mantenedor (ex.: Resend ou webhook próprio)",
    retencao: "Link de 1 a 48 horas, uso único; retenção do provedor é a dele",
    compartilhamento: "Provedor de e-mail configurado pelo mantenedor",
  },
  {
    id: "local",
    categoria: "Dados só no navegador",
    dados:
      "Biblioteca, planos, preferências, fila offline, mídia de tema enviada do arquivo local, pontos de restauração locais, data do último backup exportado, sessão do operador interrompida e a chave de API do Vagalume da busca online (localStorage/IndexedDB; a chave fica só no localStorage deste aparelho, fora de backup/sincronização)",
    finalidade: "Funcionar sem conta e sem internet durante o culto",
    baseLegal: "Execução do serviço no próprio aparelho (art. 7º, V)",
    onde: "Somente no navegador do operador — não sobe para servidor nenhum",
    retencao: "Até a pessoa limpar os dados do site ou restaurar um backup",
    compartilhamento: "Ninguém; quem tem acesso ao navegador lê esses dados",
  },
  {
    id: "midia-externa",
    categoria: "Mídia externa informada pelo operador",
    dados: "Endereço IP da máquina de projeção, visto pelo host da imagem/vídeo de fundo",
    finalidade: "Carregar fundo de tema ou mídia do plano a partir da URL informada",
    baseLegal: "Legítimo interesse do operador que informou a URL (art. 7º, IX)",
    onde: "Direto do navegador de projeção para o host da mídia",
    retencao: "A do host da mídia",
    compartilhamento: "O host da URL que o próprio operador informou",
  },
  {
    id: "busca-online",
    categoria: "Busca de música online (Vagalume ou LRCLIB)",
    dados:
      "Nome da música e/ou artista digitados pelo operador na busca, e o endereço IP da máquina dele, vistos pela fonte escolhida — Vagalume (api.vagalume.com.br, fonte padrão) ou LRCLIB (lrclib.net). No Vagalume vai também a chave de API pessoal do operador, guardada só neste aparelho (fora de backup, sincronização e exportação) e enviada direto ao Vagalume",
    finalidade:
      "Encontrar a letra para importar e revisar antes de salvar na biblioteca",
    baseLegal: "Legítimo interesse do operador que buscou (art. 7º, IX)",
    onde: "Direto do navegador do operador para a fonte escolhida; nada passa pelo servidor do LouvorPro e a busca só acontece quando o operador digita/busca",
    retencao: "A da fonte escolhida; no LouvorPro fica só a música importada e revisada, com a fonte e o link registrados, e a chave do Vagalume até o operador removê-la neste aparelho",
    compartilhamento:
      "Vagalume (vagalume.com.br) ou LRCLIB (lrclib.net), serviços gratuitos de letras, conforme a fonte escolhida na busca",
  },
] as const;

/** Canal do encarregado (DPO) configurável por ambiente. */
export interface PrivacyContact {
  controllerName: string | null;
  dpoEmail: string | null;
}

export function privacyContactFromEnv(
  env: Record<string, string | undefined>,
): PrivacyContact {
  const controllerName = env.PRIVACY_CONTROLLER_NAME?.trim() || null;
  const rawEmail = env.PRIVACY_DPO_EMAIL?.trim().toLowerCase() || null;
  const dpoEmail =
    rawEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : null;
  return { controllerName, dpoEmail };
}

// ------------------------------------------------------------- consentimento

export const acceptPrivacySchema = z.object({
  version: z.string().trim().min(1).max(40),
});

export function privacyAcceptanceCurrent(input: {
  privacyAcceptedAt?: Date | string | null | undefined;
  privacyVersion?: string | null | undefined;
}): boolean {
  return Boolean(input.privacyAcceptedAt) && input.privacyVersion === PRIVACY_POLICY_VERSION;
}

// ------------------------------------------------------------------ exclusão

export type AccountDeletionState =
  | { status: "ativa" }
  | { status: "exclusao-agendada"; requestedAt: string; scheduledFor: string; daysLeft: number }
  | { status: "excluir-agora"; scheduledFor: string };

export function deletionSchedule(
  requestedAt: Date = new Date(),
): { requestedAt: Date; scheduledFor: Date } {
  return {
    requestedAt,
    scheduledFor: new Date(
      requestedAt.getTime() + ACCOUNT_DELETION_GRACE_DAYS * 24 * 60 * 60 * 1000,
    ),
  };
}

/**
 * Estado da exclusão: agendada é cancelável durante todo o prazo
 * de graça (entrar na conta e cancelar); vencido o prazo, a
 * conta é apagada na próxima interação (login/sessão) — sem
 * processo agendado pago, a purga é preguiçosa e declarada.
 */
export function accountDeletionState(
  input: {
    deletionRequestedAt?: Date | string | null | undefined;
    deletionScheduledFor?: Date | string | null | undefined;
  },
  now: Date = new Date(),
): AccountDeletionState {
  if (!input.deletionScheduledFor) return { status: "ativa" };
  const scheduledFor = new Date(input.deletionScheduledFor);
  if (Number.isNaN(scheduledFor.getTime())) return { status: "ativa" };
  if (scheduledFor.getTime() <= now.getTime()) {
    return { status: "excluir-agora", scheduledFor: scheduledFor.toISOString() };
  }
  const requestedAt = input.deletionRequestedAt
    ? new Date(input.deletionRequestedAt).toISOString()
    : scheduledFor.toISOString();
  return {
    status: "exclusao-agendada",
    requestedAt,
    scheduledFor: scheduledFor.toISOString(),
    daysLeft: Math.ceil(
      (scheduledFor.getTime() - now.getTime()) / (24 * 60 * 60 * 1000),
    ),
  };
}

export const deleteAccountSchema = z.object({
  password: z.string().min(1, "Informe sua senha para confirmar.").max(72),
  // Confirmação forte digitada, além da senha.
  confirmacao: z.literal("EXCLUIR", {
    message: "Digite EXCLUIR para confirmar o pedido de exclusão.",
  }),
});

// ---------------------------------------------------------------- exportação

const SENSITIVE_EXPORT_KEY =
  /password|senha|token|secret|hash|cookie|authorization|codeHash/i;

/**
 * Defesa em profundidade da exportação: mesmo que uma consulta
 * futura traga campo sensível, ele não sai no arquivo do titular.
 */
export function stripSensitiveExportFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSensitiveExportFields);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_EXPORT_KEY.test(key)) continue;
      clean[key] = stripSensitiveExportFields(entry);
    }
    return clean;
  }
  return value;
}

export interface DataExportInput {
  exportedAt: string;
  profile: Record<string, unknown>;
  churches: unknown;
  personalContent: unknown;
  sessions: unknown;
  remoteDevices: unknown;
  invitesCreated: unknown;
  auditEvents: unknown;
  auditTruncated: boolean;
}

/**
 * Arquivo de exportação do titular (LGPD art. 18, II/V): tudo o
 * que a nuvem guarda sobre a conta, em JSON legível, sem hash de
 * senha/token/código. Dados só do navegador não estão aqui — o
 * backup local do app cobre essa parte, e o arquivo declara isso.
 */
export function buildDataExport(input: DataExportInput): Record<string, unknown> {
  const clean = stripSensitiveExportFields({
    app: "LouvorPro",
    tipo: "exportacao-de-dados-da-conta",
    versao: 1,
    exportadoEm: input.exportedAt,
    politicaDePrivacidadeVersao: PRIVACY_POLICY_VERSION,
    perfil: input.profile,
    igrejasEEquipe: input.churches,
    conteudoPessoal: input.personalContent,
    sessoes: input.sessions,
    dispositivosRemotos: input.remoteDevices,
    convitesCriados: input.invitesCreated,
    auditoria: input.auditEvents,
    auditoriaTruncada: input.auditTruncated,
    observacoes: [
      "Senha, tokens e códigos nunca são exportados: no servidor eles existem só como hash.",
      "Dados guardados só neste navegador (modo local, fila offline, mídia de tema local, pontos de restauração locais) não estão neste arquivo — use o backup do app para essa parte.",
      "Conteúdo compartilhado da igreja pertence à equipe; aqui vão seus vínculos e o que você criou, não a biblioteca inteira das igrejas.",
    ],
  }) as Record<string, unknown>;
  return clean;
}
