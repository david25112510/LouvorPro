"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "@/lib/lyrics";
import {
  projectionConnectionStatus,
  type ProjectionConnection,
} from "@/lib/operator";
import {
  messageOutputRole,
  OUTPUT_ROLES,
  outputConnectionStatus,
  type OutputConnection,
} from "@/lib/outputs";
import { publishProjection, subscribeProjection } from "@/lib/projection";
import type { OutputRole, ProjectionState, TempoInfo } from "@/lib/types";
import type { BeatPulse } from "./useBeat";

/**
 * Publicação operador → janela de projeção: estado com `seq` crescente
 * + `session` desta aba (a projeção ignora o velho/fora de ordem),
 * resposta ao `request-state` de reconexão e pulsos de batida — que em
 * emergência (e nos comandos que calam o telão: preta/logo/ocultar/
 * congelado/pausado) nunca são publicados nem exibidos.
 *
 * Fase 4: também ouve o ack/heartbeat da projeção e deriva o indicador
 * de conexão (conectada/aguardando/reconectando) da idade do último
 * aviso, reavaliado a cada segundo.
 *
 * Fase 7: a presença é por saída (telão/palco/transmissão/celular) —
 * cada ack/heartbeat/`bye` carrega papel+instância e o operador sabe
 * qual saída caiu para reabrir num clique, sem uma derrubar a outra.
 * Mensagem antiga sem papel conta como telão principal. `connection`
 * continua sendo o status do telão (indicador histórico do painel).
 */
export function useProjectionPublisher(
  state: ProjectionState,
  suppressPulse: boolean,
) {
  const [session] = useState(() => newId("operador"));
  const seqRef = useRef(0);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const suppressRef = useRef(suppressPulse);
  useEffect(() => {
    suppressRef.current = suppressPulse;
  }, [suppressPulse]);

  const [pulse, setPulse] = useState<{
    strength: number;
    seq: number;
    tempo?: TempoInfo;
  }>({ strength: 0, seq: 0 });
  const [beatFlash, setBeatFlash] = useState(false);
  // Com o telão calado, o Stage recebe pulso zerado, mesmo que uma
  // batida antiga ainda esteja no estado.
  const stagePulse = suppressPulse ? { strength: 0, seq: pulse.seq } : pulse;

  const [lastSeenAt, setLastSeenAt] = useState<
    Partial<Record<OutputRole, number>>
  >({});
  const [closedOutputs, setClosedOutputs] = useState<
    Partial<Record<OutputRole, boolean>>
  >({});
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const connection: ProjectionConnection = projectionConnectionStatus(
    lastSeenAt.main ?? null,
    now,
  );
  const outputConnections = Object.fromEntries(
    OUTPUT_ROLES.map((role) => [
      role,
      outputConnectionStatus({
        lastSeenAt: lastSeenAt[role] ?? null,
        now,
        windowClosed: closedOutputs[role] === true,
      }),
    ]),
  ) as Record<OutputRole, OutputConnection>;

  /** Publica com seq crescente + sessão, para a projeção ignorar o velho. */
  const publishCurrent = useCallback(() => {
    seqRef.current += 1;
    publishProjection({
      type: "state",
      state: {
        ...stateRef.current,
        seq: seqRef.current,
        session,
        updatedAt: Date.now(),
      },
    });
  }, [session]);

  useEffect(() => {
    publishCurrent();
  }, [state, publishCurrent]);

  // Reconexão + presença por saída: cada janela pede o estado ao abrir/
  // ganhar foco (respondemos com o atual — o handshake restaura sem
  // piscar conteúdo errado) e confirma presença com ack/heartbeat.
  // Só contam avisos da nossa sessão (outra aba do operador projetando
  // não faz esta aqui parecer conectada). `bye` marca a saída fechada
  // na hora; um ack/heartbeat posterior (reabriu/recarregou) limpa a
  // marca. Estados/pulsos recebidos são eco de outros operadores.
  useEffect(
    () =>
      subscribeProjection((message) => {
        if (message.type === "request-state") {
          const role = messageOutputRole(message.role);
          setClosedOutputs((current) =>
            current[role] ? { ...current, [role]: false } : current,
          );
          publishCurrent();
        } else if (message.type === "ack" || message.type === "heartbeat") {
          if (message.session && message.session !== session) return;
          const role = messageOutputRole(message.role);
          setLastSeenAt((current) => ({ ...current, [role]: Date.now() }));
          setClosedOutputs((current) =>
            current[role] ? { ...current, [role]: false } : current,
          );
        } else if (message.type === "bye") {
          const role = messageOutputRole(message.role);
          setClosedOutputs((current) => ({ ...current, [role]: true }));
        }
      }),
    [publishCurrent, session],
  );

  /** Janela conhecida fechada pelo handle (complementa o aviso `bye`). */
  const markOutputClosed = useCallback((role: OutputRole, closed: boolean) => {
    setClosedOutputs((current) =>
      current[role] === closed ? current : { ...current, [role]: closed },
    );
  }, []);

  const handlePulse = useCallback((beat: BeatPulse) => {
    // Telão calado (emergência/preta/logo/ocultar/congelado/pausado):
    // nenhum pulso é publicado nem exibido.
    if (suppressRef.current) return;
    setPulse((prev) => ({
      strength: beat.strength,
      seq: prev.seq + 1,
      tempo: beat.tempo,
    }));
    setBeatFlash(true);
    window.setTimeout(() => setBeatFlash(false), 90);
    publishProjection({
      type: "pulse",
      strength: beat.strength,
      tempo: beat.tempo,
    });
  }, []);

  return {
    publishCurrent,
    handlePulse,
    stagePulse,
    beatFlash,
    connection,
    outputConnections,
    markOutputClosed,
  };
}
