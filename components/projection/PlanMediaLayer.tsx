"use client";

/**
 * Mídia do item do plano em tela cheia (D33 + adendo de movimento):
 * imagem fixa, imagem em movimento (GIF/WebP animado) e vídeo local
 * (MP4/WebM) ou por URL — enquadramento preencher/caber/esticar,
 * loop ligado por padrão, mudo por padrão (som só se o item pedir),
 * controles NUNCA aparecem no telão/transmissão.
 *
 * A decisão play/poster/quadro-congelado é pura
 * (lib/media-library.ts `mediaPlaybackDecision`): Congelar (F) pausa
 * o vídeo no quadro atual e a animação no poster; Pausar animações
 * (A)/prefers-reduced-motion mostram o quadro parado; desempenho
 * leve pausa mídia pesada no poster. Loop desligado: vídeo fica no
 * último quadro, animação volta ao poster — nunca troca de tela
 * sozinha. Som pedido mas bloqueado pelo navegador (autoplay):
 * toca mudo em vez de não tocar.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  mediaEndedAction,
  mediaPlaybackDecision,
  type MediaKind,
} from "@/lib/media-library";
import type { PlanProjection } from "@/lib/types";

export function planMediaKind(plan: PlanProjection): MediaKind {
  if (plan.mediaKind) return plan.mediaKind;
  return plan.kind === "video" ? "video" : "still";
}

export function PlanMediaLayer({
  plan,
  src,
  frozen = false,
  animationsPaused = false,
  reducedMotion = false,
  calm = false,
  performance,
  pageHidden = false,
  className = "absolute inset-0 h-full w-full",
  onError,
}: {
  plan: PlanProjection;
  src: string;
  frozen?: boolean;
  animationsPaused?: boolean;
  reducedMotion?: boolean;
  calm?: boolean;
  performance?: "completo" | "equilibrado" | "leve";
  pageHidden?: boolean;
  className?: string;
  onError?: () => void;
}) {
  const kind = planMediaKind(plan);
  const loop = plan.mediaLoop !== false;
  const sound = plan.mediaSound === true && kind === "video";
  const poster = plan.mediaPosterDataUrl;
  const decision = mediaPlaybackDecision({
    kind,
    frozen,
    animationsPaused,
    reducedMotion,
    calm: calm || pageHidden,
    performance,
    width: plan.mediaWidth,
    height: plan.mediaHeight,
    size: plan.mediaSize,
  });
  const videoRef = useRef<HTMLVideoElement>(null);
  // Fim registrado por chave: trocar de item/mídia/loop recomeça.
  const mediaKey = `${plan.itemId}|${src}|${loop ? "loop" : "once"}`;
  const [endedKey, setEndedKey] = useState<string | null>(null);
  const ended = endedKey === mediaKey;
  const setEnded = useCallback(
    (value: boolean) => setEndedKey(value ? mediaKey : null),
    [mediaKey],
  );

  // Animação sem loop: depois da duração conhecida, volta ao poster.
  // Sem duração conhecida (URL antiga), o navegador repete como o
  // arquivo manda — limite declarado, sem travar nada.
  useEffect(() => {
    if (
      kind !== "animated" ||
      loop ||
      decision !== "play" ||
      !plan.mediaDurationSec ||
      ended
    ) {
      return;
    }
    const timer = window.setTimeout(
      () => setEnded(true),
      Math.max(100, plan.mediaDurationSec * 1000),
    );
    return () => window.clearTimeout(timer);
  }, [kind, loop, decision, plan.mediaDurationSec, ended, src, setEnded]);

  const shouldPlay = decision === "play" && !ended;

  useEffect(() => {
    const video = videoRef.current;
    if (!video || kind !== "video") return;
    if (!shouldPlay) {
      video.pause();
      return;
    }
    video.muted = !sound;
    void video.play().catch(() => {
      // Autoplay com som bloqueado (sem gesto nesta janela): mudo
      // em vez de tela parada — o operador ligou o som no item,
      // mas movimento sem som é melhor que nada no culto.
      if (!video.muted) {
        video.muted = true;
        void video.play().catch(() => undefined);
      }
    });
  }, [shouldPlay, sound, src, kind]);

  const objectFit = plan.mediaFit ?? "contain";
  const showPoster =
    Boolean(poster) &&
    (decision === "poster" ||
      (kind === "animated" && (decision === "freeze-frame" || ended)));

  if (kind === "video") {
    return (
      <div
        className={className}
        style={className.includes("absolute") ? undefined : { position: "relative" }}
      >
        <video
          key={`${plan.itemId}-${src}`}
          ref={videoRef}
          src={src}
          poster={poster}
          loop={loop}
          muted={!sound}
          playsInline
          preload="auto"
          disablePictureInPicture
          onError={onError}
          onEnded={() => {
            if (mediaEndedAction(kind, loop) === "last-frame") {
              setEnded(true);
            }
          }}
          className="absolute inset-0 h-full w-full"
          style={{ objectFit }}
          aria-label={plan.mediaName ?? plan.title}
        />
        {showPoster && poster && (
          // eslint-disable-next-line @next/next/no-img-element -- poster da biblioteca local
          <img
            decoding="async"
            src={poster}
            alt=""
            aria-hidden
            className="absolute inset-0 h-full w-full"
            style={{ objectFit }}
          />
        )}
      </div>
    );
  }

  const imgSrc = showPoster && poster ? poster : src;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- mídia da biblioteca local/URL do operador, sem otimização do Next
    <img
      key={`${plan.itemId}-${imgSrc}`}
      decoding="async"
      src={imgSrc}
      alt=""
      onError={onError}
      className={className}
      style={{ objectFit }}
    />
  );
}
