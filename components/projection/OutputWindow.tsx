"use client";

import { useEffect, useRef, useState } from "react";
import { Stage } from "@/components/Stage";
import { LogoSymbol } from "@/components/brand/Logo";
import { newId } from "@/lib/lyrics";
import {
  chromaColor,
  defaultOutputConfig,
  OUTPUT_LABELS,
} from "@/lib/outputs";
import { normalizeStreamProjection, resolveStreamScene } from "@/lib/stream";
import {
  publishProjectionAck,
  publishProjectionBye,
  publishProjectionHeartbeat,
  readProjectionState,
  requestProjectionState,
  shouldAcceptProjectionState,
  subscribeProjection,
  type OutputIdentity,
} from "@/lib/projection";
import { saveOutputWindowGeometry } from "@/lib/repository";
import type { OutputRole, ProjectionState, TempoInfo } from "@/lib/types";

/**
 * Tela calma de espera/recuperação: identidade LouvorPro, sem texto
 * técnico. É o que a congregação vê enquanto o operador não abriu (ou
 * se algo falhar) — nunca uma tela de erro.
 */
const WAITING_STATE: ProjectionState = {
  version: 10,
  phrase: "",
  nextPhrase: "",
  songTitle: "",
  themeIndex: 0,
  wordMs: 420,
  emergency: false,
  phraseKey: "aguardando",
  updatedAt: 0,
  displayMode: "logo",
  frozen: false,
  animationsPaused: true,
};

/**
 * Janela de uma saída de projeção (Fase 7): telão, retorno do palco,
 * transmissão ou celular — mesma sincronização, papel próprio.
 *
 * Robustez ao vivo:
 * - nasce na tela calma com identidade (sem piscar conteúdo errado);
 *   o estado salvo é aplicado em efeito e o `request-state` pede o
 *   estado vivo ao operador (handshake) ao abrir, ganhar foco, voltar
 *   a ficar visível ou voltar a rede — fechar/recarregar no meio do
 *   culto volta sozinho à frase atual;
 * - confirma presença com ack/heartbeat carregando papel+instância e
 *   avisa ao fechar (`bye`) para o operador oferecer reabrir;
 * - lembra posição/tamanho neste computador (a próxima abertura volta
 *   para o mesmo monitor/lugar);
 * - Fase 13: a saída transmissão restaura modo/contagem/créditos pelo
 *   mesmo handshake (contagem por timestamp) e nunca mostra mensagem
 *   do palco, histórico ou controles;
 * - Fase 11: a saída palco é o monitor de retorno da banda
 *   (StageMonitor) — reconecta pelo mesmo handshake e restaura frase,
 *   mensagem vigente e cronômetro por timestamp;
 * - clique entra/sai de tela cheia (Fullscreen API; o navegador pode
 *   exigir o gesto nesta janela — transmissão não captura clique,
 *   para não atrapalhar a captura da live).
 *
 * O estado inicial é determinístico para não haver mismatch de
 * hidratação; armazenamento só é lido em efeito.
 */
