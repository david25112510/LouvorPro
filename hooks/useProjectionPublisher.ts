"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "@/lib/lyrics";
import { publishProjection, subscribeProjection } from "@/lib/projection";
import type { ProjectionState } from "@/lib/types";

/**
 * Publicação operador → janela de projeção: estado com `seq` crescente
 * + `session` desta aba (a projeção ignora o velho/fora de ordem),
 * resposta ao `request-state` de reconexão e pulsos de batida — que em
 * emergência nunca são publicados nem exibidos.
 */
export function useProjectionPublisher(
  state: ProjectionState,
  emergency: boolean,
) {
  const [session] = useState(() => newId("operador"));
  const seqRef = useRef(0);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const emergencyRef = useRef(emergency);
  useEffect(() => {
    emergencyRef.current = emergency;
  }, [emergency]);

  const [pulse, setPulse] = useState({ strength: 0, seq: 0 });
  const [beatFlash, setBeatFlash] = useState(false);
  // Em emergência o Stage recebe pulso zerado, mesmo que uma batida
  // antiga ainda esteja no estado.
  const stagePulse = emergency ? { strength: 0, seq: pulse.seq } : pulse;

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

  // Reconexão: a janela de projeção pede o estado ao abrir/ganhar foco;
  // respondemos com o estado atual. (Estados/pulsos recebidos aqui são
  // o eco de outros operadores e são ignorados.)
  useEffect(
    () =>
      subscribeProjection((message) => {
        if (message.type === "request-state") publishCurrent();
      }),
    [publishCurrent],
  );

  const handlePulse = useCallback((strength: number) => {
    // Emergência: nenhum pulso é publicado nem exibido.
    if (emergencyRef.current) return;
    setPulse((prev) => ({ strength, seq: prev.seq + 1 }));
    setBeatFlash(true);
    window.setTimeout(() => setBeatFlash(false), 90);
    publishProjection({ type: "pulse", strength });
  }, []);

  return { publishCurrent, handlePulse, stagePulse, beatFlash };
}
