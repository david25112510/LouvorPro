"use client";

import { useEffect, useRef, useState } from "react";
import { themeAt } from "@/lib/themes";
import type { ProjectionState } from "@/lib/types";

interface StageProps {
  state: ProjectionState;
  /** Força do último pulso (0–1); muda a cada batida detectada. */
  pulse: { strength: number; seq: number };
  /** Prévia menor na tela do operador (fonte reduzida). */
  compact?: boolean;
}

/**
 * A tela que a igreja vê: fundo do tema pulsando na batida e a frase
 * animada palavra por palavra, com a palavra atual destacada.
 */
export function Stage({ state, pulse, compact = false }: StageProps) {
  const theme = themeAt(state.themeIndex);
  const bgRef = useRef<HTMLDivElement>(null);
  const pulseValue = useRef(0);

  // Pulso com decaimento suave, direto no DOM para não re-renderizar.
  useEffect(() => {
    pulseValue.current = Math.min(1, Math.max(pulseValue.current, pulse.strength));
  }, [pulse]);

  useEffect(() => {
    let frame = 0;
    const animate = () => {
      pulseValue.current *= 0.9;
      const value = pulseValue.current;
      if (bgRef.current) {
        bgRef.current.style.transform = `scale(${1 + value * 0.045})`;
        bgRef.current.style.filter = `brightness(${1 + value * 0.55}) saturate(${1 + value * 0.4})`;
      }
      frame = window.requestAnimationFrame(animate);
    };
    frame = window.requestAnimationFrame(animate);
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const words = state.emergency ? [] : state.phrase.split(/\s+/).filter(Boolean);
  // A primeira palavra já nasce acesa; o intervalo revela as seguintes.
  // Ao trocar de frase (phraseKey muda), a contagem recomeça sozinha.
  const [anim, setAnim] = useState({ key: state.phraseKey, revealed: 1 });
  const revealed = anim.key === state.phraseKey ? anim.revealed : 1;

  useEffect(() => {
    if (words.length <= 1) return;
    let index = 1;
    const timer = window.setInterval(() => {
      index += 1;
      setAnim({ key: state.phraseKey, revealed: index });
      if (index > words.length) window.clearInterval(timer);
    }, Math.max(60, state.wordMs));
    return () => window.clearInterval(timer);
    // Reinicia a animação a cada frase nova.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.phraseKey, state.wordMs, state.emergency]);

  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black text-white">
      <div
        ref={bgRef}
        className="absolute -inset-[10%] will-change-transform"
        style={{ background: theme.background }}
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,.55) 100%)",
        }}
      />
      <div className="relative z-10 max-w-6xl px-[6vw] text-center">
        {state.emergency ? (
          <div className={compact ? "text-4xl" : "text-7xl"} aria-label="Tela de emergência">
            🙏
          </div>
        ) : state.bible ? (
          <BibleStage bible={state.bible} compact={compact} highlight={theme.highlight} />
        ) : (
          <>
            <p
              className={
                compact
                  ? "text-2xl leading-tight font-extrabold tracking-wide uppercase"
                  : "text-[clamp(34px,6.2vw,84px)] leading-[1.18] font-extrabold tracking-wide uppercase"
              }
              style={{ textShadow: "0 4px 30px rgba(0,0,0,.6)" }}
            >
              {words.map((word, index) => {
                const on = index < revealed;
                const now = index === revealed - 1 && revealed <= words.length;
                return (
                  <span
                    key={`${state.phraseKey}-${index}`}
                    className="mx-[0.14em] inline-block transition-all duration-300"
                    style={{
                      opacity: on ? 1 : 0.14,
                      transform: on ? "translateY(0) scale(1)" : "translateY(14px) scale(.97)",
                      filter: on ? "blur(0)" : "blur(2px)",
                      color: now ? theme.highlight : "#ffffff",
                    }}
                  >
                    {word}
                  </span>
                );
              })}
            </p>
            {state.nextPhrase && (
              <div className={compact ? "mt-4" : "mt-[4vh]"}>
                <span
                  className={`block font-semibold tracking-[0.3em] text-white/30 uppercase ${
                    compact ? "text-[10px]" : "text-[clamp(11px,1.4vw,18px)]"
                  }`}
                >
                  Próxima
                </span>
                <span
                  className={`font-semibold tracking-[0.14em] text-white/45 uppercase ${
                    compact ? "text-xs" : "text-[clamp(15px,2vw,26px)]"
                  }`}
                >
                  {state.nextPhrase}
                </span>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Versículo no telão: texto grande e legível (sem animação palavra por
 * palavra), referência em destaque, versão e crédito da licença discretos.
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
        style={{ textShadow: "0 4px 30px rgba(0,0,0,.6)" }}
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
      <p
        className={`font-extrabold tracking-wide uppercase ${
          compact ? "mt-3 text-sm" : "mt-[4vh] text-[clamp(18px,2.6vw,34px)]"
        }`}
        style={{ color: highlight, textShadow: "0 2px 18px rgba(0,0,0,.6)" }}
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
      <style>{`
        .bible-fade { animation: bible-fade .45s ease both; }
        @keyframes bible-fade {
          from { opacity: 0; transform: translateY(12px); }
          to { opacity: 1; transform: translateY(0); }
        }
      `}</style>
    </div>
  );
}
