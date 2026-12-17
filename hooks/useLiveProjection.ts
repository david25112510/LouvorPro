"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyLiveCommand,
  DEFAULT_LIVE_COMMANDS,
  hasPendingPreview,
  historyEntryForState,
  pushHistory,
  resolveLiveState,
  type LiveCommand,
  type LiveCommands,
  type LiveHistoryEntry,
} from "@/lib/operator";
import type { StageImmediate } from "@/lib/stage-monitor";
import type { StreamImmediate } from "@/lib/stream";
import type {
  FollowProjection,
  OperatorMode,
  OutputSettings,
  PerformanceTier,
  ProjectionAudio,
  ProjectionState,
  RemoteProjection,
} from "@/lib/types";

/**
 * Prévia × ao vivo (Fase 4): mantém o snapshot que o telão mostra,
 * separado da seleção do operador, e resolve cada mudança pela lógica
 * pura de lib/operator.ts.
 *
 * - Modo direto: a prévia vira ao vivo na hora.
 * - Modo prévia: só no `sendLive` explícito; comandos imediatos
 *   (emergência/preta/logo/ocultar/congelar/pausar) valem sempre.
 * - Congelado bloqueia conteúdo até descongelar.
 * - Na primeira abertura o ao vivo nasce igual à prévia (o telão abre
 *   no conteúdo atual, como sempre foi), mesmo no modo prévia salvo.
 *
 * Também registra o histórico do que foi exibido nesta sessão.
 */
export function useLiveProjection(input: {
  preview: ProjectionState;
  mode: OperatorMode;
  churchLogo: string | null;
  /** Configuração das saídas (Fase 7): vale na hora, não é conteúdo. */
  outputs: OutputSettings;
  /** Reação ao áudio (Fase 9): vale na hora, não é conteúdo. */
  audio: ProjectionAudio;
  /**
   * Retorno do palco (Fase 11): layout/mensagem/cronômetro valem na
   * hora, não são conteúdo do telão.
   */
  stage: StageImmediate;
  /**
   * Controle remoto (Fase 12): resumo de dispositivos/último comando
   * vale na hora, não é conteúdo do telão.
   */
  remote?: RemoteProjection;
  /**
   * Transmissão (Fase 13): modo/configuração e contagem da live
   * valem na hora, não são conteúdo do telão.
   */
  stream?: StreamImmediate;
  /** Desempenho (Fase 18): nível deste computador, vale na hora. */
  performance?: PerformanceTier;
  /** Letra no celular (D31): QR entre músicas, vale na hora. */
  followAlong?: FollowProjection;
}) {
  const {
    preview,
    mode,
    churchLogo,
    outputs,
    audio,
    stage,
    remote,
    stream,
    performance,
    followAlong,
  } = input;
  const [commands, setCommands] =
    useState<LiveCommands>(DEFAULT_LIVE_COMMANDS);
  const [liveState, setLiveState] = useState<ProjectionState | null>(null);
  const [history, setHistory] = useState<LiveHistoryEntry[]>([]);

  // Resolução durante a renderização (padrão do React para estado
  // derivado): quando prévia/comandos/modo/logo mudam, o snapshot ao
  // vivo é recalculado antes de pintar — sem efeito nem piscada.
  const [lastResolution, setLastResolution] = useState<{
    preview: ProjectionState;
    commands: LiveCommands;
    mode: OperatorMode;
    logo: string | null;
    outputs: OutputSettings;
    audio: ProjectionAudio;
    stage: StageImmediate;
    remote?: RemoteProjection;
    stream?: StreamImmediate;
    performance?: PerformanceTier;
    followAlong?: FollowProjection;
  } | null>(null);
  if (
    lastResolution === null ||
    lastResolution.preview !== preview ||
    lastResolution.commands !== commands ||
    lastResolution.mode !== mode ||
    lastResolution.logo !== churchLogo ||
    lastResolution.outputs !== outputs ||
    lastResolution.audio !== audio ||
    lastResolution.stage !== stage ||
    lastResolution.remote !== remote ||
    lastResolution.stream !== stream ||
    lastResolution.performance !== performance ||
    lastResolution.followAlong !== followAlong
  ) {
    const first = lastResolution === null;
    setLastResolution({
      preview,
      commands,
      mode,
      logo: churchLogo,
      outputs,
      audio,
      stage,
      remote,
      stream,
      performance,
      followAlong,
    });
    setLiveState((previous) =>
      resolveLiveState({
        preview,
        live: previous ?? preview,
        mode: first ? "direct" : mode,
        commands,
        churchLogoDataUrl: churchLogo ?? undefined,
        outputs,
        audio,
        stage,
        remote,
        stream,
        performance,
        followAlong,
      }),
    );
  }
  const live = liveState ?? preview;
  const pendingPreview =
    mode === "preview" && hasPendingPreview(preview, live);
  const suppressPulse =
    commands.emergency ||
    commands.displayMode !== "content" ||
    commands.frozen ||
    commands.animationsPaused;

  // Histórico do que foi exibido: registra quando o conteúdo/comando ao
  // vivo muda de verdade (congelar/pausar não viram item novo).
  const historySignatureRef = useRef("");
  useEffect(() => {
    const entry = historyEntryForState(live, Date.now());
    if (!entry) return;
    const signature = `${entry.kind}|${entry.label}|${entry.detail ?? ""}`;
    if (signature === historySignatureRef.current) return;
    historySignatureRef.current = signature;
    setHistory((current) => pushHistory(current, entry));
  }, [live]);

  const runCommand = useCallback((command: LiveCommand) => {
    setCommands((current) => applyLiveCommand(current, command));
  }, []);

  /** Navegar no direto mostra o conteúdo (limpa emergência/preta/logo…). */
  const clearLiveCommandsIfDirect = useCallback(() => {
    if (mode === "direct" && !commands.frozen) {
      setCommands((current) => applyLiveCommand(current, "showContent"));
    }
  }, [commands.frozen, mode]);

  /** Enviar ao vivo (modo prévia): a prévia vira o telão. */
  const sendLive = useCallback(() => {
    if (commands.frozen) return;
    const nextCommands = applyLiveCommand(commands, "showContent");
    setCommands(nextCommands);
    setLiveState((previous) =>
      resolveLiveState({
        preview,
        live: previous ?? preview,
        mode: "preview",
        commands: nextCommands,
        sendNow: true,
        churchLogoDataUrl: churchLogo ?? undefined,
        outputs,
        audio,
        stage,
        remote,
        stream,
        performance,
        followAlong,
      }),
    );
  }, [
    audio,
    churchLogo,
    commands,
    followAlong,
    outputs,
    performance,
    preview,
    remote,
    stage,
    stream,
  ]);

  /** Backup importado: comandos zerados e ao vivo renasce da prévia. */
  const resetLive = useCallback(() => {
    setCommands(DEFAULT_LIVE_COMMANDS);
    setLiveState(null);
  }, []);

  const clearHistory = useCallback(() => setHistory([]), []);

  return {
    live,
    commands,
    pendingPreview,
    suppressPulse,
    history,
    runCommand,
    clearLiveCommandsIfDirect,
    sendLive,
    resetLive,
    clearHistory,
  };
}