export function OutputWindow({ role }: { role: OutputRole }) {
  const [state, setState] = useState<ProjectionState>(WAITING_STATE);
  const [pulse, setPulse] = useState<{
    strength: number;
    seq: number;
    tempo?: TempoInfo;
  }>({ strength: 0, seq: 0 });
  const [identity] = useState<OutputIdentity>(() => ({
    role,
    outputId: newId(`saida-${role}`),
  }));
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Fundo da página acompanha a saída: transparente/chroma de verdade
  // (sem o ambiente do operador vazando atrás do lower-third).
  // Fase 13: na transmissão o modo manda — tela cheia/versículo/
  // espera mostram o tema mesmo com a saída chaveada, e tela preta
  // em tela cheia é preta de verdade.
  const config = state.outputs?.[role] ?? defaultOutputConfig(role);
  const streamScene =
    role === "stream"
      ? resolveStreamScene({
          mode: normalizeStreamProjection(state.stream).settings.mode,
          noticeStyle:
            normalizeStreamProjection(state.stream).settings.noticeStyle,
          emergency: state.emergency,
          displayMode: state.displayMode ?? "content",
          hasBible: Boolean(state.bible),
          outputBackground: config.background,
        })
      : null;
  const pageBackground = streamScene
    ? streamScene.pageBackground === "black"
      ? "#000000"
      : streamScene.pageBackground === "theme"
        ? null
        : (chromaColor(streamScene.pageBackground) ?? "transparent")
    : (chromaColor(config.background) ??
      (config.background === "transparent" ? "transparent" : null));
  useEffect(() => {
    if (pageBackground === null) return;
    const { documentElement, body } = document;
    const previous = {
      html: documentElement.style.background,
      body: body.style.background,
    };
    documentElement.style.background = pageBackground;
    body.style.background = pageBackground;
    body.classList.add("louvorpro-output-keyed");
    return () => {
      documentElement.style.background = previous.html;
      body.style.background = previous.body;
      body.classList.remove("louvorpro-output-keyed");
    };
  }, [pageBackground]);

  useEffect(() => {
    const applyState = (next: ProjectionState) => {
      if (shouldAcceptProjectionState(stateRef.current, next)) {
        stateRef.current = next;
        setState(next);
        publishProjectionAck(next, identity);
      }
    };

    // Estado salvo (se o operador já estava projetando) + pedido de
    // reconexão para receber o estado vivo mais recente.
    const saved = readProjectionState();
    if (saved) applyState(saved);

    const requestState = () => {
      const stored = readProjectionState();
      if (stored) applyState(stored);
      requestProjectionState(identity);
    };
    requestState();

    const unsubscribe = subscribeProjection((message) => {
      if (message.type === "state") {
        applyState(message.state);
      } else if (message.type === "pulse") {
        const current = stateRef.current;
        const calm =
          current.emergency ||
          current.animationsPaused ||
          current.frozen ||
          (current.displayMode !== undefined &&
            current.displayMode !== "content");
        // Fase 9: toda saída recebe o pulso; o Stage decide a
        // intensidade pelo papel (telão pleno, retorno discreto,
        // transmissão/celular desligados por padrão).
        if (!calm) {
          setPulse((prev) => ({
            strength: message.strength,
            seq: prev.seq + 1,
            tempo: message.tempo,
          }));
        }
      }
      // "request-state"/ack/heartbeat/bye são para o operador; aqui ignoramos.
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") requestState();
    };
    const heartbeat = window.setInterval(
      () => publishProjectionHeartbeat(stateRef.current, identity),
      2000,
    );
    publishProjectionHeartbeat(stateRef.current, identity);

    // Posição/tamanho lembrados: grava ao mover/redimensionar (checagem
    // leve) e ao sair — a próxima abertura volta para o mesmo lugar.
    let lastGeometry = "";
    const rememberGeometry = () => {
      const geometry = {
        x: window.screenX,
        y: window.screenY,
        width: window.outerWidth,
        height: window.outerHeight,
      };
      const signature = `${geometry.x},${geometry.y},${geometry.width},${geometry.height}`;
      if (signature === lastGeometry) return;
      lastGeometry = signature;
      saveOutputWindowGeometry(role, geometry);
    };
    const geometryTimer = window.setInterval(rememberGeometry, 1500);
    const onPageHide = () => {
      rememberGeometry();
      publishProjectionBye(identity);
    };

    window.addEventListener("focus", requestState);
    window.addEventListener("online", requestState);
    window.addEventListener("resize", rememberGeometry);
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(heartbeat);
      window.clearInterval(geometryTimer);
      unsubscribe();
      window.removeEventListener("focus", requestState);
      window.removeEventListener("online", requestState);
      window.removeEventListener("resize", rememberGeometry);
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [identity, role]);

  const toggleFullscreen = () => {
    if (role === "stream") return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void document.documentElement
        .requestFullscreen()
        .catch(() => undefined);
    }
  };

  return (
    <div
      className={`fixed inset-0 ${role === "stream" ? "" : "cursor-pointer"}`}
      onClick={toggleFullscreen}
      title={
        role === "stream"
          ? `${OUTPUT_LABELS[role]} — saída para captura da live`
          : `${OUTPUT_LABELS[role]} — clique para tela cheia`
      }
    >
      <Stage state={state} pulse={pulse} role={role} />
    </div>
  );
}

/** Rota de saída desconhecida: tela calma com identidade, sem erro técnico. */
export function UnknownOutput() {
  return (
    <main className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-noite text-texto">
      <LogoSymbol variant="mono-branca" className="h-24 w-24" />
      <p className="text-4xl font-black tracking-wide">
        Louvor<span className="text-dourado-luminoso">Pro</span>
      </p>
      <p className="max-w-md px-6 text-center text-texto-suave">
        Esta saída não existe. Abra as saídas pelo painel do operador:
        telão, retorno do palco, transmissão ou celular.
      </p>
    </main>
  );
}
