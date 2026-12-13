"use client";

import { useEffect, useRef, useState } from "react";
import { Stage } from "@/components/Stage";
import {
  readProjectionState,
  requestProjectionState,
  shouldAcceptProjectionState,
  subscribeProjection,
} from "@/lib/projection";
import type { ProjectionState } from "@/lib/types";

const WAITING_STATE: ProjectionState = {
  phrase: "Aguardando o operador…",
  nextPhrase: "",
  songTitle: "",
  themeIndex: 0,
  wordMs: 420,
  emergency: false,
  phraseKey: "aguardando",
  updatedAt: 0,
};

/**
 * Janela do telão: sem controles, sincronizada com o operador via
 * BroadcastChannel + localStorage. Clique para tela cheia.
 *
 * O estado inicial é determinístico (WAITING) para não haver mismatch
 * de hidratação; o estado salvo só é lido em efeito. Ao abrir, ganhar
 * foco ou voltar a ficar visível/online, pede o estado atual ao
 * operador (`request-state`) para se reconectar sozinha.
 */
export default function ProjecaoPage() {
  const [state, setState] = useState<ProjectionState>(WAITING_STATE);
  const [pulse, setPulse] = useState({ strength: 0, seq: 0 });
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    const applyState = (next: ProjectionState) => {
      if (shouldAcceptProjectionState(stateRef.current, next)) {
        stateRef.current = next;
        setState(next);
      }
    };

    // Estado salvo (se o operador já estava projetando) + pedido de
    // reconexão para receber o estado vivo mais recente.
    const saved = readProjectionState();
    if (saved) applyState(saved);

    const requestState = () => {
      const stored = readProjectionState();
      if (stored) applyState(stored);
      requestProjectionState();
    };
    requestState();

    const unsubscribe = subscribeProjection((message) => {
      if (message.type === "state") {
        applyState(message.state);
      } else if (message.type === "pulse") {
        if (!stateRef.current.emergency) {
          setPulse((prev) => ({
            strength: message.strength,
            seq: prev.seq + 1,
          }));
        }
      }
      // "request-state" é para o operador responder; aqui ignoramos.
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") requestState();
    };
    window.addEventListener("focus", requestState);
    window.addEventListener("online", requestState);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      unsubscribe();
      window.removeEventListener("focus", requestState);
      window.removeEventListener("online", requestState);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement.requestFullscreen().catch(() => undefined);
    }
  };

  return (
    <div
      className="fixed inset-0 cursor-pointer"
      onClick={toggleFullscreen}
      title="Clique para tela cheia"
    >
      <Stage state={state} pulse={pulse} />
    </div>
  );
}
