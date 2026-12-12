"use client";

import { useEffect, useState } from "react";
import { Stage } from "@/components/Stage";
import { readProjectionState, subscribeProjection } from "@/lib/projection";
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
 */
export default function ProjecaoPage() {
  const [state, setState] = useState<ProjectionState>(
    () => readProjectionState() ?? WAITING_STATE,
  );
  const [pulse, setPulse] = useState({ strength: 0, seq: 0 });

  useEffect(
    () =>
      subscribeProjection((message) => {
        if (message.type === "state") {
          setState(message.state);
        } else {
          setPulse((prev) => ({
            strength: message.strength,
            seq: prev.seq + 1,
          }));
        }
      }),
    [],
  );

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
