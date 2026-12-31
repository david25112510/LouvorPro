import {
  chooseOutputMonitor,
  DESKTOP_GLOBAL_SHORTCUTS,
  desktopOutputLabel,
  desktopWindowOptions,
  GLOBAL_SHORTCUT_PREF_KEY,
  globalShortcutsEnabledFromPref,
  monitorGeometry,
  monitorsToScreens,
  type DesktopMonitor,
  type DesktopShortcutAction,
} from "../desktop";
import type { ScreenInfo, WindowGeometry } from "../outputs";
import type { OutputRole } from "../types";
import { isDesktop } from "./api";

/**
 * Adaptador desktop (Fase 20, decisão D29): a única fronteira com as
 * APIs nativas do Tauri — janelas das saídas, monitores, diálogos de
 * arquivo e atalhos globais.
 *
 * Tudo é import dinâmico dentro das funções: na web (navegador/PWA)
 * nenhum código do Tauri é carregado e o comportamento atual
 * (window.open, download pelo navegador, input de arquivo) continua
 * exatamente como era. Cada função devolve null/false fora do
 * desktop ou em falha, e quem chama cai no caminho web — a casca
 * nunca pode derrubar o culto.
 *
 * Permissões nativas mínimas por janela:
 * src-tauri/capabilities/ (operador × projeção). Guia e limites:
 * docs/DESKTOP.md.
 */

export { isDesktop };

// ------------------------------------------------------------ monitores

async function listMonitors(): Promise<DesktopMonitor[]> {
  const { availableMonitors, primaryMonitor } = await import(
    "@tauri-apps/api/window"
  );
  const [monitors, primary] = await Promise.all([
    availableMonitors(),
    primaryMonitor().catch(() => null),
  ]);
  return monitors.map((monitor) => ({
    name: monitor.name,
    position: { x: monitor.position.x, y: monitor.position.y },
    size: { width: monitor.size.width, height: monitor.size.height },
    scaleFactor: monitor.scaleFactor,
    isPrimary:
      primary !== null &&
      monitor.position.x === primary.position.x &&
      monitor.position.y === primary.position.y &&
      monitor.size.width === primary.size.width &&
      monitor.size.height === primary.size.height,
  }));
}

/**
 * Telas detectadas no formato do painel de saídas (ScreenInfo).
 * Fora do desktop ou em falha: null (o painel usa a detecção web).
 */
export async function detectDesktopScreens(): Promise<ScreenInfo[] | null> {
  if (!isDesktop()) return null;
  try {
    return monitorsToScreens(await listMonitors());
  } catch {
    return null;
  }
}

// ------------------------------------------------------- janelas de saída

export interface DesktopOutputResult {
  ok: boolean;
  /** Mensagem compreensível quando não abriu (para o painel). */
  error?: string;
}

/**
 * Abre (ou foca/reposiciona) a janela nativa de uma saída.
 *
 * - Já aberta e sem tela pedida: só foca.
 * - Com tela pedida (ScreenInfo do painel): move para aquela
 *   geometria e entra em tela cheia nela.
 * - Sem tela pedida e sem geometria lembrada: se houver monitor
 *   secundário (projetor/TV), abre em tela cheia nele — é o gesto
 *   que o operador espera do aplicativo; com um monitor só, abre em
 *   janela comum com o tamanho padrão do papel.
 * - Fechar a projeção não derruba o operador: são janelas separadas,
 *   e `onClosed` avisa o painel para oferecer reabrir.
 */
export async function openDesktopOutput(input: {
  role: OutputRole;
  screen?: ScreenInfo;
  geometry?: WindowGeometry | null;
  onClosed?: (role: OutputRole) => void;
}): Promise<DesktopOutputResult> {
  if (!isDesktop()) return { ok: false };
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const { LogicalPosition, LogicalSize } = await import(
      "@tauri-apps/api/dpi"
    );
    const label = desktopOutputLabel(input.role);
    const existing = await WebviewWindow.getByLabel(label);

    const screenGeometry: WindowGeometry | null = input.screen
      ? {
          x: input.screen.left,
          y: input.screen.top,
          width: input.screen.width,
          height: input.screen.height,
        }
      : null;

    if (existing) {
      if (screenGeometry) {
        await existing.setFullscreen(false).catch(() => undefined);
        await existing.setPosition(
          new LogicalPosition(screenGeometry.x, screenGeometry.y),
        );
        await existing.setSize(
          new LogicalSize(screenGeometry.width, screenGeometry.height),
        );
        await existing.setFullscreen(true);
      }
      await existing.show().catch(() => undefined);
      await existing.setFocus();
      return { ok: true };
    }

    let geometry = screenGeometry ?? input.geometry ?? null;
    let fullscreen = screenGeometry !== null;
    if (!geometry) {
      const monitor = chooseOutputMonitor(
        await listMonitors().catch(() => []),
      );
      const monitorBox = monitorGeometry(monitor);
      // Só força tela cheia quando há um monitor além do principal:
      // com tela única, janela comum não esconde o operador.
      if (monitor && monitorBox && !monitor.isPrimary) {
        geometry = monitorBox;
        fullscreen = true;
      }
    }

    const options = desktopWindowOptions({
      role: input.role,
      geometry,
      fullscreen,
    });
    const created = new WebviewWindow(options.label, {
      url: options.url,
      title: options.title,
      x: options.x,
      y: options.y,
      width: options.width,
      height: options.height,
      fullscreen: options.fullscreen,
      focus: options.focus,
      // Fundo escuro da identidade: sem clarão branco ao abrir no telão.
      backgroundColor: [10, 10, 18],
    });

    const result = await new Promise<DesktopOutputResult>((resolve) => {
      let settled = false;
      const settle = (value: DesktopOutputResult) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      void created.once("tauri://created", () => settle({ ok: true }));
      void created.once("tauri://error", () =>
        settle({
          ok: false,
          error:
            "Não consegui abrir a janela de projeção do aplicativo. Tente de novo — ou use “Projetar nesta tela”.",
        }),
      );
      // Não trava o painel esperando um evento que pode não vir:
      // a presença (ack/heartbeat) confirma a saída de qualquer jeito.
      window.setTimeout(() => settle({ ok: true }), 3000);
    });

    if (result.ok && input.onClosed) {
      const onClosed = input.onClosed;
      void created.once("tauri://destroyed", () => onClosed(input.role));
    }
    return result;
  } catch {
    return {
      ok: false,
      error:
        "Não consegui abrir a janela de projeção do aplicativo. Tente de novo — ou use “Projetar nesta tela”.",
    };
  }
}

