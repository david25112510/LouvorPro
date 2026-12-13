"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "@/lib/lyrics";
import {
  projectionConnectionStatus,
  type ProjectionConnection,
} from "@/lib/operator";
import { publishProjection, subscribeProjection } from "@/lib/projection";
import type { ProjectionState } from "@/lib/types";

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

  const [pulse, setPulse] = useState({ strength: 0, seq: 0 });
  const [beatFlash, setBeatFlash] = useState(false);
  // Com o telão calado, o Stage recebe pulso zerado, mesmo que uma
  // batida antiga ainda esteja no estado.
  const stagePulse = suppressPulse ? { strength: 0, seq: pulse.seq } : pulse;

  const [lastAckAt, setLastAckAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const connection: ProjectionConnection = projectionConnectionStatus(
    lastAckAt,
    now,
  );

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

  // Reconexão + presença: a janela de projeção pede o estado ao abrir/
  // ganhar foco (respondemos com o atual) e confirma presença com
  // ack/heartbeat. Só contam avisos da nossa sessão (outra aba do
  // operador projetando não faz esta aqui parecer conectada). Estados/
  // pulsos recebidos são o eco de outros operadores e são ignorados.
  useEffect(
    () =>
      subscribeProjection((message) => {
        if (message.type === "request-state") {
          publishCurrent();
        } else if (message.type === "ack" || message.type === "heartbeat") {
          if (message.session && message.session !== session) return;
          setLastAckAt(Date.now());
        }
      }),
    [publishCurrent, session],
  );

  const handlePulse = useCallback((strength: number) => {
    // Telão calado (emergência/preta/logo/ocultar/congelado/pausado):
    // nenhum pulso é publicado nem exibido.
    if (suppressRef.current) return;
    setPulse((prev) => ({ strength, seq: prev.seq + 1 }));
    setBeatFlash(true);
    window.setTimeout(() => setBeatFlash(false), 90);
    publishProjection({ type: "pulse", strength });
  }, []);

  return { publishCurrent, handlePulse, stagePulse, beatFlash, connection };
}
