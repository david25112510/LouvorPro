"use client";

import { useEffect, useRef, useState } from "react";
import { LogoSymbol } from "@/components/brand/Logo";
import { normalizeTransition } from "@/lib/operator";
import { clampRevealed, phraseSizeTier } from "@/lib/phraseKey";
import { themeAt, type Theme } from "@/lib/themes";
import type { ProjectionState } from "@/lib/types";

interface StageProps {
  state: ProjectionState;
  /** Força do último pulso (0–1); muda a cada batida detectada. */
  pulse: { strength: number; seq: number };
  /** Prévia menor na tela do operador (fonte e efeitos reduzidos). */
  compact?: boolean;
}

/**
 * A tela que a igreja vê — redesign aprovado pelo David em 12/12/2026:
 * fundo do tema com profundidade (névoa luminosa, feixes de luz, halo,
 * partículas subindo, brilho no chão, grão e vinheta), letra Archivo
 * animada palavra por palavra com a atual em dourado luminoso e o fundo
 * pulsando musicalmente na batida.
 */
export function Stage({ state, pulse, compact = false }: StageProps) {
  const theme = themeAt(state.themeIndex);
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
  const calmRef = useRef(calm || paused || frozen);
  useEffect(() => {
    emergencyRef.current = state.emergency;
    calmRef.current = calm || paused || frozen;
    // Emergência/comando calmo/pausado/congelado: zera o pulso na hora.
    if (calm || paused || frozen) pulseValue.current = 0;
  }, [state.emergency, calm, paused, frozen]);

  // Ataque instantâneo: o pulso novo assume na hora (nunca em emergência).
  useEffect(() => {
    if (calmRef.current) {
      pulseValue.current = 0;
      return;
    }
    pulseValue.current = Math.min(1, Math.max(pulseValue.current, pulse.strength));
  }, [pulse]);

  // Decaimento suave direto no DOM (variável --pulse + escala/brilho do
  // fundo), sem re-renderizar a cada frame. Em emergência o valor fica
  // zerado, então névoa/feixes/halo/fundo param de pulsar.
  useEffect(() => {
    let frame = 0;
    const animate = () => {
      if (calmRef.current) pulseValue.current = 0;
      pulseValue.current *= 0.9;
      const value = calmRef.current ? 0 : pulseValue.current;
      if (rootRef.current) {
        rootRef.current.style.setProperty("--pulse", value.toFixed(3));
      }
      if (bgRef.current) {
        bgRef.current.style.transform = `scale(${1 + value * 0.045})`;
        bgRef.current.style.filter = emergencyRef.current
          ? "brightness(.45) saturate(.6)"
          : `brightness(${1 + value * 0.5}) saturate(${1 + value * 0.4})`;
      }
      frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const words = state.emergency ? [] : state.phrase.split(/\s+/).filter(Boolean);
  // A primeira palavra já nasce acesa; o intervalo revela as seguintes.
  // Ao trocar de frase (phraseKey muda), a contagem recomeça sozinha.
  const [anim, setAnim] = useState({
    key: state.phraseKey,
    revealed: 1,
    done: false,
  });
  const revealed = paused
    ? words.length
    : clampRevealed(
        anim.key === state.phraseKey ? anim.revealed : 1,
        words.length,
      );
  const animDone = paused || (anim.key === state.phraseKey && anim.done);

  useEffect(() => {
    // Congelado para a animação onde está; pausado mostra a frase inteira.
    if (paused || frozen || words.length <= 1) return;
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
  }, [state.phraseKey, state.wordMs, state.emergency, paused, frozen]);

  // Frase longa reduz a fonte para não estourar o telão; frase normal
  // mantém exatamente o tamanho aprovado.
  const tier = phraseSizeTier(state.phrase);
  const phraseClass = compact
    ? [
        "text-2xl leading-tight font-extrabold tracking-wide uppercase",
        "text-xl leading-tight font-extrabold tracking-wide uppercase",
        "text-lg leading-snug font-extrabold tracking-wide uppercase",
        "text-base leading-snug font-extrabold tracking-wide uppercase",
        "text-sm leading-snug font-extrabold tracking-wide uppercase",
      ][tier]
    : [
        "text-[clamp(36px,6.4vw,88px)] leading-[1.16] font-black tracking-wide uppercase",
        "text-[clamp(32px,5.4vw,72px)] leading-[1.16] font-black tracking-wide uppercase",
        "text-[clamp(28px,4.6vw,60px)] leading-[1.18] font-black tracking-wide uppercase",
        "text-[clamp(24px,3.8vw,48px)] leading-[1.2] font-black tracking-wide uppercase",
        "text-[clamp(20px,3.2vw,40px)] leading-[1.22] font-black tracking-wide uppercase",
      ][tier];

  // Tela preta é preta de verdade: sem fundo, sem letra, sem pulso.
  // (Emergência continua mandando: ela é a tela calma com 🙏.)
  if (displayMode === "black" && !state.emergency) {
    return (
      <div
        className="stage-font relative flex h-full w-full items-center justify-center overflow-hidden bg-black text-white"
        role="img"
        aria-label="Tela preta"
      />
    );
  }

  const transitionClass =
    paused || transition.type === "none"
      ? ""
      : `stage-transition-${transition.type}`;
  const transitionStyle =
    paused || transition.type === "none"
      ? undefined
      : { animationDuration: `${transition.durationMs}ms` };

  return (
    <div
      ref={rootRef}
      className={`stage-font relative flex h-full w-full items-center justify-center overflow-hidden bg-black text-white ${
        calm ? "stage-emergency" : ""
      } ${paused || frozen ? "stage-paused" : ""}`}
    >
      <div
        ref={bgRef}
        className="absolute -inset-[10%] will-change-transform"
        style={{
          background: theme.background,
          filter: calm ? "brightness(.45) saturate(.6)" : undefined,
        }}
      />
      {/* Névoa luminosa derivando (duas camadas) */}
      <div
        className="stage-mist stage-mist-a"
        style={{
          background: `radial-gradient(ellipse at 30% 35%, ${theme.mist} 0%, transparent 55%), radial-gradient(ellipse at 75% 65%, ${theme.mist} 0%, transparent 50%)`,
          filter: "blur(30px)",
        }}
      />
      <div
        className="stage-mist stage-mist-b"
        style={{
          background: `radial-gradient(ellipse at 65% 25%, ${theme.mist} 0%, transparent 52%), radial-gradient(ellipse at 20% 80%, ${theme.mist} 0%, transparent 48%)`,
          filter: "blur(44px)",
        }}
      />
      {/* Feixes de luz balançando do topo */}
      {[1, 2, 3].map((beam) => (
        <div
          key={beam}
          className={`stage-beam stage-beam-${beam}`}
          style={{
            background: `linear-gradient(to bottom, ${theme.beam}, transparent 78%)`,
            filter: "blur(6px)",
          }}
        />
      ))}
      {/* Anéis de halo atrás da letra */}
      <div
        className="stage-halo"
        style={{
          width: "72vmin",
          height: "72vmin",
          border: `1px solid ${theme.halo}`,
          boxShadow: `0 0 90px ${theme.halo} inset, 0 0 70px ${theme.halo}`,
        }}
      />
      <div
        className="stage-halo"
        style={{
          width: "52vmin",
          height: "52vmin",
          border: `1px solid ${theme.halo}`,
          animationDelay: "-4.5s",
        }}
      />
      {/* Brilho no chão */}
      <div
        className="stage-floor"
        style={{
          background: `radial-gradient(ellipse at 50% 115%, ${theme.floor} 0%, transparent 65%)`,
        }}
      />
      {/* Poeira luminosa subindo */}
      {!calm && !paused && !frozen && (
        <Particles theme={theme} pulseValue={pulseValue} compact={compact} />
      )}
      {/* Grão cinematográfico */}
      <div
        className="stage-grain"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)' opacity='0.55'/%3E%3C/svg%3E\")",
        }}
      />
      {/* Vinheta */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,.62) 100%)",
        }}
      />
      <div className="relative z-10 max-w-6xl px-[6vw] text-center">
        {state.emergency ? (
          <div className={compact ? "text-4xl" : "text-7xl"} aria-label="Tela de emergência">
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
                src={state.churchLogoDataUrl}
                alt=""
                className={
                  compact
                    ? "max-h-28 max-w-[70%] object-contain"
                    : "max-h-[62vh] max-w-[72vw] object-contain"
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
                  Louvor<span style={{ color: theme.highlight }}>Pro</span>
                </span>
              </div>
            )}
          </div>
        ) : displayMode === "hidden" ? (
          <span className="sr-only">Letras ocultas</span>
        ) : state.bible ? (
          <div
            key={`biblia-${state.bible.label}-${state.bible.pageIndex}`}
            className={transitionClass}
            style={transitionStyle}
          >
            <BibleStage bible={state.bible} compact={compact} highlight={theme.highlight} />
          </div>
        ) : (
          <div
            key={state.phraseKey}
            className={transitionClass}
            style={transitionStyle}
          >
            <p
              className={`${phraseClass} [overflow-wrap:anywhere]`}
              style={{ textShadow: "0 4px 34px rgba(0,0,0,.65)", perspective: "600px" }}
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
                      transform: on
                        ? "translateY(0) scale(1) rotateX(0deg)"
                        : "translateY(16px) scale(.96) rotateX(38deg)",
                      filter: on ? "blur(0)" : "blur(3px)",
                      color: now ? theme.highlight : "#ffffff",
                      textShadow: now
                        ? `0 0 26px ${theme.highlight}, 0 4px 34px rgba(0,0,0,.65)`
                        : undefined,
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
            {state.nextPhrase && (
              <div className={compact ? "mt-4" : "mt-[4.5vh]"}>
                <div className="mb-2 flex items-center justify-center gap-3" aria-hidden>
                  <span
                    className="h-px w-10 sm:w-16"
                    style={{
                      background: `linear-gradient(to right, transparent, ${theme.highlight})`,
                    }}
                  />
                  <span
                    className={`font-bold tracking-[0.34em] uppercase ${
                      compact ? "text-[10px]" : "text-[clamp(11px,1.4vw,18px)]"
                    }`}
                    style={{ color: theme.highlight }}
                  >
                    Próxima
                  </span>
                  <span
                    className="h-px w-10 sm:w-16"
                    style={{
                      background: `linear-gradient(to left, transparent, ${theme.highlight})`,
                    }}
                  />
                </div>
                <span
                  className={`font-semibold tracking-[0.14em] text-white/50 uppercase [overflow-wrap:anywhere] ${
                    compact ? "text-xs" : "text-[clamp(15px,2vw,26px)]"
                  }`}
                >
                  {state.nextPhrase}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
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
 * Poeira luminosa subindo em canvas leve: quantidade limitada pela área
 * (menos na prévia do operador), algumas partículas douradas, brilho e
 * velocidade acompanhando o pulso da batida. Respeita
 * prefers-reduced-motion (não desenha nada).
 */
function Particles({
  theme,
  pulseValue,
  compact,
}: {
  theme: Theme;
  pulseValue: React.RefObject<number>;
  compact: boolean;
}) {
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
      const dpr = Math.min(1.5, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.floor(rect.width * dpr));
      canvas.height = Math.max(1, Math.floor(rect.height * dpr));
      const area = rect.width * rect.height;
      const count = compact
        ? Math.min(36, Math.floor(area / 26000))
        : Math.min(90, Math.floor(area / 22000));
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
      const pulse = pulseValue.current ?? 0;
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (let i = 0; i < particles.length; i += 1) {
        const particle = particles[i];
        particle.y -= particle.speed * (1 + pulse * 1.6);
        if (particle.y < -8) particles[i] = spawn(canvas);
        const x =
          particle.x + Math.sin(time / 1600 + particle.phase) * particle.sway * 0.14;
        const twinkle = 0.75 + 0.25 * Math.sin(time / 700 + particle.phase * 3);
        const alpha = particle.alpha * twinkle * (0.65 + pulse * 0.7);
        context.beginPath();
        context.arc(x, particle.y, particle.radius * (1 + pulse * 0.35), 0, Math.PI * 2);
        context.fillStyle = particle.gold
          ? `rgba(253,224,171,${alpha.toFixed(3)})`
          : `rgba(${themeRef.current.particle},${alpha.toFixed(3)})`;
        context.fill();
      }
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [compact, pulseValue]);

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
  highlight,
}: {
  bible: NonNullable<ProjectionState["bible"]>;
  compact: boolean;
  highlight: string;
}) {
  const page = bible.pages[bible.pageIndex] ?? [];
  const chars = page.reduce((sum, verse) => sum + verse.text.length, 0);
  const fontSize = compact
    ? chars > 260
      ? "text-base"
      : "text-xl"
    : chars > 320
      ? "text-[clamp(22px,3.4vw,44px)]"
      : chars > 180
        ? "text-[clamp(26px,4.2vw,56px)]"
        : "text-[clamp(30px,5vw,68px)]";

  return (
    <div key={`${bible.label}-${bible.pageIndex}`} className="bible-fade">
      <p
        className={`${fontSize} leading-snug font-bold`}
        style={{ textShadow: "0 4px 34px rgba(0,0,0,.65)" }}
      >
        {page.map((verse) => (
          <span key={verse.number}>
            <sup
              className="mr-1 align-super text-[0.45em] font-extrabold"
              style={{ color: highlight }}
            >
              {verse.number}
            </sup>
            {verse.text}{" "}
          </span>
        ))}
      </p>
      <div
        className={`flex items-center justify-center gap-3 ${compact ? "mt-3" : "mt-[4vh]"}`}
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
          compact ? "mt-2 text-sm" : "mt-3 text-[clamp(18px,2.6vw,34px)]"
        }`}
        style={{
          color: highlight,
          textShadow: `0 0 24px ${highlight}, 0 2px 18px rgba(0,0,0,.6)`,
        }}
      >
        {bible.label}
        {bible.pages.length > 1 && (
          <span className="ml-3 font-semibold text-white/50 normal-case">
            ({bible.pageIndex + 1}/{bible.pages.length})
          </span>
        )}
      </p>
      <p
        className={`text-white/45 ${compact ? "mt-1 text-[10px]" : "mt-2 text-[clamp(11px,1.3vw,16px)]"}`}
      >
        {bible.version}
      </p>
      <p
        className={`text-white/30 ${compact ? "mt-0.5 text-[8px]" : "mt-1 text-[clamp(9px,1vw,13px)]"}`}
      >
        {bible.credit}
      </p>
    </div>
  );
}
