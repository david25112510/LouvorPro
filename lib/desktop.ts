import {
  DEFAULT_WINDOW_SIZE,
  OUTPUT_LABELS,
  OUTPUT_ROLES,
  OUTPUT_ROUTES,
  type ScreenInfo,
  type WindowGeometry,
} from "./outputs";
import type { OutputRole } from "./types";

/**
 * Aplicativo Windows com Tauri (Fase 20 da evolução, decisão D29) —
 * lógica pura, sem DOM e sem importar o Tauri.
 *
 * O desktop é a MESMA aplicação web dentro de uma casca nativa
 * (WebView2): exportação estática do Next servida pelo Tauri, modo
 * local completo e offline. Quem fala com as APIs nativas (janelas,
 * monitores, diálogos, atalhos globais) é o adaptador em
 * lib/platform/desktop.ts, com import dinâmico — na web nada disto
 * entra no caminho crítico e o comportamento atual não muda.
 *
 * Aqui ficam só as decisões testáveis: detecção da casca, rótulo/rota
 * de cada janela de saída, escolha de monitor, geometria lógica,
 * base da API remota e atalhos globais. Guia completo (compilar,
 * instalar, limites, homologação): docs/DESKTOP.md.
 */

// ------------------------------------------------------------ detecção

/**
 * A página está rodando dentro da casca Tauri? O runtime injeta
 * `__TAURI_INTERNALS__` na janela; fora dela (navegador, PWA, SSR)
 * é falso. Recebe a janela como parâmetro para ser testável sem DOM.
 */
export function isDesktopWindow(candidate: unknown): boolean {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    "__TAURI_INTERNALS__" in candidate
  );
}

// ------------------------------------------------- janelas das saídas

/** Rótulo da janela do operador (a janela inicial do tauri.conf.json). */
export const OPERATOR_WINDOW_LABEL = "main";

/**
 * Rótulo nativo de cada saída. O padrão `projecao-*` é o que a
 * capability restrita (src-tauri/capabilities/projecao.json) cobre:
 * janela de projeção não recebe diálogo de arquivo, sistema de
 * arquivos nem atalho global — só o canal de eventos com o operador.
 */
export const DESKTOP_OUTPUT_LABELS: Record<OutputRole, string> = {
  main: "projecao-main",
  stage: "projecao-stage",
  stream: "projecao-stream",
  mobile: "projecao-mobile",
};

export function desktopOutputLabel(role: OutputRole): string {
  return DESKTOP_OUTPUT_LABELS[role];
}

/** Rota estática que a janela nativa de cada saída carrega. */
export function desktopOutputRoute(role: OutputRole): string {
  return OUTPUT_ROUTES[role];
}

/** Título da janela nativa (barra de tarefas/Alt-Tab do Windows). */
export function desktopOutputTitle(role: OutputRole): string {
  return `LouvorPro — ${OUTPUT_LABELS[role]}`;
}

/** Papel a partir do rótulo nativo; rótulo desconhecido = null. */
export function outputRoleFromDesktopLabel(label: unknown): OutputRole | null {
  if (typeof label !== "string") return null;
  for (const role of OUTPUT_ROLES) {
    if (DESKTOP_OUTPUT_LABELS[role] === label) return role;
  }
  return null;
}

// ------------------------------------------------------------ monitores

/** Monitor como o Tauri o descreve (pixels físicos + fator de escala). */
export interface DesktopMonitor {
  name: string | null;
  /** Posição do canto superior esquerdo, em pixels físicos. */
  position: { x: number; y: number };
  /** Resolução, em pixels físicos. */
  size: { width: number; height: number };
  scaleFactor: number;
  isPrimary: boolean;
}

function logical(value: number, scaleFactor: number): number {
  const scale =
    Number.isFinite(scaleFactor) && scaleFactor > 0 ? scaleFactor : 1;
  return Math.round(value / scale);
}

