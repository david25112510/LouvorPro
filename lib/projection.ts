import {
  parseProjectionMessage,
  parseProjectionState,
} from "./schemas";
import type { ProjectionMessage, ProjectionState } from "./types";

/**
 * Sincronização operador → janela de projeção.
 *
 * As duas janelas vivem no mesmo navegador/computador, então usamos
 * BroadcastChannel para tempo real e localStorage como reserva (a janela
 * de projeção lê o último estado ao abrir, mesmo se abrir depois).
 *
 * Toda mensagem recebida é validada; a janela de projeção pede o estado
 * atual ao abrir/ganhar foco/voltar a ficar visível (`request-state`) e
 * o operador responde — assim ela se reconecta sozinha se perder algo.
 * Estados carregam `seq` + `session` para ignorar mensagens antigas
 * fora de ordem.
 */

const CHANNEL_NAME = "louvorpro-projecao";
export const PROJECTION_STATE_KEY = "louvorpro.projection-state.v1";
const STATE_KEY = PROJECTION_STATE_KEY;

export function publishProjection(message: ProjectionMessage): void {
  const valid = parseProjectionMessage(message);
  if (!valid) return;
  if (valid.type === "state") {
    try {
      window.localStorage.setItem(STATE_KEY, JSON.stringify(valid.state));
    } catch {
      // Sem armazenamento: o BroadcastChannel ainda entrega.
    }
  }
  try {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(valid);
    channel.close();
  } catch {
    // Navegador antigo sem BroadcastChannel: fica o localStorage.
  }
}

/** Janela de projeção pede o estado atual ao operador. */
export function requestProjectionState(requestId?: string): void {
  publishProjection({ type: "request-state", requestId });
}

export function readProjectionState(): ProjectionState | null {
  try {
    const raw = window.localStorage.getItem(STATE_KEY);
    return raw ? parseProjectionState(JSON.parse(raw) as unknown) : null;
  } catch {
    return null;
  }
}

/**
 * Decide se um estado recebido é mais novo que o exibido.
 * Mesma sessão: só aceita `seq` maior. Sessões diferentes (outra aba do
 * operador): vale o `updatedAt` mais recente. Estados legados sem
 * seq/session são aceitos se não forem mais velhos que o atual.
 */
export function shouldAcceptProjectionState(
  current: ProjectionState,
  next: ProjectionState,
): boolean {
  if (
    current.session &&
    next.session &&
    current.session === next.session &&
    typeof current.seq === "number" &&
    typeof next.seq === "number"
  ) {
    return next.seq > current.seq;
  }
  if (current.updatedAt > 0 && next.updatedAt > 0) {
    return next.updatedAt >= current.updatedAt;
  }
  return true;
}

export function subscribeProjection(
  onMessage: (message: ProjectionMessage) => void,
): () => void {
  let channel: BroadcastChannel | null = null;
  try {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.onmessage = (event: MessageEvent<unknown>) => {
      const message = parseProjectionMessage(event.data);
      if (message) onMessage(message);
    };
  } catch {
    channel = null;
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === STATE_KEY && event.newValue) {
      try {
        const state = parseProjectionState(
          JSON.parse(event.newValue) as unknown,
        );
        if (state) onMessage({ type: "state", state });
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
