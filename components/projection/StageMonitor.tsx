"use client";

import { useEffect, useState } from "react";
import { tempoLabel } from "@/lib/beat-detector";
import {
  countdownRemainingSec,
  formatCountdown,
} from "@/lib/service-plan";
import { chordLineForDisplay } from "@/lib/chords";
import {
  chordLineForRole,
  formatElapsed,
  formatEstimate,
  isOvertime,
  itemElapsedMs,
  normalizeStageProjection,
  serviceElapsedMs,
  stageMessageForRole,
} from "@/lib/stage-monitor";
import type {
  OutputConfig,
  ProjectionState,
  TempoInfo,
} from "@/lib/types";

/**
 * Monitor de retorno do palco (Fase 11, decisão D20) — só a saída
 * palco renderiza isto.
 *
 * Pensado para a banda ler de longe, no escuro, sem distrair a
 * congregação: fundo escuro sem brilho excessivo, alto contraste,
 * fonte enorme que escala pela caixa da saída (cqw/cqh, respeitando
 * proporção/área segura/espelhamento da Fase 7, aplicados pelo Stage)
 * e nenhuma animação chamativa. A mensagem do operador é lida pela
 * porta única `stageMessageForRole` — telão/transmissão/celular nunca
 * a recebem. Relógio/cronômetro/contagem derivam de timestamp: a
 * janela pode abrir/recarregar no meio do culto e mostra o tempo
 * certo sem depender de mensagens a cada segundo.
 *
 * Emergência aqui não é erro técnico: é instrução calma para a banda.
 * Tela preta/logo/letras ocultas no telão NÃO apagam o retorno — a
 * banda continua vendo onde está, com um aviso discreto do estado do
 * telão.
 */

const DISPLAY_NOTES: Record<string, string> = {
  black: "Telão: tela preta",
  logo: "Telão: logo",
  hidden: "Telão: letras ocultas",
};

