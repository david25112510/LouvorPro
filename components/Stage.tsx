"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { LogoSymbol } from "@/components/brand/Logo";
import { QrCode } from "@/components/follow/QrCode";
import { shouldShowQrOnScreen } from "@/lib/follow-along";
import { StageMonitor } from "@/components/projection/StageMonitor";
import { StreamStage } from "@/components/projection/StreamStage";
import {
  normalizeProjectionAudio,
  resolveReaction,
} from "@/lib/beat-detector";
import { bibleFontScale } from "@/lib/bible";
import { normalizeTransition } from "@/lib/operator";
import {
  aspectRatio,
  chromaColor,
  defaultOutputConfig,
  isKeyedBackground,
  normalizeOutputConfig,
  PHRASE_FONT_TIERS,
  PHRASE_MAX_HEIGHT_FRACTION,
} from "@/lib/outputs";
import { clampRevealed, phraseSizeTier } from "@/lib/phraseKey";
import {
  particleBudget,
  performanceProfile,
} from "@/lib/performance";
import {
  backgroundCss,
  builtinThemeAt,
  effectiveThemeAlign,
  effectiveThemeVerticalAlign,
  hexToRgb,
  normalizeResolvedTheme,
  rgbaString,
  themeFontStack,
} from "@/lib/theme-studio";
import {
  countdownRemainingSec,
  formatCountdown,
  isLoadableMediaRef,
} from "@/lib/service-plan";
import { isLocalMediaRef } from "@/lib/media-library";
import { PlanMediaLayer } from "@/components/projection/PlanMediaLayer";
import type {
  OutputConfig,
  OutputRole,
  PlanProjection,
  ProjectionState,
  ResolvedTheme,
  TempoInfo,
} from "@/lib/types";

interface StageProps {
  state: ProjectionState;
  /** Força do último pulso (0–1); muda a cada batida detectada. */
  pulse: { strength: number; seq: number; tempo?: TempoInfo };
  /** Prévia menor na tela do operador (fonte e efeitos reduzidos). */
  compact?: boolean;
  /**
   * Papel da saída (Fase 7): telão (padrão, visual aprovado), retorno
   * do palco, transmissão ou celular — mesmo estado, apresentação
   * adequada ao papel.
   */
  role?: OutputRole;
  /** Configuração da saída; ausente = a do estado (ou padrão do papel). */
  output?: OutputConfig;
}

/**
 * A tela que a igreja vê — redesign aprovado pelo David em 12/12/2026:
 * fundo do tema com profundidade (névoa luminosa, feixes de luz, halo,
 * partículas subindo, brilho no chão, grão e vinheta), letra Archivo
 * animada palavra por palavra com a atual em dourado luminoso e o fundo
 * pulsando musicalmente na batida.
 *
 * Fase 9: reação ao áudio por modo (luz, halo, partículas, feixes,
 * brilho da palavra) = tema × operador × saída, resolvida em
 * lib/beat-detector.ts; plena só no telão, retorno discreto com
 * BPM/compasso opcionais, transmissão/celular desligados por padrão.
 * Emergência/pausa/congelar/prefers-reduced-motion calam tudo.
 *
 * Fase 13: a saída transmissão é a live profissional
 * (components/projection/StreamStage) — modos próprios, lower-third
 * configurável e isolamento total (mensagem do palco nunca entra).
 *
 * Fase 11: a saída palco é o monitor de retorno profissional
 * (components/projection/StageMonitor) — alto contraste, layouts,
 * mensagens exclusivas e cronômetro; o tema do telão não entra nela.
 *
 * Fase 8: renderiza o tema resolvido do estado (v5) — cores, efeitos,
 * fonte, fundo gradiente/cor/imagem/vídeo, pulso e transição do tema.
 * Estado antigo sem tema resolvido cai no embutido do themeIndex, com
 * o visual aprovado intacto. Transmissão chaveada (transparente/
 * chroma) mantém texto branco e dispensa fundo/efeitos, como na Fase 7.
 */
export function Stage(props: StageProps) {
  // Fase 13: transmissão tem apresentação própria e leve (sem pulso/
  // partículas), em componente separado — sem hooks condicionais.
  if (props.role === "stream") {
    return (
      <StreamStage
        state={props.state}
        output={props.output}
        compact={props.compact}
      />
    );
  }
  return <MainStage {...props} />;
}