/**
 * Geometria lógica (a unidade que a criação de janela do Tauri
 * espera) para ocupar um monitor inteiro. Monitor inválido = null.
 */
export function monitorGeometry(
  monitor: DesktopMonitor | null | undefined,
): WindowGeometry | null {
  if (!monitor) return null;
  const { position, size } = monitor;
  if (
    !Number.isFinite(position?.x) ||
    !Number.isFinite(position?.y) ||
    !Number.isFinite(size?.width) ||
    !Number.isFinite(size?.height) ||
    size.width <= 0 ||
    size.height <= 0
  ) {
    return null;
  }
  return {
    x: logical(position.x, monitor.scaleFactor),
    y: logical(position.y, monitor.scaleFactor),
    width: logical(size.width, monitor.scaleFactor),
    height: logical(size.height, monitor.scaleFactor),
  };
}

/**
 * Monitor onde uma saída deve abrir em tela cheia:
 * 1. o monitor pedido explicitamente (nome escolhido pelo operador);
 * 2. senão, o primeiro monitor que NÃO é o principal (o projetor/TV —
 *    o operador fica na tela dele);
 * 3. com um monitor só, ele mesmo (a saída abre por cima; fechar a
 *    projeção nunca derruba o operador).
 * Lista vazia/inválida = null (abre em janela comum, sem tela cheia).
 */
export function chooseOutputMonitor(
  monitors: readonly DesktopMonitor[],
  preferredName?: string | null,
): DesktopMonitor | null {
  const valid = monitors.filter((monitor) => monitorGeometry(monitor));
  if (valid.length === 0) return null;
  if (preferredName) {
    const preferred = valid.find((monitor) => monitor.name === preferredName);
    if (preferred) return preferred;
  }
  return valid.find((monitor) => !monitor.isPrimary) ?? valid[0];
}

/**
 * Monitores no formato que o painel de saídas já entende
 * (ScreenInfo da detecção web): no desktop, "Detectar telas" usa os
 * monitores nativos em vez da Window Management API.
 */
export function monitorsToScreens(
  monitors: readonly DesktopMonitor[],
): ScreenInfo[] {
  const screens: ScreenInfo[] = [];
  for (const monitor of monitors) {
    const geometry = monitorGeometry(monitor);
    if (!geometry) continue;
    screens.push({
      label: monitor.name?.trim() || `Monitor ${screens.length + 1}`,
      left: geometry.x,
      top: geometry.y,
      width: geometry.width,
      height: geometry.height,
      isPrimary: monitor.isPrimary,
      isInternal: false,
    });
  }
  return screens;
}

/**
 * Opções de criação da janela nativa de uma saída: geometria lembrada
 * ou a do monitor escolhido (tela cheia), senão o tamanho padrão do
 * papel. Pura para o teste conferir sem abrir janela nenhuma.
 */
export function desktopWindowOptions(input: {
  role: OutputRole;
  geometry?: WindowGeometry | null;
  fullscreen?: boolean;
}): {
  label: string;
  url: string;
  title: string;
  x?: number;
  y?: number;
  width: number;
  height: number;
  fullscreen: boolean;
  focus: boolean;
} {
  const size = input.geometry ?? DEFAULT_WINDOW_SIZE[input.role];
  return {
    label: desktopOutputLabel(input.role),
    url: desktopOutputRoute(input.role),
    title: desktopOutputTitle(input.role),
    ...(input.geometry
      ? { x: input.geometry.x, y: input.geometry.y }
      : {}),
    width: size.width,
    height: size.height,
    fullscreen: input.fullscreen === true,
    focus: true,
  };
}

// ------------------------------------------------------- API remota/nuvem