export function StageMonitor({
  state,
  config,
  tempo,
  showTempo = true,
  showBar = true,
}: {
  state: ProjectionState;
  config: OutputConfig;
  /** Tempo musical ao vivo (Fase 9), quando a fonte de áudio está ativa. */
  tempo?: TempoInfo;
  showTempo?: boolean;
  showBar?: boolean;
}) {
  const stage = normalizeStageProjection(state.stage);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const fontScale = config.fontScale;
  const message = stageMessageForRole(state, "stage", now);
  const timer = stage.timer;
  const serviceMs = timer ? serviceElapsedMs(timer, now) : 0;
  const itemMs = timer ? itemElapsedMs(timer, now) : 0;
  const serviceOver =
    stage.overtimeAlert && isOvertime(serviceMs, stage.estimatedTotalSec);
  const itemOver =
    stage.overtimeAlert && isOvertime(itemMs, stage.estimatedItemSec);
  const clock = new Date(now).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const countdownEndsAt =
    stage.countdownEndsAt ?? state.planItem?.countdownEndsAt;
  const countdownSec = countdownEndsAt
    ? countdownRemainingSec(countdownEndsAt, now)
    : null;

  // Conteúdo atual/próximo, qualquer que seja o tipo ao vivo.
  const biblePage = state.bible?.pages[state.bible.pageIndex] ?? [];
  const currentText = state.bible
    ? biblePage.map((verse) => verse.text).join(" ")
    : state.planItem?.kind === "countdown" && countdownSec !== null
      ? formatCountdown(countdownSec)
      : state.planItem?.kind === "clock"
        ? clock
        : state.planItem
          ? (state.planItem.body ?? state.planItem.title)
          : state.phrase;
  const nextText = state.bible
    ? (state.bible.nextText ?? "")
    : config.showNextPhrase
      ? state.nextPhrase
      : "";
  const currentRef = state.bible?.label ?? stage.bibleReference;
  const nextRef = state.bible?.nextLabel ?? stage.bibleNextReference;
  const title = state.songTitle || stage.currentItemTitle || "";
  const displayNote =
    state.displayMode && state.displayMode !== "content"
      ? DISPLAY_NOTES[state.displayMode]
      : null;

  const sectionLabel =
    stage.showSection && (state.section || stage.nextSection)
      ? `${state.section ?? "—"}${stage.nextSection ? ` → ${stage.nextSection}` : ""}`
      : null;
  const keyBpmLabel =
    stage.showKeyBpm && (stage.displayKey || stage.musicalKey || stage.bpm)
      ? [
          stage.displayKey || stage.musicalKey
            ? `Tom ${stage.displayKey ?? stage.musicalKey}`
            : null,
          stage.bpm ? `${stage.bpm} BPM` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  const chip = (text: string, tone: "amber" | "muted" | "alert" = "muted") => (
    <span
      key={text}
      className={`rounded-full border px-[1.2cqw] py-[0.6cqh] font-black tracking-[0.18em] uppercase ${
        tone === "amber"
          ? "border-amber-300/60 text-amber-200"
          : tone === "alert"
            ? "border-red-300/70 text-red-200"
            : "border-white/25 text-white/75"
      }`}
      style={{ fontSize: `calc(clamp(11px, 1.5cqw, 22px) * ${fontScale})` }}
    >
      {text}
    </span>
  );

  const messageBanner = message && (
    <div
      role="alert"
      aria-label={`Aviso do operador: ${message.text}`}
      className="w-full rounded-2xl bg-amber-300 px-[3cqw] py-[2cqh] text-center text-black shadow-[0_0_40px_rgba(252,211,77,0.35)]"
    >
      <p
        className="font-black tracking-[0.3em] uppercase opacity-70"
        style={{ fontSize: `calc(clamp(10px, 1.3cqw, 18px) * ${fontScale})` }}
      >
        Aviso do operador
      </p>
      <p
        className="leading-tight font-black uppercase [overflow-wrap:anywhere]"
        style={{
          fontSize: `min(calc(clamp(28px, 4.6cqw, 72px) * ${fontScale}), calc(${18 * fontScale}cqh))`,
        }}
      >
        {message.text}
      </p>
    </div>
  );

  const header = (
    <div className="flex w-full flex-wrap items-center justify-center gap-[1cqw]">
      {title && chip(title, "amber")}
      {sectionLabel && chip(sectionLabel)}
      {keyBpmLabel && chip(keyBpmLabel)}
      {tempoLabel(tempo, { showTempo, showBar }) &&
        chip(tempoLabel(tempo, { showTempo, showBar }) as string, "amber")}
      {currentRef && chip(currentRef)}
      {displayNote && chip(displayNote, "alert")}
      {state.frozen && chip("Congelado pelo operador", "alert")}
    </div>
  );

  // D37: cifra só aqui (retorno de palco), acima da frase, alinhada
  // à palavra. A porta chordLineForRole garante o isolamento.
  const chordLines = chordLineForRole(state, "stage");
  const chordBlock = chordLines?.current ? (
    <pre
      aria-label={`Cifra: ${chordLines.current}`}
      className="overflow-x-auto text-left font-mono leading-tight font-bold whitespace-pre text-amber-200"
      style={{
        fontSize: `calc(clamp(18px, 3cqw, 44px) * ${fontScale})`,
      }}
    >
      {(() => {
        const display = chordLineForDisplay(chordLines.current);
        return `${display.chords}\n${display.lyrics}`;
      })()}
    </pre>
  ) : null;

  const phraseBlock = (huge = false) => (
    <div className="flex flex-col items-center gap-[1cqh]">
      {chordBlock}
      <p
      data-stage-current-phrase=""
      className="leading-[1.14] font-black tracking-wide uppercase [overflow-wrap:anywhere]"
      style={{
        fontSize: huge
          ? `min(calc(clamp(40px, 7.2cqw, 120px) * ${fontScale}), calc(${30 * fontScale}cqh))`
          : `min(calc(clamp(32px, 5.8cqw, 96px) * ${fontScale}), calc(${24 * fontScale}cqh))`,
        textShadow: "0 4px 30px rgba(0,0,0,.8)",
      }}
    >
        {currentText || "Aguardando o operador…"}
      </p>
    </div>
  );

  const nextBlock = nextText ? (
    <div className="w-full rounded-2xl border-2 border-amber-300/50 bg-white/5 px-[3cqw] py-[2.2cqh]">
      <p
        className="font-black tracking-[0.34em] text-amber-200 uppercase"
        style={{ fontSize: `calc(clamp(11px, 1.4cqw, 20px) * ${fontScale})` }}
      >
        Próxima{nextRef ? ` · ${nextRef}` : ""}
        {stage.showSection && stage.nextSection
          ? ` · ${stage.nextSection}`
          : ""}
      </p>
      <p
        className="mt-[0.8cqh] leading-tight font-extrabold tracking-wide text-white/95 uppercase [overflow-wrap:anywhere]"
        style={{
          fontSize: `min(calc(clamp(24px, 4cqw, 64px) * ${fontScale}), calc(${18 * fontScale}cqh))`,
        }}
      >
        {nextText}
      </p>
    </div>
  ) : null;

  const timerLine = (label: string, ms: number, estimate?: number, over = false) => (
    <span
      className={over ? "font-black text-red-200" : "font-bold text-white/85"}
      style={{ fontSize: `calc(clamp(15px, 2.2cqw, 34px) * ${fontScale})` }}
    >
      {label} {formatElapsed(ms)}
      {estimate ? (
        <span className="text-white/70"> {formatEstimate(estimate)}</span>
      ) : null}
      {over ? <span className="ml-2 uppercase">· tempo estourado</span> : null}
    </span>
  );

  const footer = (
    <div className="flex w-full flex-wrap items-center justify-center gap-x-[3cqw] gap-y-[1cqh]">
      {stage.showNextItem && stage.nextItemTitle && (
        <span
          className="font-bold text-white/85"
          style={{
            fontSize: `calc(clamp(15px, 2.2cqw, 34px) * ${fontScale})`,
          }}
        >
          <span className="tracking-[0.24em] text-amber-200 uppercase">
            Depois:{" "}
          </span>
          {stage.nextItemTitle}
          {stage.nextItemKind ? (
            <span className="text-white/70"> · {stage.nextItemKind}</span>
          ) : null}
        </span>
      )}
      {stage.showTimer &&
        timer &&
        timer.status !== "idle" &&
        timerLine("Culto", serviceMs, stage.estimatedTotalSec, serviceOver)}
      {stage.showTimer &&
        timer &&
        timer.status !== "idle" &&
        timerLine("Item", itemMs, stage.estimatedItemSec, itemOver)}
      {timer?.status === "paused" && chip("Cronômetro pausado")}
    </div>
  );

  const clockBlock = (huge = false) => (
    <div className="text-center">
      <p
        className="leading-none font-black tabular-nums"
        style={{
          fontSize: huge
            ? `min(calc(clamp(72px, 16cqw, 260px) * ${fontScale}), calc(${44 * fontScale}cqh))`
            : `min(calc(clamp(44px, 8cqw, 130px) * ${fontScale}), calc(${26 * fontScale}cqh))`,
          textShadow: "0 4px 30px rgba(0,0,0,.8)",
        }}
        role="timer"
        aria-label={`Relógio: ${clock}`}
      >
        {clock}
      </p>
      {countdownSec !== null && state.planItem?.kind !== "countdown" && (
        <p
          className="mt-[1.5cqh] font-black text-amber-200 tabular-nums"
          style={{
            fontSize: `calc(clamp(24px, 4cqw, 64px) * ${fontScale})`,
          }}
          role="timer"
          aria-label={`Contagem regressiva: ${formatCountdown(countdownSec)}`}
        >
          {formatCountdown(countdownSec)}
        </p>
      )}
    </div>
  );

  const timerBlock = stage.showTimer && (
    <div className="flex flex-wrap items-center justify-center gap-x-[4cqw] gap-y-[1cqh]">
      {timerLine("Culto", serviceMs, stage.estimatedTotalSec, serviceOver)}
      {timerLine("Item", itemMs, stage.estimatedItemSec, itemOver)}
      {timer?.status === "paused" && chip("Pausado")}
      {(!timer || timer.status === "idle") && chip("Cronômetro parado")}
    </div>
  );

  const gridCell = (label: string, value: string, alert = false) => (
    <div className="rounded-2xl border border-white/15 bg-white/5 px-[2cqw] py-[1.8cqh]">
      <p
        className="font-black tracking-[0.3em] text-amber-200/90 uppercase"
        style={{ fontSize: `calc(clamp(10px, 1.2cqw, 17px) * ${fontScale})` }}
      >
        {label}
      </p>
      <p
        className={`mt-[0.6cqh] leading-tight font-extrabold [overflow-wrap:anywhere] ${
          alert ? "text-red-200" : "text-white"
        }`}
        style={{
          fontSize: `min(calc(clamp(18px, 2.8cqw, 44px) * ${fontScale}), calc(${13 * fontScale}cqh))`,
        }}
      >
        {value || "—"}
      </p>
    </div>
  );

  // Emergência: instrução calma, nunca erro técnico para a banda.
  if (state.emergency) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-[3cqh] bg-[#05070d] px-[5cqw] text-center text-white">
        {messageBanner}
        <p className="text-[10cqh] leading-none" aria-hidden>
          🙏
        </p>
        <p
          className="leading-tight font-black uppercase"
          style={{
            fontSize: `min(calc(clamp(30px, 5.4cqw, 88px) * ${fontScale}), calc(${22 * fontScale}cqh))`,
          }}
        >
          Respirem. Aguardem a orientação do operador.
        </p>
        {stage.showClock && clockBlock()}
        {footer}
      </div>
    );
  }

  return (
    <div
      className="flex h-full w-full flex-col items-center justify-between gap-[2.2cqh] bg-[#05070d] px-[4cqw] py-[3cqh] text-center text-white"
      data-stage-layout={stage.layout}
    >
      {messageBanner}
      {stage.layout === "letra" && (
        <>
          {header}
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-[3.5cqh]">
            {phraseBlock(true)}
            {nextBlock}
          </div>
          {footer}
        </>
      )}
      {stage.layout === "letra-relogio" && (
        <>
          {header}
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-[3cqh]">
            {phraseBlock()}
            {nextBlock}
          </div>
          <div className="flex w-full flex-wrap items-end justify-between gap-[2cqw]">
            {stage.showClock ? clockBlock() : <span />}
            <div className="flex flex-col items-end gap-[1cqh]">
              {timerBlock}
              {stage.showNextItem && stage.nextItemTitle && (
                <span
                  className="font-bold text-white/85"
                  style={{
                    fontSize: `calc(clamp(15px, 2.2cqw, 34px) * ${fontScale})`,
                  }}
                >
                  <span className="tracking-[0.24em] text-amber-200 uppercase">
                    Depois:{" "}
                  </span>
                  {stage.nextItemTitle}
                </span>
              )}
            </div>
          </div>
        </>
      )}
      {stage.layout === "relogio" && (
        <>
          {header}
          <div className="flex w-full flex-1 flex-col items-center justify-center gap-[3.5cqh]">
            {stage.showClock ? clockBlock(true) : timerBlock}
            {stage.showClock && timerBlock}
            {countdownSec !== null && (
              <p
                className="font-black text-amber-200 tabular-nums"
                style={{
                  fontSize: `min(calc(clamp(40px, 8cqw, 130px) * ${fontScale}), calc(${26 * fontScale}cqh))`,
                }}
                role="timer"
                aria-label={`Contagem regressiva: ${formatCountdown(countdownSec)}`}
              >
                {formatCountdown(countdownSec)}
              </p>
            )}
          </div>
          {footer}
        </>
      )}
      {stage.layout === "grade" && (
        <>
          {header}
          <div className="grid w-full flex-1 grid-cols-2 content-center gap-[1.6cqw] text-left lg:grid-cols-3">
            <div className="col-span-2 lg:col-span-3">
              {gridCell(
                state.bible
                  ? `Atual · ${currentRef ?? "Bíblia"}`
                  : "Frase atual",
                currentText,
              )}
            </div>
            <div className="col-span-2 lg:col-span-3">
              {gridCell(
                `Próxima${nextRef ? ` · ${nextRef}` : ""}`,
                nextText,
              )}
            </div>
            {gridCell("Seção", sectionLabel ?? "")}
            {gridCell("Tom / BPM", keyBpmLabel ?? "")}
            {gridCell("Relógio", stage.showClock ? clock : "")}
            {gridCell(
              "Cronômetro do culto",
              stage.showTimer
                ? `${formatElapsed(serviceMs)}${stage.estimatedTotalSec ? ` ${formatEstimate(stage.estimatedTotalSec)}` : ""}`
                : "",
              serviceOver,
            )}
            {gridCell(
              "Cronômetro do item",
              stage.showTimer
                ? `${formatElapsed(itemMs)}${stage.estimatedItemSec ? ` ${formatEstimate(stage.estimatedItemSec)}` : ""}`
                : "",
              itemOver,
            )}
            {gridCell(
              "Próximo item",
              stage.showNextItem
                ? `${stage.nextItemTitle ?? ""}${stage.nextItemKind ? ` · ${stage.nextItemKind}` : ""}`
                : "",
            )}
            {gridCell(
              "Referência bíblica",
              [currentRef, nextRef ? `→ ${nextRef}` : null]
                .filter(Boolean)
                .join(" "),
            )}
            {countdownSec !== null &&
              gridCell("Contagem regressiva", formatCountdown(countdownSec))}
          </div>
          {footer}
        </>
      )}
    </div>
  );
}