/** Fecha a janela nativa de uma saída (o operador continua aberto). */
export async function closeDesktopOutput(role: OutputRole): Promise<boolean> {
  if (!isDesktop()) return false;
  try {
    const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
    const existing = await WebviewWindow.getByLabel(
      desktopOutputLabel(role),
    );
    if (!existing) return false;
    await existing.close();
    return true;
  } catch {
    return false;
  }
}

// ---------------------------------------------------- diálogos de arquivo

export type NativeSaveResult = "salvo" | "cancelado" | "indisponivel";
export type NativeOpenResult =
  | { status: "lido"; name: string; text: string }
  | { status: "erro"; message: string }
  | { status: "cancelado" }
  | { status: "indisponivel" };

/**
 * Salva texto com o diálogo nativo "Salvar como" do Windows.
 * O caminho escolhido pelo operador é o único liberado para escrita
 * (o plugin de diálogo concede o escopo daquele arquivo ao plugin de
 * arquivos; não há acesso livre ao disco — ver capabilities).
 * Fora do desktop: "indisponivel" e quem chama usa o download web.
 */
export async function saveTextFileNative(input: {
  fileName: string;
  content: string;
  filterName: string;
  extensions: string[];
}): Promise<NativeSaveResult> {
  if (!isDesktop()) return "indisponivel";
  try {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const path = await save({
      defaultPath: input.fileName,
      filters: [{ name: input.filterName, extensions: input.extensions }],
    });
    if (!path) return "cancelado";
    const { writeTextFile } = await import("@tauri-apps/plugin-fs");
    await writeTextFile(path, input.content);
    return "salvo";
  } catch {
    return "indisponivel";
  }
}

/**
 * Abre e lê um arquivo de texto com o diálogo nativo do Windows
 * (importações). Mesmo escopo mínimo do salvar: só o arquivo que o
 * operador escolheu. Fora do desktop: "indisponivel".
 */
export async function openTextFileNative(input: {
  filterName: string;
  extensions: string[];
  maxBytes: number;
}): Promise<NativeOpenResult> {
  if (!isDesktop()) return { status: "indisponivel" };
  try {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const path = await open({
      multiple: false,
      directory: false,
      filters: [{ name: input.filterName, extensions: input.extensions }],
    });
    if (typeof path !== "string") return { status: "cancelado" };
    const { readTextFile, stat } = await import("@tauri-apps/plugin-fs");
    // O diálogo só libera o caminho escolhido pelo operador; stat usa
    // o mesmo escopo dinâmico, sem conceder acesso a outros arquivos.
    const info = await stat(path);
    if (!info.isFile || info.size > input.maxBytes) {
      return { status: "erro", message: "Arquivo acima do limite de importação. Nada foi importado." };
    }
    const text = await readTextFile(path);
    const name = path.split(/[\\/]/).pop() ?? path;
    return { status: "lido", name, text };
  } catch {
    return { status: "indisponivel" };
  }
}

// ------------------------------------------------------- atalhos globais

/** Evento interno: a preferência de atalhos globais mudou na tela. */
export const GLOBAL_SHORTCUTS_EVENT = "louvorpro:desktop-global-shortcuts";

export function globalShortcutsEnabled(): boolean {
  try {
    return globalShortcutsEnabledFromPref(
      window.localStorage.getItem(GLOBAL_SHORTCUT_PREF_KEY),
    );
  } catch {
    return false;
  }
}

export function setGlobalShortcutsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(GLOBAL_SHORTCUT_PREF_KEY, enabled ? "1" : "0");
  } catch {
    // Sem armazenamento a preferência vale só nesta sessão.
  }
  window.dispatchEvent(new Event(GLOBAL_SHORTCUTS_EVENT));
}

/**
 * Registra os atalhos globais opt-in (lib/desktop.ts) chamando as
 * mesmas ações do operador. Devolve o cancelamento. Fora do desktop
 * ou em falha (combinação já tomada por outro programa): devolve
 * null e nada muda — atalho global é conveniência, nunca requisito.
 */
export async function registerDesktopGlobalShortcuts(
  onAction: (action: DesktopShortcutAction) => void,
): Promise<(() => void) | null> {
  if (!isDesktop()) return null;
  try {
    const { register, unregister } = await import(
      "@tauri-apps/plugin-global-shortcut"
    );
    const registered: string[] = [];
    for (const shortcut of DESKTOP_GLOBAL_SHORTCUTS) {
      await register(shortcut.accelerator, (event) => {
        if (event.state === "Pressed") onAction(shortcut.action);
      });
      registered.push(shortcut.accelerator);
    }
    return () => {
      for (const accelerator of registered) {
        void unregister(accelerator).catch(() => undefined);
      }
    };
  } catch {
    return null;
  }
}
