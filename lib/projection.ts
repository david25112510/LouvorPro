import type { ProjectionMessage, ProjectionState } from "./types";

/**
 * Sincronização operador → janela de projeção.
 *
 * As duas janelas vivem no mesmo navegador/computador, então usamos
 * BroadcastChannel para tempo real e localStorage como reserva (a janela
 * de projeção lê o último estado ao abrir, mesmo se abrir depois).
 */

const CHANNEL_NAME = "louvorpro-projecao";
const STATE_KEY = "louvorpro.projection-state.v1";

export function publishProjection(message: ProjectionMessage): void {
  if (message.type === "state") {
    try {
      window.localStorage.setItem(STATE_KEY, JSON.stringify(message.state));
    } catch {
      // Sem armazenamento: o BroadcastChannel ainda entrega.
    }
  }
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(message);
    channel.close();
  } catch {
    // Navegador antigo sem BroadcastChannel: fica o localStorage.
  }
}

export function readProjectionState(): ProjectionState | null {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    return raw ? (JSON.parse(raw) as ProjectionState) : null;
  } catch {
    return null;
  }
}

export function subscribeProjection(
  onMessage: (message: ProjectionMessage) => void,
): () => void {
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<ProjectionMessage>) => {
      onMessage(event.data);
    };
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === STATE_KEY && event.newValue) {
      try {
        onMessage({ type: "state", state: JSON.parse(event.newValue) as ProjectionState });
      } catch {
        // Estado inválido: ignora.
      }
    }
  };
  window.addEventListener("storage", onStorage);

  return () => {
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