function MainStage({
  state,
  pulse,
  compact = false,
  role = "main",
  output,
}: StageProps) {
  // Fase 8: tema resolvido saneado; estado antigo usa o embutido.
  const theme = useMemo(
    () =>
      normalizeResolvedTheme(state.theme, { allowMediaDataUrl: true }) ??
      builtinThemeAt(state.themeIndex),
    [state.theme, state.themeIndex],
  );
  // Fase 7: configuração desta saída (proporção, área segura, escala,
  // alinhamento, espelho, próxima frase, fundo). Saneada sempre.
  const config = normalizeOutputConfig(
    role,
    output ?? state.outputs?.[role] ?? defaultOutputConfig(role),
  );
  const keyed = isKeyedBackground(config.background);
  // Fase 9: reação final desta saída (tema × operador × saída).
  const projectionAudio = normalizeProjectionAudio(state.audio);
  const reaction = resolveReaction({
    themeReaction: theme.reaction,
    audio: projectionAudio,
    role,
    pulseIntensity: theme.pulseIntensity,
  });
  const reactionRef = useRef(reaction);
  const profileRef = useRef(performanceProfile(state.performance));
  useEffect(() => {
    profileRef.current = performanceProfile(state.performance);
  }, [state.performance]);
  useEffect(() => {
    reactionRef.current = reaction;
  }, [reaction]);
  const chroma = chromaColor(config.background);
  const ratio = aspectRatio(config);
  const isMain = role === "main";
  // Fase 4: comandos de exibição. Emergência manda em tudo; depois
  // preta/logo/ocultar; pausar congela animações sem calar o conteúdo.
  const displayMode = state.displayMode ?? "content";
  const paused = state.animationsPaused === true;
  const frozen = state.frozen === true;
  const calm =
    state.emergency || displayMode === "hidden" || displayMode === "logo";
  const transition = normalizeTransition(state.transition);
  const rootRef = useRef<HTMLDivElement>(null);
  const bgRef = useRef<HTMLDivElement>(null);
  const pulseValue = useRef(0);
  const emergencyRef = useRef(state.emergency);
  // Pulso/animação palavra por palavra são do telão; palco, transmissão
  // e celular mostram a frase inteira e o fundo parado (leitura e
  // desempenho). prefers-reduced-motion também acalma tudo.
  const [reducedMotion, setReducedMotion] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  // Fase 18: perfil de desempenho deste computador (estado v11).
  // A prévia compacta do operador nunca passa de equilibrado: são
  // duas instâncias do telão na mesma tela (prévia + ao vivo) e o
  // computador fraco agradece; o telão de verdade usa o nível cheio.
  const profile = performanceProfile(
    compact && state.performance === "completo"
      ? "equilibrado"
      : state.performance,
  );
  // Aba oculta não gasta GPU: animações CSS pausam (classe no CSS),
  // vídeo pausa e o decaimento do pulso nem agenda frame.
  const [pageHidden, setPageHidden] = useState(false);
  useEffect(() => {
    const update = () => setPageHidden(document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  const animateWords =
    isMain && !reducedMotion && theme.wordAnimation !== "nenhuma";
  // Fase 8: fundo de mídia (imagem/vídeo local ou URL). Se não
  // carregar, cai para o gradiente/cor de reserva sem quebrar o culto;
  // vídeo é mudo, em loop, e pausa em emergência/pausa/congelar e com
  // prefers-reduced-motion.
  const [failedMediaSrc, setFailedMediaSrc] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaKind =
    theme.background.kind === "image" || theme.background.kind === "video"
      ? theme.background.kind
      : null;
  const mediaSrc = mediaKind
    ? (theme.background.mediaDataUrl ?? theme.background.mediaRef ?? null)
    : null;
  const showMedia = Boolean(mediaSrc) && failedMediaSrc !== mediaSrc;
  // D33 (+ movimento): item de imagem/vídeo do plano em tela cheia —
  // arquivo da biblioteca local resolvido neste computador
  // (mediaDataUrl) ou URL http(s) como antes. Imagem fixa fica até
  // avançar; mídia em movimento roda em loop sozinha (muda por
  // padrão). Congelar (F) trava a troca como sempre e pausa a mídia
  // no quadro/poster; Pausar (A)/reduced-motion/leve mostram o
  // quadro parado (PlanMediaLayer). Emergência/preta/logo mandam
  // por cima. Falha de carga cai para o estado digno do PlanStage.
  const [failedPlanMediaSrc, setFailedPlanMediaSrc] = useState<string | null>(
    null,
  );
  const planMedia =
    displayMode === "content" &&
    !state.emergency &&
    (state.planItem?.kind === "image" || state.planItem?.kind === "video")
      ? state.planItem
      : null;
  const planMediaSrc = planMedia
    ? (planMedia.mediaDataUrl ??
      (isLoadableMediaRef(planMedia.mediaRef) ? planMedia.mediaRef : null))
    : null;
  const showPlanMedia = Boolean(
    planMedia && planMediaSrc && failedPlanMediaSrc !== planMediaSrc,
  );
  const videoShouldPlay =
    showMedia &&
    mediaKind === "video" &&
    !calm &&
    !paused &&
    !frozen &&
    !reducedMotion &&
    !pageHidden &&
    profile.backgroundVideo &&
    displayMode === "content";
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (videoShouldPlay) {
      void video.play().catch(() => undefined);
    } else {
      video.pause();
    }
  }, [videoShouldPlay, mediaSrc]);
  const reactionOff =
    reaction.light === 0 &&
    reaction.halo === 0 &&
    reaction.particles === 0 &&
    reaction.beams === 0 &&
    reaction.wordGlow === 0;
  const calmRef = useRef(calm || paused || frozen || reactionOff || reducedMotion);
  useEffect(() => {
    emergencyRef.current = state.emergency;
    calmRef.current = calm || paused || frozen || reactionOff || reducedMotion;
    // Emergência/comando calmo/pausado/congelado: zera o pulso na hora.
    if (calmRef.current) pulseValue.current = 0;
  }, [state.emergency, calm, paused, frozen, reactionOff, reducedMotion]);

  const pulseKickRef = useRef<(() => void) | null>(null);
  // Ataque instantâneo: o pulso novo assume na hora (nunca em emergência)
  // e religa o decaimento se ele estava parado.
  useEffect(() => {
    if (calmRef.current) {
      pulseValue.current = 0;
      return;
    }
    // A intensidade do tema já entra na reação resolvida por modo.
    pulseValue.current = Math.min(
      1.5,
      Math.max(pulseValue.current, pulse.strength),
    );
    pulseKickRef.current?.();
  }, [pulse]);

  // Decaimento suave direto no DOM (variável --pulse + escala/brilho do
  // fundo), sem re-renderizar a cada frame. Fase 7 (desempenho): o
  // requestAnimationFrame só roda enquanto há pulso para decair — sem
  // batida, calmo, pausado ou fora do telão, nenhum frame é gasto; a
  // limpeza cancela o frame pendente ao trocar de saída/desmontar.
  useEffect(() => {
    let frame = 0;
    let stopped = false;
    const applyPulse = (value: number) => {
      const modes = reactionRef.current;
      if (rootRef.current) {
        const style = rootRef.current.style;
        style.setProperty("--pulse", value.toFixed(3));
        style.setProperty("--pulse-light", (value * modes.light).toFixed(3));
        style.setProperty("--pulse-halo", (value * modes.halo).toFixed(3));
        style.setProperty("--pulse-beams", (value * modes.beams).toFixed(3));
        style.setProperty("--pulse-word", (value * modes.wordGlow).toFixed(3));
      }
      if (bgRef.current) {
        const light = value * modes.light;
        bgRef.current.style.transform = `scale(${1 + light * 0.045})`;
        // Fase 18: filter no fundo inteiro repinta a tela a cada
        // frame — equilibrado/leve ficam só com transform (GPU) e a
        // luz da névoa/halo continua reagindo pelas variáveis.
        if (profileRef.current.reactiveFilter || emergencyRef.current) {
          bgRef.current.style.filter = emergencyRef.current
            ? "brightness(.45) saturate(.6)"
            : `brightness(${1 + light * 0.5}) saturate(${1 + light * 0.4})`;
        } else if (bgRef.current.style.filter) {
          bgRef.current.style.filter = "";
        }
      }
    };
    const animate = () => {
      frame = 0;
      if (stopped) return;
      if (calmRef.current || document.hidden) pulseValue.current = 0;
      pulseValue.current *= 0.9;
      const value = calmRef.current ? 0 : pulseValue.current;
      applyPulse(value);
      if (value > 0.002) {
        frame = window.requestAnimationFrame(animate);
      } else {
        pulseValue.current = 0;
        applyPulse(0);
      }
    };
    const kick = () => {
      if (!frame && !stopped && pulseValue.current > 0.002) {
        frame = window.requestAnimationFrame(animate);
      }
    };
    pulseKickRef.current = kick;
    kick();
    return () => {
      stopped = true;
      pulseKickRef.current = null;
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const words = state.emergency ? [] : state.phrase.split(/\s+/).filter(Boolean);
  // A primeira palavra já nasce acesa; o intervalo revela as seguintes.
  // Ao trocar de frase (phraseKey muda), a contagem recomeça sozinha.
  const [anim, setAnim] = useState({
    key: state.phraseKey,
    revealed: 1,
    done: false,
  });
  const revealed =
    paused || !animateWords
      ? words.length
      : clampRevealed(
          anim.key === state.phraseKey ? anim.revealed : 1,
          words.length,
        );
  const animDone =
    paused || !animateWords || (anim.key === state.phraseKey && anim.done);

  useEffect(() => {
    // Congelado para a animação onde está; pausado mostra a frase inteira.
    if (paused || frozen || !animateWords || words.length <= 1) return;
    let index = 1;
    const timer = window.setInterval(() => {
      index += 1;
      setAnim({
        key: state.phraseKey,
        revealed: clampRevealed(index, words.length),
        done: index > words.length,
      });
      if (index > words.length) window.clearInterval(timer);
    }, Math.max(60, state.wordMs));
    return () => window.clearInterval(timer);
    // Reinicia a animação a cada frase nova.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phraseKey, state.wordMs, state.emergency, paused, frozen, animateWords]);

  // Frase longa reduz a fonte para não estourar o telão; frase normal
  // mantém exatamente o tamanho aprovado. Fase 7: o tamanho é calculado
  // sobre a CAIXA da saída (cqw/cqh do container), vezes a escala de
  // fonte configurada, com teto pela altura — a mesma conta pura de
  // phraseFontSizePx (lib/outputs.ts). A classe com vw fica como
  // reserva para navegador sem unidades de container.
  const tier = phraseSizeTier(state.phrase);
  const tierSize = PHRASE_FONT_TIERS[tier];
  const phraseClass = compact
    ? [
        "leading-tight font-extrabold tracking-wide uppercase",
        "leading-tight font-extrabold tracking-wide uppercase",
        "leading-snug font-extrabold tracking-wide uppercase",
        "leading-snug font-extrabold tracking-wide uppercase",
        "leading-snug font-extrabold tracking-wide uppercase",
      ][tier]
    : [
        "text-[clamp(36px,6.4vw,88px)] leading-[1.16] font-black tracking-wide uppercase",
        "text-[clamp(32px,5.4vw,72px)] leading-[1.16] font-black tracking-wide uppercase",
        "text-[clamp(28px,4.6vw,60px)] leading-[1.18] font-black tracking-wide uppercase",
        "text-[clamp(24px,3.8vw,48px)] leading-[1.2] font-black tracking-wide uppercase",
        "text-[clamp(20px,3.2vw,40px)] leading-[1.22] font-black tracking-wide uppercase",
      ][tier];
  // Fase 8: escala do tema multiplica a da saída (1 = aprovado).
  const phraseFontSize = compact
    ? `${[1.5, 1.25, 1.125, 1, 0.875][tier] * config.fontScale * theme.fontScale}rem`
    : `min(calc(clamp(${tierSize.min}px, ${tierSize.widthPercent}cqw, ${tierSize.max}px) * ${config.fontScale * theme.fontScale}), calc(${PHRASE_MAX_HEIGHT_FRACTION * 100 * config.fontScale * theme.fontScale}cqh))`;

  // Fundo fora da caixa (letterbox): preto no tema, transparente ou
  // chroma na transmissão — a barra nunca vaza cor errada para a live.
  const outerBackground = chroma ?? (keyed ? "transparent" : "#000000");

  // Fase 11: retorno do palco tem apresentação própria (monitor da
  // banda) dentro da mesma caixa da saída — proporção, área segura e
  // espelhamento da Fase 7 valem; tela preta/logo/ocultar do telão não
  // apagam o retorno, e a mensagem do operador só existe aqui.
  if (role === "stage") {
    const stageBoxStyle: React.CSSProperties = {
      width: ratio ? `min(100%, ${(ratio * 100).toFixed(4)}cqh)` : "100%",
      height: ratio ? `min(100%, ${(100 / ratio).toFixed(4)}cqw)` : "100%",
      transform: `translate(-50%, -50%)${config.mirror ? " scaleX(-1)" : ""}`,
      containerType: "size",
      background: "#05070d",
    };
    return (
      <div
        ref={rootRef}
        className="stage-font relative h-full w-full overflow-hidden bg-black text-white"
        style={{ containerType: "size" }}
        data-output-role={role}
      >
        <div
          className="absolute top-1/2 left-1/2 overflow-hidden"
          style={stageBoxStyle}
        >
          <div
            className="absolute"
            style={{
              top: `${config.safeMarginYPercent}%`,
              bottom: `${config.safeMarginYPercent}%`,
              left: `${config.safeMarginXPercent}%`,
              right: `${config.safeMarginXPercent}%`,
            }}
          >
            <StageMonitor
              state={state}
              config={config}
              tempo={pulse.tempo}
              showTempo={projectionAudio.showStageTempo}
              showBar={projectionAudio.showStageBar}
            />
          </div>
        </div>
      </div>
    );
  }

  // Tela preta é preta de verdade: sem fundo, sem letra, sem pulso.
  // (Na transmissão, blackout chaveado é "nada" — StreamStage.)
  // Emergência manda por cima.
  if (displayMode === "black" && !state.emergency) {
    return (
      <div
        className="stage-font relative h-full w-full overflow-hidden text-white"
        style={{ background: outerBackground }}
        role="img"
        aria-label="Tela preta"
      />
    );
  }
  // Emergência nas saídas do telão/celular é a tela calma com 🙏,
  // como sempre; na transmissão ela limpa a live (StreamStage).
  const effectiveTransition =
    paused || reducedMotion || transition.type === "none"
      ? "none"
      : transition.type;
  const transitionClass =
    effectiveTransition === "none"
      ? ""
      : `stage-transition-${effectiveTransition}`;
  const transitionStyle =
    effectiveTransition === "none"
      ? undefined
      : { animationDuration: `${transition.durationMs}ms` };

  // Caixa da saída: proporção alvo centrada sem corte (letterbox),
  // espelho opcional e container para a fonte escalar pela caixa.
  const boxStyle: React.CSSProperties = {
    width: ratio ? `min(100%, ${(ratio * 100).toFixed(4)}cqh)` : "100%",
    height: ratio ? `min(100%, ${(100 / ratio).toFixed(4)}cqw)` : "100%",
    transform: `translate(-50%, -50%)${config.mirror ? " scaleX(-1)" : ""}`,
    containerType: "size",
    background: outerBackground,
  };
  // Fase 8: tema define alinhamento/posição; saída ajustada pelo
  // operador (fora do padrão do papel) manda naquela tela.
  const effectiveAlign = effectiveThemeAlign(theme, config, role);
  const effectiveVertical = effectiveThemeVerticalAlign(theme, config, role);
  const alignItems =
    effectiveAlign === "left"
      ? "flex-start"
      : effectiveAlign === "right"
        ? "flex-end"
        : "center";
  const justifyContent =
    effectiveVertical === "top"
      ? "flex-start"
      : effectiveVertical === "bottom"
        ? "flex-end"
        : "center";
  // Decoração plena só no telão (o retorno do palco é o StageMonitor,
  // sem decoração; transmissão/celular idem, por legibilidade).
  const showDecor = !keyed && isMain && profile.decor;
  // Base da decoração fora do telão acompanha o fator da saída.
  const decorFactor = isMain ? 1 : projectionAudio.outputIntensity[role];
  const showThemeBackground = !keyed;

  return (
    <div
      ref={rootRef}
      className={`stage-font relative h-full w-full overflow-hidden text-white ${
        calm ? "stage-emergency" : ""
      } ${paused || frozen ? "stage-paused" : ""} ${pageHidden ? "stage-hidden" : ""}`}
      style={{
        background: outerBackground,
        containerType: "size",
        fontFamily: themeFontStack(theme.fontFamily),
        color: keyed ? "#ffffff" : theme.textColor,
      }}
      data-output-role={role}
      data-theme-id={theme.id}
      data-performance={profile.tier}
    >
      <div
        className="absolute top-1/2 left-1/2 overflow-hidden"
        style={boxStyle}
      >
        {showThemeBackground && (
          <div
            ref={bgRef}
            className="absolute -inset-[10%] will-change-transform"
            style={{
              filter: calm ? "brightness(.45) saturate(.6)" : undefined,
            }}
          >
            {/* Fundo do tema: gradiente/cor de reserva sempre atrás —
                se a mídia não carregar, o telão nunca fica vazio. */}
            <div
              className="absolute inset-0"
              style={{ background: backgroundCss(theme) }}
            />
            {showMedia && mediaKind === "image" && mediaSrc && (
              // eslint-disable-next-line @next/next/no-img-element -- mídia local/URL do tema, sem otimização do Next
              <img
                decoding="async"
                src={mediaSrc}
                alt=""
                aria-hidden
                onError={() => setFailedMediaSrc(mediaSrc)}
                className="absolute inset-0 h-full w-full"
                style={{ objectFit: theme.background.fit }}
              />
            )}
            {showMedia && mediaKind === "video" && mediaSrc && (
              <video
                key={mediaSrc}
                ref={videoRef}
                src={mediaSrc}
                autoPlay
                muted
                loop
                playsInline
                preload="auto"
                aria-hidden
                onError={() => setFailedMediaSrc(mediaSrc)}
                className="absolute inset-0 h-full w-full"
                style={{ objectFit: theme.background.fit }}
              />
            )}
          </div>
        )}
        {/* Escurecimento manual do fundo para legibilidade (Fase 8) */}
        {showThemeBackground && theme.background.overlay > 0 && (
          <div
            className="pointer-events-none absolute inset-0 bg-black"
            style={{ opacity: theme.background.overlay }}
          />
        )}
        {showDecor && (
          <>
            {/* Névoa luminosa derivando (duas camadas) */}
            {theme.mistIntensity > 0 && (
              <>
                <div
                  className="stage-mist stage-mist-a"
                  style={{
                    background: `radial-gradient(ellipse at 30% 35%, ${rgbaString(theme.mistColor, 0.2)} 0%, transparent 55%), radial-gradient(ellipse at 75% 65%, ${rgbaString(theme.mistColor, 0.2)} 0%, transparent 50%)`,
                    filter: profile.mistBlurPx > 0 ? `blur(${profile.mistBlurPx}px)` : undefined,
                    opacity: `calc(${theme.mistIntensity * decorFactor} * (0.75 + var(--pulse-light, 0) * 0.45))`,
                  }}
                />
                <div
                  className="stage-mist stage-mist-b"
                  style={{
                    background: `radial-gradient(ellipse at 65% 25%, ${rgbaString(theme.mistColor, 0.2)} 0%, transparent 52%), radial-gradient(ellipse at 20% 80%, ${rgbaString(theme.mistColor, 0.2)} 0%, transparent 48%)`,
                    filter: profile.mistBlurPx > 0 ? `blur(${Math.round(profile.mistBlurPx * 1.47)}px)` : undefined,
                    opacity: `calc(${theme.mistIntensity * decorFactor} * (0.75 + var(--pulse-light, 0) * 0.45))`,
                  }}
                />
              </>
            )}
            {/* Feixes de luz balançando do topo */}
            {theme.beamIntensity > 0 &&
              [1, 2, 3].map((beam) => (
                <div
                  key={beam}
                  className={`stage-beam stage-beam-${beam}`}
                  style={{
                    background: `linear-gradient(to bottom, ${rgbaString(theme.beamColor, 0.16)}, transparent 78%)`,
                    filter: profile.beamBlurPx > 0 ? `blur(${profile.beamBlurPx}px)` : undefined,
                    opacity: `calc(${theme.beamIntensity * decorFactor} * (0.55 + var(--pulse-beams, 0) * 0.7))`,
                  }}
                />
              ))}
            {/* Anéis de halo atrás da letra */}
            {theme.haloIntensity > 0 && (
              <>
                <div
                  className="stage-halo"
                  style={{
                    width: "72cqmin",
                    height: "72cqmin",
                    border: `1px solid ${rgbaString(theme.haloColor, 0.35)}`,
                    boxShadow: profile.haloGlow ? `0 0 90px ${rgbaString(theme.haloColor, 0.35)} inset, 0 0 70px ${rgbaString(theme.haloColor, 0.35)}` : undefined,
                    opacity: `calc(${theme.haloIntensity * decorFactor} * (0.5 + var(--pulse-halo, 0) * 0.6))`,
                  }}
                />
                <div
                  className="stage-halo"
                  style={{
                    width: "52cqmin",
                    height: "52cqmin",
                    border: `1px solid ${rgbaString(theme.haloColor, 0.35)}`,
                    animationDelay: "-4.5s",
                    opacity: `calc(${theme.haloIntensity * decorFactor} * (0.5 + var(--pulse-halo, 0) * 0.6))`,
                  }}
                />
              </>
            )}
            {/* Brilho no chão */}
            {theme.floorIntensity > 0 && (
              <div
                className="stage-floor"
                style={{
                  background: `radial-gradient(ellipse at 50% 115%, ${rgbaString(theme.floorColor, 0.3)} 0%, transparent 65%)`,
                  opacity: `calc(${theme.floorIntensity * decorFactor} * (0.7 + var(--pulse-light, 0) * 0.5))`,
                }}
              />
            )}
            {/* Poeira luminosa subindo */}
            {!calm &&
              !paused &&
              !frozen &&
              !reducedMotion &&
              theme.particleCount > 0 &&
              profile.particleFactor > 0 && (
                <Particles
                  theme={theme}
                  pulseValue={pulseValue}
                  reactionFactor={reaction.particles}
                  decorFactor={decorFactor}
                  compact={compact}
                  profile={profile}
                />
              )}
            {/* Grão cinematográfico */}
            {theme.grain > 0 && profile.grain && (
              <div
                className="stage-grain"
                style={{
                  opacity: theme.grain * decorFactor,
                  backgroundImage:
                    "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")",
                }}
              />
            )}
          </>
        )}
        {/* Vinheta (só com fundo do tema; nunca sobre chroma/transparente) */}
        {showThemeBackground && theme.vignette > 0 && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${(0.62 * theme.vignette).toFixed(3)}) 100%)`,
            }}
          />
        )}
        {/* D33: mídia do plano em tela cheia, por cima do tema e
            embaixo da legenda (área segura). Enquadramento e fundo
            vêm do item; na prévia compacta ocupa a caixinha inteira,
            para o operador ver exatamente o que vai ao telão. */}
        {showPlanMedia && planMedia && planMediaSrc && (
          <div
            className="absolute inset-0 z-[5]"
            style={{
              background: keyed
                ? "transparent"
                : (planMedia.mediaBackground ?? "#000000"),
            }}
            role="img"
            aria-label={planMedia.mediaName ?? planMedia.title}
          >
            <PlanMediaLayer
              plan={planMedia}
              src={planMediaSrc}
              frozen={frozen}
              animationsPaused={paused}
              reducedMotion={reducedMotion}
              calm={calm}
              performance={profile.tier}
              pageHidden={pageHidden}
              onError={() => setFailedPlanMediaSrc(planMediaSrc)}
            />
          </div>
        )}
        {/* Área segura + alinhamento configurados para esta saída */}
        <div
          className="absolute z-10 flex flex-col"
          style={{
            top: `${config.safeMarginYPercent}%`,
            bottom: `${config.safeMarginYPercent}%`,
            left: `${config.safeMarginXPercent}%`,
            right: `${config.safeMarginXPercent}%`,
            alignItems,
            justifyContent,
            textAlign: effectiveAlign,
          }}
        >
          <div
            className="max-w-6xl px-[6cqw]"
            style={{ textAlign: effectiveAlign }}
          >
        {state.emergency ? (
          <div className={compact ? "text-4xl" : "text-7xl"} role="img" aria-label="Tela de emergência">
            🙏
          </div>
        ) : displayMode === "logo" ? (
          <div
            key="logo-igreja"
            className={transitionClass}
            style={transitionStyle}
            role="img"
            aria-label="Logo da igreja"
          >
            {state.churchLogoDataUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- data URL local do operador, sem otimização do Next
              <img
                decoding="async"
                src={state.churchLogoDataUrl}
                alt=""
                className={
                  compact
                    ? "max-h-28 max-w-[70%] object-contain"
                    : "max-h-[62cqh] max-w-[72cqw] object-contain"
                }
              />
            ) : (
              <div className="flex flex-col items-center gap-3">
                <LogoSymbol
                  variant="mono-branca"
                  className={compact ? "h-14 w-14" : "h-36 w-36"}
                />
                <span
                  className={`font-black tracking-wide ${
                    compact ? "text-xl" : "text-6xl"
                  }`}
                >
                  Louvor<span style={{ color: theme.highlightColor }}>Pro</span>
                </span>
              </div>
            )}
            {state.verseOfDay && (
              <div
                className={compact ? "mt-3" : "mt-[4cqh]"}
                aria-label={`Versículo do dia: ${state.verseOfDay.label}`}
              >
                <p
                  className={`mx-auto max-w-4xl leading-snug font-semibold ${
                    compact ? "text-sm" : ""
                  }`}
                  style={{
                    fontSize: compact
                      ? undefined
                      : `calc(clamp(18px, 2.6cqw, 36px) * ${config.fontScale})`,
                    textShadow: `0 4px 30px rgba(0,0,0,${(0.65 * theme.textShadow).toFixed(3)})`,
                  }}
                >
                  {state.verseOfDay.text}
                </p>
                <p
                  className={`font-black tracking-wide uppercase ${
                    compact ? "mt-1 text-xs" : "mt-2"
                  }`}
                  style={{
                    fontSize: compact
                      ? undefined
                      : `calc(clamp(13px, 1.8cqw, 24px) * ${config.fontScale})`,
                    color: theme.highlightColor,
                  }}
                >
                  {state.verseOfDay.label}
                  <span className="ml-2 font-semibold text-white/70 normal-case">
                    {state.verseOfDay.version}
                  </span>
                </p>
                <p
                  className={`text-white/60 ${compact ? "mt-0.5 text-[8px]" : "mt-1"}`}
                  style={{
                    fontSize: compact
                      ? undefined
                      : `calc(clamp(9px, 1cqw, 13px) * ${config.fontScale})`,
                  }}
                >
                  {state.verseOfDay.credit}
                </p>
              </div>
            )}
          </div>
        ) : displayMode === "hidden" ? (
          <span className="sr-only">Letras ocultas</span>
        ) : state.planItem ? (
          <div
            key={`plano-${state.planItem.itemId}-${state.planItem.mediaRef ?? ""}-${state.phraseKey}`}
            className={transitionClass}
            style={transitionStyle}
          >
            <PlanStage
              plan={state.planItem}
              compact={compact}
              theme={theme}
              paused={paused || frozen}
              fontScale={config.fontScale}
              mediaHandled={showPlanMedia}
            />
          </div>
        ) : state.bible ? (
          <div
            key={`biblia-${state.bible.label}-${state.bible.pageIndex}`}
            className={transitionClass}
            style={transitionStyle}
          >
            <BibleStage
              bible={state.bible}
              compact={compact}
              theme={theme}
              fontScale={config.fontScale}
              showNext={role === "mobile" && config.showNextPhrase}
            />
          </div>
        ) : (
          <div
            key={state.phraseKey}
            className={transitionClass}
            style={transitionStyle}
          >
            {role === "mobile" && state.songTitle && (
                <p
                  className={`font-bold tracking-[0.24em] uppercase ${
                    compact ? "mb-2 text-[10px]" : "mb-[2cqh]"
                  }`}
                  style={{
                    color: theme.highlightColor,
                    fontSize: compact
                      ? undefined
                      : `calc(clamp(12px, 1.6cqw, 22px) * ${config.fontScale})`,
                  }}
                >
                  {state.songTitle}
                  {state.section ? ` · ${state.section}` : ""}
                </p>
              )}
            <p
              className={`${phraseClass} [overflow-wrap:anywhere]`}
              style={{
                fontSize: phraseFontSize,
                fontFamily: themeFontStack(theme.fontFamily),
                fontWeight: theme.fontWeight,
                letterSpacing: `${theme.letterSpacing}em`,
                // 1,16 é o padrão aprovado por faixa de tamanho; só
                // sobrescreve quando o tema pede outra altura de linha.
                lineHeight:
                  theme.lineHeight !== 1.16 ? theme.lineHeight : undefined,
                textTransform: theme.uppercase ? "uppercase" : "none",
                color: keyed ? "#ffffff" : theme.textColor,
                textShadow: keyed
                  ? "0 2px 18px rgba(0,0,0,.9), 0 0 4px rgba(0,0,0,.9)"
                  : `0 4px 34px rgba(0,0,0,${(0.65 * theme.textShadow).toFixed(3)})`,
                perspective: "600px",
              }}
            >
              {words.map((word, index) => {
                const on = index < revealed;
                const now = !animDone && index === revealed - 1;
                return (
                  <span
                    key={`${state.phraseKey}-${index}`}
                    className="mx-[0.14em] inline-block transition-all duration-300 ease-out"
                    style={{
                      opacity: on ? 1 : 0.13,
                      transform:
                        theme.wordAnimation === "fade"
                          ? undefined
                          : on
                            ? "translateY(0) scale(1) rotateX(0deg)"
                            : "translateY(16px) scale(.96) rotateX(38deg)",
                      filter:
                        theme.wordAnimation === "fade" || !profile.wordBlur
                          ? undefined
                          : on
                            ? "blur(0)"
                            : "blur(3px)",
                      color: now
                        ? theme.highlightColor
                        : keyed
                          ? "#ffffff"
                          : theme.textColor,
                      textShadow: now
                        ? `0 0 calc(${Math.round(26 * theme.textGlow)}px + var(--pulse-word, 0) * 34px) ${theme.highlightColor}, 0 4px 34px rgba(0,0,0,${(0.65 * theme.textShadow).toFixed(3)})`
                        : undefined,
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
            {config.showNextPhrase && state.nextPhrase && (
              <div
                className={compact ? "mt-4" : "mt-[4.5cqh]"}
              >
                <div
                  className="mb-2 flex items-center gap-3"
                  style={{
                    justifyContent:
                      effectiveAlign === "left"
                        ? "flex-start"
                        : effectiveAlign === "right"
                          ? "flex-end"
                          : "center",
                  }}
                  aria-hidden
                >
                  <span
                    className="h-px w-10 sm:w-16"
                    style={{
                      background: `linear-gradient(to right, transparent, ${theme.highlightColor})`,
                    }}
                  />
                  <span
                    className={`font-bold tracking-[0.34em] uppercase ${
                      compact ? "text-[10px]" : ""
                    }`}
                    style={{
                      color: theme.highlightColor,
                      fontSize: compact
                        ? undefined
                        : `calc(clamp(11px, 1.4cqw, 18px) * ${config.fontScale})`,
                    }}
                  >
                    Próxima
                  </span>
                  <span
                    className="h-px w-10 sm:w-16"
                    style={{
                      background: `linear-gradient(to left, transparent, ${theme.highlightColor})`,
                    }}
                  />
                </div>
                <span
                  className={`font-semibold tracking-[0.14em] uppercase [overflow-wrap:anywhere] ${
                    compact ? "text-xs" : ""
                  }`}
                  style={{
                    color: rgbaString(keyed ? "#ffffff" : theme.textColor, 0.72),
                    fontSize: compact
                      ? undefined
                      : `calc(clamp(15px, 2cqw, 26px) * ${config.fontScale})`,
                  }}
                >
                  {state.nextPhrase}
                </span>
              </div>
            )}
          </div>
        )}
          </div>
        </div>
        {/* D31: QR da letra no celular só entre músicas (logo/ocultar
            do telão principal) — nunca sobre a letra, emergência ou
            tela preta, e só se o operador ligou a opção. */}
        {shouldShowQrOnScreen({
          role,
          displayMode,
          emergency: state.emergency,
          follow: state.followAlong,
        }) &&
          state.followAlong && (
            <div
              className="absolute right-[4cqw] bottom-[5cqh] z-20 flex items-center gap-[1.2cqw] rounded-2xl bg-black/55 px-[1.4cqw] py-[1.4cqh] backdrop-blur-sm"
              role="img"
              aria-label={`Acompanhe a letra no celular: ${state.followAlong.url}${state.followAlong.code ? `, código ${state.followAlong.code}` : ""}`}
            >
              <QrCode
                value={state.followAlong.url}
                size={compact ? 72 : 168}
                label="QR code para acompanhar a letra no celular"
              />
              <div className="text-left">
                <p
                  className="font-black tracking-wide text-white"
                  style={{
                    fontSize: compact
                      ? 12
                      : "calc(clamp(16px, 2cqw, 30px) * 1)",
                  }}
                >
                  Letra no celular
                </p>
                <p
                  className="mt-1 font-semibold text-white/80"
                  style={{ fontSize: compact ? 10 : "clamp(12px, 1.4cqw, 20px)" }}
                >
                  Aponte a câmera para o QR
                </p>
                {state.followAlong.code && (
                  <p
                    className="mt-1 font-black tracking-[0.3em] text-white"
                    style={{
                      fontSize: compact ? 14 : "clamp(18px, 2.2cqw, 34px)",
                    }}
                  >
                    {state.followAlong.code}
                  </p>
                )}
              </div>
            </div>
          )}
      </div>
    </div>
  );
}

/**
 * Item do plano no telão (Fase 6): aviso/texto com o visual do telão,
 * contagem regressiva e relógio contando na própria janela de projeção
 * (o estado carrega só o instante final), e mídia — imagem fixa/em
 * movimento e vídeo da biblioteca local (D33) ou URL em tela cheia
 * (camada no MainStage, aqui só a legenda), áudio por URL como antes.
 * Mídia removida/de outro aparelho ou que falha mostra estado digno,
 * sem quebrar o culto.
 */
function PlanStage({
  plan,
  compact,
  theme,
  paused,
  fontScale,
  mediaHandled = false,
}: {
  plan: PlanProjection;
  compact: boolean;
  theme: ResolvedTheme;
  paused: boolean;
  fontScale: number;
  /** A camada de tela cheia já está mostrando a mídia (D33). */
  mediaHandled?: boolean;
}) {
  const highlight = theme.highlightColor;
  const [now, setNow] = useState(() => Date.now());
  const [mediaFailed, setMediaFailed] = useState(false);
  const ticking = plan.kind === "countdown" || plan.kind === "clock";

  useEffect(() => {
    if (!ticking || paused) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [ticking, paused, plan.itemId, plan.countdownEndsAt]);

  const titleClass = compact
    ? "text-sm font-bold tracking-[0.24em] uppercase"
    : "font-bold tracking-[0.3em] uppercase";
  const titleStyle: React.CSSProperties = {
    color: highlight,
    fontSize: compact
      ? undefined
      : `calc(clamp(14px, 2cqw, 26px) * ${fontScale})`,
  };
  const bigClass = compact
    ? "text-4xl leading-none font-black tabular-nums"
    : "leading-none font-black tabular-nums";
  const bigFontSize = compact
    ? undefined
    : `min(calc(clamp(64px, 13cqw, 190px) * ${fontScale * theme.fontScale}), calc(${32 * fontScale * theme.fontScale}cqh))`;

  // D39: oferta (Pix) e evento (agenda) — QR gerado localmente pelo
  // operador (payload pronto no estado); aqui só desenha. Sem payload
  // (chave não cadastrada), estado digno sem quebrar o culto.
  if (plan.kind === "offering" || plan.kind === "event") {
    const percent =
      plan.goalCents && plan.goalCents > 0
        ? Math.min(100, Math.round(((plan.goalRaisedCents ?? 0) / plan.goalCents) * 100))
        : null;
    return (
      <div>
        <p className={titleClass} style={titleStyle}>
          {plan.title}
        </p>
        {plan.body && (
          <p className={`mx-auto mt-2 max-w-2xl font-bold ${compact ? "text-sm" : ""}`}>
            {plan.body}
          </p>
        )}
        {plan.kind === "event" && (plan.eventWhenLabel || plan.eventLocation) && (
          <p className={`mt-2 text-white/85 ${compact ? "text-xs" : ""}`}>
            {[plan.eventWhenLabel, plan.eventLocation].filter(Boolean).join(" · ")}
          </p>
        )}
        {plan.qrPayload ? (
          <div className={`flex justify-center ${compact ? "mt-3" : "mt-[3cqh]"}`}>
            <QrCode
              value={plan.qrPayload}
              size={compact ? 120 : 320}
              label={
                plan.kind === "offering"
                  ? "QR code Pix da oferta"
                  : "QR code para adicionar o evento à agenda"
              }
            />
          </div>
        ) : (
          <p className={`mx-auto mt-3 max-w-2xl text-white/75 ${compact ? "text-xs" : ""}`}>
            {plan.kind === "offering"
              ? "Chave Pix ainda não cadastrada. Cadastre em Configurações › Igreja / Pix ou no item do plano."
              : "Data do evento ainda não informada no item do plano."}
          </p>
        )}
        {plan.kind === "offering" && plan.pixKeyLabel && (
          <p className={`mt-3 font-bold break-all ${compact ? "text-xs" : ""}`}>
            Chave Pix: {plan.pixKeyLabel}
            {plan.pixAmountCents
              ? ` · valor sugerido ${(plan.pixAmountCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
              : ""}
          </p>
        )}
        {percent !== null && (
          <div className={`mx-auto max-w-xl ${compact ? "mt-3" : "mt-[3cqh]"}`}>
            <div
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Meta da campanha: ${percent}%`}
              className="h-4 overflow-hidden rounded-full bg-white/20"
            >
              <div
                className="h-full rounded-full"
                style={{ width: `${percent}%`, background: highlight }}
              />
            </div>
            <p className={`mt-2 font-bold ${compact ? "text-xs" : ""}`}>
              {percent}% da meta
              {plan.goalCents
                ? ` · ${((plan.goalRaisedCents ?? 0) / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })} de ${(plan.goalCents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" })}`
                : ""}
            </p>
          </div>
        )}
      </div>
    );
  }

  if (plan.kind === "countdown") {
    const remaining = plan.countdownEndsAt
      ? countdownRemainingSec(plan.countdownEndsAt, now)
      : (plan.countdownSec ?? 0);
    return (
      <div role="timer" aria-label={`Contagem regressiva: ${formatCountdown(remaining)}`}>
        <p className={titleClass} style={titleStyle}>
          {plan.body || plan.title}
        </p>
        <p
          className={`${bigClass} ${compact ? "mt-2" : "mt-[3cqh]"}`}
          style={{
            fontSize: bigFontSize,
            textShadow: `0 0 34px ${highlight}, 0 4px 34px rgba(0,0,0,.65)`,
          }}
        >
          {formatCountdown(remaining)}
        </p>
        {remaining === 0 && (
          <p className={`${titleClass} mt-3 text-white/80`}>Vamos começar</p>
        )}
      </div>
    );
  }

  if (plan.kind === "clock") {
    const time = new Date(now).toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
    return (
      <div role="timer" aria-label={`Relógio: ${time}`}>
        <p className={titleClass} style={titleStyle}>
          {plan.body || plan.title}
        </p>
        <p
          className={`${bigClass} ${compact ? "mt-2" : "mt-[3cqh]"}`}
          style={{
            fontSize: bigFontSize,
            textShadow: "0 4px 34px rgba(0,0,0,.65)",
          }}
        >
          {time}
        </p>
      </div>
    );
  }

  if (plan.kind === "image" || plan.kind === "video") {
    // Tela cheia já resolvida na camada do MainStage: aqui só a
    // legenda opcional, por cima da mídia.
    if (mediaHandled) {
      return plan.body ? (
        <p
          className={`font-black tracking-wide uppercase ${compact ? "text-base" : ""}`}
          style={{
            fontSize: compact
              ? undefined
              : `calc(clamp(20px, 3cqw, 40px) * ${fontScale})`,
            textShadow: "0 4px 34px rgba(0,0,0,.8)",
          }}
        >
          {plan.body}
        </p>
      ) : (
        <span className="sr-only">{plan.mediaName ?? plan.title}</span>
      );
    }
    const localRef = isLocalMediaRef(plan.mediaRef);
    return (
      <div role="img" aria-label="Mídia não está neste computador">
        <p className={titleClass} style={titleStyle}>
          {plan.title}
        </p>
        <p
          className={`${compact ? "mt-2 text-lg" : "mt-[3cqh]"} font-black tracking-wide uppercase`}
          style={{
            fontSize: compact
              ? undefined
              : `calc(clamp(24px, 4cqw, 52px) * ${fontScale})`,
            textShadow: "0 4px 34px rgba(0,0,0,.65)",
          }}
        >
          {localRef
            ? "Mídia não está neste computador"
            : "Mídia não carregada"}
        </p>
        <p
          className={`mx-auto mt-3 max-w-2xl text-white/75 ${compact ? "text-xs" : ""}`}
          style={{
            fontSize: compact
              ? undefined
              : `calc(clamp(13px, 1.6cqw, 20px) * ${fontScale})`,
          }}
        >
          {localRef
            ? `A mídia${plan.mediaName ? ` “${plan.mediaName}”` : ""} é da biblioteca de outro computador ou foi excluída daqui. Envie a mídia na aba Mídia deste computador e escolha ela no item do plano — o culto segue, é só avançar.`
            : plan.mediaRef
              ? "Não consegui carregar esta mídia. Confira a URL no item do plano ou escolha uma mídia da biblioteca (aba Mídia)."
              : "Nenhuma mídia escolhida neste item. Escolha uma da biblioteca (aba Mídia) ou informe uma URL http(s)."}
        </p>
        {plan.body && (
          <p className="mt-3 font-bold">{plan.body}</p>
        )}
      </div>
    );
  }

  if (plan.kind === "audio") {
    const loadable = isLoadableMediaRef(plan.mediaRef) && !mediaFailed;
    if (!loadable) {
      return (
        <div role="img" aria-label="Mídia não carregada">
          <p className={titleClass} style={titleStyle}>
            {plan.title}
          </p>
          <p
            className={`${compact ? "mt-2 text-lg" : "mt-[3cqh]"} font-black tracking-wide uppercase`}
            style={{
              fontSize: compact
                ? undefined
                : `calc(clamp(24px, 4cqw, 52px) * ${fontScale})`,
              textShadow: "0 4px 34px rgba(0,0,0,.65)",
            }}
          >
            Mídia não carregada
          </p>
          <p
            className={`mx-auto mt-3 max-w-2xl text-white/75 ${compact ? "text-xs" : ""}`}
            style={{
              fontSize: compact
                ? undefined
                : `calc(clamp(13px, 1.6cqw, 20px) * ${fontScale})`,
            }}
          >
            {plan.mediaRef
              ? "Áudio local ainda não entra na biblioteca: por enquanto, use uma URL http(s) acessível neste computador."
              : "Nenhuma referência de mídia informada neste item."}
          </p>
        </div>
      );
    }
    return (
      <div>
        <p className={titleClass} style={titleStyle}>
          {plan.title}
        </p>
        {plan.body && (
          <p
            className={`mt-3 font-bold ${compact ? "text-base" : ""}`}
            style={{
              fontSize: compact
                ? undefined
                : `calc(clamp(20px, 3cqw, 40px) * ${fontScale})`,
            }}
          >
            {plan.body}
          </p>
        )}
        <audio
          src={plan.mediaRef}
          controls
          onError={() => setMediaFailed(true)}
          className="mx-auto mt-5 w-full max-w-xl"
          aria-label={plan.title}
        />
      </div>
    );
  }

  // Texto/aviso e item personalizado: mesmo visual da letra.
  return (
    <div>
      {plan.body && plan.title && (
        <p className={titleClass} style={titleStyle}>
          {plan.title}
        </p>
      )}
      <p
        className={`${compact ? "mt-2 text-2xl" : "mt-[3cqh]"} leading-[1.16] font-black tracking-wide uppercase [overflow-wrap:anywhere]`}
        style={{
          fontSize: compact
            ? undefined
            : `min(calc(clamp(32px, 5.6cqw, 76px) * ${fontScale}), calc(${20 * fontScale}cqh))`,
          textShadow: "0 4px 34px rgba(0,0,0,.65)",
        }}
      >
        {plan.body || plan.title}
      </p>
    </div>
  );
}

interface Particle {
  x: number;
  y: number;
  radius: number;
  speed: number;
  sway: number;
  phase: number;
  gold: boolean;
  alpha: number;
}

/**
 * Poeira luminosa subindo em canvas leve: quantidade do tema com teto
 * pela área (menos na prévia do operador), algumas partículas na cor
 * de destaque, brilho/velocidade do tema acompanhando o pulso da
 * batida. Respeita prefers-reduced-motion (não desenha nada) e limpa
 * rAF/observer ao desmontar — sem vazar listeners.
 */
function Particles({
  theme,
  pulseValue,
  reactionFactor,
  decorFactor,
  compact,
  profile,
}: {
  theme: ResolvedTheme;
  pulseValue: React.RefObject<number>;
  /** Modo partículas da reação resolvida (Fase 9). */
  reactionFactor: number;
  /** Base discreta fora do telão (Fase 9). */
  decorFactor: number;
  compact: boolean;
  /** Perfil de desempenho (Fase 18): fator de quantidade e teto de DPR. */
  profile: ReturnType<typeof performanceProfile>;
}) {
  const reactionRef = useRef(reactionFactor);
  useEffect(() => {
    reactionRef.current = reactionFactor;
  }, [reactionFactor]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const themeRef = useRef(theme);
  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let frame = 0;
    let particles: Particle[] = [];
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(profile.particleDprCap, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const count = particleBudget({
        themeCount: themeRef.current.particleCount,
        profile,
        areaPx: rect.width * rect.height,
        compact,
      });
      particles = Array.from({ length: count }, () => spawn(canvas, true));
    };
    const spawn = (target: HTMLCanvasElement, anywhere = false): Particle => ({
      x: Math.random() * target.width,
      y: anywhere ? Math.random() * target.height : target.height + 6,
      radius: 0.8 + Math.random() * 2.1,
      speed: 0.12 + Math.random() * 0.4,
      sway: 6 + Math.random() * 18,
      phase: Math.random() * Math.PI * 2,
      gold: Math.random() < 0.3,
      alpha: 0.25 + Math.random() * 0.55,
    });

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    const tick = (time: number) => {
      const pulse = (pulseValue.current ?? 0) * reactionRef.current;
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i];
        particle.y -=
          particle.speed *
          themeRef.current.particleSpeed *
          (1 + pulse * 1.6);
        if (particle.y < -8) particles[i] = spawn(canvas);
        const x =
          particle.x + Math.sin(time / 1600 + particle.phase) * particle.sway * 0.14;
        const twinkle = 0.75 + 0.25 * Math.sin(time / 700 + particle.phase * 3);
        // Brilho do tema: 0,8 (aprovado) reproduz o alfa de sempre.
        const alpha =
          particle.alpha *
          twinkle *
          (0.65 + pulse * 0.7) *
          (0.2 + themeRef.current.particleGlow) *
          decorFactor;
        const rgb = hexToRgb(
          particle.gold
            ? themeRef.current.highlightColor
            : themeRef.current.particleColor,
        ) ?? { r: 255, g: 255, b: 255 };
        context.beginPath();
        context.arc(x, particle.y, particle.radius * (1 + pulse * 0.35), 0, Math.PI * 2);
        context.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${Math.min(1, alpha).toFixed(3)})`;
        context.fill();
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [compact, pulseValue, decorFactor, profile]);

  return (
    <canvas
      ref={canvasRef}
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden
    />
  );
}

/**
 * Versículo no telão: mesmo fundo/temas do louvor, texto grande e legível
 * (sem animação palavra por palavra), referência em destaque, versão e
 * crédito da licença discretos.
 */
function BibleStage({
  bible,
  compact,
  theme,
  fontScale,
  showNext = false,
}: {
  bible: NonNullable<ProjectionState["bible"]>;
  compact: boolean;
  theme: ResolvedTheme;
  fontScale: number;
  /** Retorno do palco/celular: atual e próximo (Fase 10). */
  showNext?: boolean;
}) {
  const highlight = theme.highlightColor;
  const page = bible.pages[bible.pageIndex] ?? [];
  const chars = page.reduce((sum, verse) => sum + verse.text.length, 0);
  // Fase 10: fonte adaptativa — texto curto cresce, longo encolhe
  // para caber sem cortar; referência e crédito sempre visíveis.
  const adaptive = bibleFontScale(chars);
  const fontSizeClass = compact ? (chars > 260 ? "text-base" : "text-xl") : "";
  const fontSize = compact
    ? undefined
    : `min(calc(clamp(30px, 5cqw, 68px) * ${fontScale * theme.fontScale * adaptive}), calc(${15 * fontScale * theme.fontScale * adaptive}cqh))`;
  const role = page[0]?.role;
  const segmentLabel =
    page[0]?.referenceLabel && page[0].referenceLabel !== bible.label
      ? page[0].referenceLabel
      : null;

  return (
    <div key={`${bible.label}-${bible.pageIndex}`} className="bible-fade">
      {(role || segmentLabel) && (
        <p
          className={`font-black tracking-[0.3em] uppercase ${
            compact ? "mb-2 text-[10px]" : "mb-[2.5cqh]"
          }`}
          style={{
            color: highlight,
            fontSize: compact
              ? undefined
              : `calc(clamp(13px, 1.9cqw, 26px) * ${fontScale})`,
            textShadow: `0 0 24px ${highlight}`,
          }}
        >
          {role
            ? role === "dirigente"
              ? "Dirigente"
              : "Congregação"
            : segmentLabel}
        </p>
      )}
      <p
        className={`${fontSizeClass} leading-snug font-bold`}
        style={{
          fontSize,
          textShadow: `0 4px 34px rgba(0,0,0,${(0.65 * theme.textShadow).toFixed(3)})`,
        }}
      >
        {page.map((verse) => (
          <span key={verse.number}>
            {verse.number > 0 && (
              <sup
                className="mr-1 align-super text-[0.45em] font-extrabold"
                style={{ color: highlight }}
              >
                {verse.number}
              </sup>
            )}
            {verse.text}{" "}
          </span>
        ))}
      </p>
      <div
        className={`flex items-center justify-center gap-3 ${compact ? "mt-3" : "mt-[4cqh]"}`}
        aria-hidden
      >
        <span
          className="h-px w-10 sm:w-16"
          style={{ background: `linear-gradient(to right, transparent, ${highlight})` }}
        />
        <span
          className="h-1.5 w-1.5 rotate-45"
          style={{ background: highlight }}
        />
        <span
          className="h-px w-10 sm:w-16"
          style={{ background: `linear-gradient(to left, transparent, ${highlight})` }}
        />
      </div>
      <p
        className={`font-black tracking-wide uppercase ${
          compact ? "mt-2 text-sm" : "mt-3"
        }`}
        style={{
          fontSize: compact
            ? undefined
            : `calc(clamp(18px, 2.6cqw, 34px) * ${fontScale})`,
          color: highlight,
          textShadow: `0 0 24px ${highlight}, 0 2px 18px rgba(0,0,0,.6)`,
        }}
      >
        {bible.label}
        {bible.pages.length > 1 && (
          <span className="ml-3 font-semibold text-white/70 normal-case">
            ({bible.pageIndex + 1}/{bible.pages.length})
          </span>
        )}
      </p>
      <p
        className={`text-white/70 ${compact ? "mt-1 text-[10px]" : "mt-2"}`}
        style={{
          fontSize: compact
            ? undefined
            : `calc(clamp(11px, 1.3cqw, 16px) * ${fontScale})`,
        }}
      >
        {bible.version}
      </p>
      <p
        className={`text-white/60 ${compact ? "mt-0.5 text-[8px]" : "mt-1"}`}
        style={{
          fontSize: compact
            ? undefined
            : `calc(clamp(9px, 1cqw, 13px) * ${fontScale})`,
        }}
      >
        {bible.credit}
      </p>
      {showNext && bible.nextText && (
        <div
          className={
            compact
              ? "mt-3 rounded-xl border border-white/20 bg-black/35 px-3 py-2"
              : "mt-[4cqh] rounded-2xl border border-white/25 bg-black/35 px-[3cqw] py-[2.5cqh]"
          }
        >
          <p
            className={`font-bold tracking-[0.34em] uppercase ${
              compact ? "text-[10px]" : ""
            }`}
            style={{
              color: highlight,
              fontSize: compact
                ? undefined
                : `calc(clamp(11px, 1.4cqw, 18px) * ${fontScale})`,
            }}
          >
            Próxima{bible.nextLabel ? ` · ${bible.nextLabel}` : ""}
          </p>
          <p
            className={`mt-1 font-semibold ${compact ? "text-xs" : ""}`}
            style={{
              color: rgbaString(theme.textColor, 0.9),
              fontSize: compact
                ? undefined
                : `calc(clamp(20px, 3cqw, 42px) * ${fontScale})`,
            }}
          >
            {bible.nextText}
          </p>
        </div>
      )}
    </div>
  );
}