/**
 * Base da API remota (conta/sync/remoto/equipe) no desktop.
 *
 * Na web as rotas /api/* são da própria origem e a base é vazia. No
 * desktop não há servidor local: a nuvem, quando for ligada, é
 * alcançada pela base configurada na compilação do front
 * (NEXT_PUBLIC_LOUVORPRO_API_BASE, sem segredo — é só um endereço).
 * Sem base, o desktop é modo local completo e os painéis de conta/
 * sincronização/remoto declaram isso em vez de fingir conexão.
 *
 * Limite declarado (docs/DESKTOP.md): a sessão da web é cookie
 * httpOnly sameSite=lax pensado para a mesma origem; ela NÃO
 * atravessa automaticamente para o desktop. Ligar a conta no desktop
 * exige desenho próprio (CORS restrito + cookie cross-site ou token
 * de dispositivo) quando a nuvem existir — nada aqui finge o contrário.
 */
export function normalizeApiBase(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\/+$/, "");
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    // Credencial embutida em URL nunca é base válida (nem vai para log).
    if (url.username || url.password) return null;
    return trimmed;
  } catch {
    return null;
  }
}

/** URL final de uma rota /api/*: base remota quando há, senão relativa. */
export function apiUrlFor(path: string, base: string | null): string {
  if (!base) return path;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export type CloudAvailability =
  | { available: true; reason: "web" | "api-remota" }
  | { available: false; reason: "desktop-sem-api" };

/**
 * A nuvem pode ser tentada neste ambiente? Na web, sempre (a resposta
 * do servidor distingue nuvem desligada de falta de internet, como já
 * fazia). No desktop sem base configurada, não: nem tenta, e a tela
 * declara o modo local.
 */
export function cloudAvailability(input: {
  desktop: boolean;
  apiBase: string | null;
}): CloudAvailability {
  if (!input.desktop) return { available: true, reason: "web" };
  if (input.apiBase) return { available: true, reason: "api-remota" };
  return { available: false, reason: "desktop-sem-api" };
}

/** Texto honesto exibido nos painéis de conta/remoto no desktop local. */
export const DESKTOP_LOCAL_ONLY_NOTICE =
  "O aplicativo Windows guarda a biblioteca, cultos, Bíblia e temas neste computador. Não é necessário criar conta ou ter internet para projetar. A nuvem é um serviço separado para sincronizar dados entre computadores; ainda não está configurada. Use a área de backup para guardar ou transferir sua biblioteca. A conexão com celulares na mesma rede é configurada no painel Controle remoto.";

// ------------------------------------------------------- atalhos globais

/**
 * Atalhos globais opcionais do desktop (plugin global-shortcut):
 * funcionam com outra janela em foco (o operador na mesa de som, o
 * PowerPoint do pastor na frente). Desligados por padrão — ligar é
 * opt-in explícito nos ajustes do operador, porque atalho global
 * "rouba" a combinação de todos os outros programas.
 *
 * As combinações usam Ctrl+Alt de propósito: os atalhos do operador
 * são teclas sem modificador (espaço, setas, letras) e o Ctrl+K da
 * Bíblia continua livre — nenhum conflito com o mapa personalizável.
 */
export const GLOBAL_SHORTCUT_PREF_KEY = "louvorpro.desktop.globalShortcuts";

export const DESKTOP_GLOBAL_SHORTCUTS = [
  {
    action: "next",
    accelerator: "CommandOrControl+Alt+Right",
    label: "Ctrl+Alt+→ — avançar frase",
  },
  {
    action: "prev",
    accelerator: "CommandOrControl+Alt+Left",
    label: "Ctrl+Alt+← — voltar frase",
  },
  {
    action: "black",
    accelerator: "CommandOrControl+Alt+P",
    label: "Ctrl+Alt+P — tela preta",
  },
  {
    action: "emergency",
    accelerator: "CommandOrControl+Alt+E",
    label: "Ctrl+Alt+E — tela de emergência",
  },
] as const;

export type DesktopShortcutAction =
  (typeof DESKTOP_GLOBAL_SHORTCUTS)[number]["action"];

/** Preferência guardada: só "1" liga; qualquer outra coisa = desligado. */
export function globalShortcutsEnabledFromPref(value: unknown): boolean {
  return value === "1";
}
