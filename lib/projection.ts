import {
  parseProjectionMessage,
  parseProjectionState,
} from "./schemas";
import { browserChannel } from "./platform/channel";
import {
  browserStorage,
  subscribeStorageChanges,
} from "./platform/storage";
import type { OutputRole, ProjectionMessage, ProjectionState } from "./types";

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
 *
 * Fase 4: a projeção confirma cada estado aplicado (`ack`) e avisa que
 * está viva a cada poucos segundos (`heartbeat`); o operador deriva o
 * indicador conectada/aguardando/reconectando da idade do último aviso.
 * Fase 7: ack/heartbeat/request-state carregam papel+instância da saída
 * (telão/palco/transmissão/celular acompanhados separadamente) e a
 * saída avisa ao fechar (`bye`). Presença só viaja pelo canal — não é
 * gravada no armazenamento.
 */

const CHANNEL_NAME = "louvorpro-projecao";
export const PROJECTION_STATE_KEY = "louvorpro.projection-state.v1";
const STATE_KEY = PROJECTION_STATE_KEY;

export function publishProjection(message: ProjectionMessage): void {
  const valid = parseProjectionMessage(message);
  if (!valid) return;
  if (valid.type === "state") {
    try {
      browserStorage.set(STATE_KEY, JSON.stringify(valid.state));
    } catch {
      // Sem armazenamento: o BroadcastChannel ainda entrega.
    }
  }
  // Navegador antigo sem BroadcastChannel: fica o armazenamento.
  browserChannel(CHANNEL_NAME).publish(valid);
}

/** Identidade de uma janela de saída (Fase 7): papel + instância. */
export interface OutputIdentity {
  role: OutputRole;
  outputId: string;
}

/** Janela de saída pede o estado atual ao operador (reconexão). */
export function requestProjectionState(
  identity?: OutputIdentity,
  requestId?: string,
): void {
  publishProjection({
    type: "request-state",
    requestId,
    role: identity?.role,
    outputId: identity?.outputId,
  });
}

/** Saída confirma ao operador que aplicou um estado (handshake). */
export function publishProjectionAck(
  state: ProjectionState,
  identity?: OutputIdentity,
): void {
  publishProjection({
    type: "ack",
    seq: state.seq,
    session: state.session,
    at: Date.now(),
    role: identity?.role,
    outputId: identity?.outputId,
  });
}

/** Saída avisa que continua viva (heartbeat do indicador). */
export function publishProjectionHeartbeat(
  state: ProjectionState,
  identity?: OutputIdentity,
): void {
  publishProjection({
    type: "heartbeat",
    seq: state.seq,
    session: state.session,
    at: Date.now(),
    role: identity?.role,
    outputId: identity?.outputId,
  });
}

/** Saída fechando/recarregando: o operador marca fechada e oferece reabrir. */
export function publishProjectionBye(identity: OutputIdentity): void {
  publishProjection({
    type: "bye",
    at: Date.now(),
    role: identity.role,
    outputId: identity.outputId,
  });
}

export function readProjectionState(): ProjectionState | null {
  try {
    const raw = browserStorage.get(STATE_KEY);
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
  const unsubscribeChannel = browserChannel(CHANNEL_NAME).subscribe((data) => {
    const message = parseProjectionMessage(data);
    if (message) onMessage(message);
  });

  const unsubscribeStorage = subscribeStorageChanges((key, newValue) => {
    if (key === STATE_KEY && newValue) {
      try {
        const state = parseProjectionState(
          JSON.parse(newValue) as unknown,
        );
        if (state) onMessage({ type: "state", state });
      } catch {
        // Estado inválido: ignora.
      }
    }
  });

  return () => {
    unsubscribeChannel();
    unsubscribeStorage();
  };
}
