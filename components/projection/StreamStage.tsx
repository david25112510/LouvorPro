"use client";

import { useEffect, useMemo, useState } from "react";
import { LogoSymbol } from "@/components/brand/Logo";
import { bibleFontScale } from "@/lib/bible";
import {
  aspectRatio,
  chromaColor,
  defaultOutputConfig,
  normalizeOutputConfig,
  PHRASE_FONT_TIERS,
} from "@/lib/outputs";
import { phraseSizeTier } from "@/lib/phraseKey";
import {
  countdownRemainingSec,
  formatCountdown,
  isLoadableMediaRef,
} from "@/lib/service-plan";
import {
  effectiveSafeInsets,
  lowerThirdBox,
  streamBarCss,
  streamSafePreset,
  streamViewModel,
  type StreamViewModel,
} from "@/lib/stream";
import { PlanMediaLayer } from "@/components/projection/PlanMediaLayer";
import {
  backgroundCss,
  builtinThemeAt,
  normalizeResolvedTheme,
  themeFontStack,
} from "@/lib/theme-studio";
import type {
  OutputConfig,
  ProjectionState,
  ResolvedTheme,
  StreamSettings,
} from "@/lib/types";

/**
 * Saída de transmissão profissional (Fase 13, decisão D22).
 *
 * Renderiza SOMENTE o modelo isolado de lib/stream.ts
 * (`streamViewModel`): mensagem do palco, histórico, erro técnico e
 * controles não existem aqui. Emergência/tela preta/ocultar limpam a
 * live; o fundo segue o modo (lower-third chaveado sobre o vídeo,
 * tela cheia/versículo/espera com o tema).
 *
 * Desempenho leve por padrão: sem pulso, partículas, névoa ou feixes
 * — só fundo do tema (gradiente/cor/mídia), texto e a animação suave
 * configurada. O relógio/contagem contam por timestamp nesta janela,
 * então reconectar restaura o número certo sem depender do operador.
 *
 * `preview` é só do painel do operador: fundo de vídeo de exemplo
 * gerado pelo app (sem mídia externa) atrás do lower-third chaveado e
 * guias de área segura da plataforma. Nada disso vai para a saída
 * real que o OBS/vMix captura.
 */
export function StreamStage({
  state,
  output,
  compact = false,
  preview = false,
}: {
  state: ProjectionState;
  output?: OutputConfig;
  compact?: boolean;
  /** Prévia do operador: fundo de exemplo + guias (nunca na live). */
  preview?: boolean;
}) {
  const config = normalizeOutputConfig(
    "stream",
    output ?? state.outputs?.stream ?? defaultOutputConfig("stream"),
  );
  const theme = useMemo(
    () =>
      normalizeResolvedTheme(state.theme, { allowMediaDataUrl: true }) ??
      builtinThemeAt(state.themeIndex),
    [state.theme, state.themeIndex],
  );
  const view = streamViewModel(state, config.background);
  const settings = view.settings;
  const ratio = aspectRatio(config);
  const page = view.scene.pageBackground;
  const keyed = page !== "theme" && page !== "black";
  const outerBackground =
    page === "black"
      ? "#000000"
      : page === "theme"
        ? "#000000"
        : (chromaColor(page) ?? "transparent");

  const boxStyle: React.CSSProperties = {
    width: ratio ? `min(100%, ${(ratio * 100).toFixed(4)}cqh)` : "100%",
    height: ratio ? `min(100%, ${(100 / ratio).toFixed(4)}cqw)` : "100%",
    transform: `translate(-50%, -50%)${config.mirror ? " scaleX(-1)" : ""}`,
    containerType: "size",
    background: preview && keyed ? undefined : outerBackground,
  };

  return (
    <div
      className="stage-font relative h-full w-full overflow-hidden text-white"
      style={{
        background: preview && keyed ? "#111827" : outerBackground,
        containerType: "size",
        fontFamily: themeFontStack(settings.fontFamily),
        color: settings.textColor,
      }}
      data-output-role="stream"
      data-stream-mode={settings.mode}
      data-stream-scene={view.scene.kind}
    >
      <div className="absolute top-1/2 left-1/2 overflow-hidden" style={boxStyle}>
        {preview && keyed && <PreviewScene scene={settings.previewScene} />}
        {page === "theme" && <ThemeBackground theme={theme} paused={view.animationsPaused} />}
        <StreamContent view={view} config={config} compact={compact} />
        {preview && settings.showSafeGuides && (
          <SafeGuides settings={settings} config={config} />
        )}
        {preview && (
          <span className="absolute right-2 bottom-2 z-20 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold tracking-wide text-white/80 uppercase">
            Prévia da live
          </span>
        )}
      </div>
    </div>
  );
}

/** Fundo do tema em tela cheia: gradiente/cor/mídia, sem decoração pesada. */
function ThemeBackground({
  theme,
  paused,
}: {
  theme: ResolvedTheme;
  paused: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const mediaKind =
    theme.background.kind === "image" || theme.background.kind === "video"
      ? theme.background.kind
      : null;
  const mediaSrc = mediaKind
    ? (theme.background.mediaDataUrl ?? theme.background.mediaRef ?? null)
    : null;
  const showMedia = Boolean(mediaSrc) && failedSrc !== mediaSrc;
  return (
    <div className="absolute inset-0" aria-hidden>
      <div className="absolute inset-0" style={{ background: backgroundCss(theme) }} />
      {showMedia && mediaKind === "image" && mediaSrc && (
        // eslint-disable-next-line @next/next/no-img-element -- mídia local/URL do tema, sem otimização do Next
        <img
          decoding="async"
          src={mediaSrc}
          alt=""
          onError={() => setFailedSrc(mediaSrc)}
          className="absolute inset-0 h-full w-full"
          style={{ objectFit: theme.background.fit }}
        />
      )}
      {showMedia && mediaKind === "video" && mediaSrc && (
        <video
          key={mediaSrc}
          src={mediaSrc}
          autoPlay={!paused}
          muted
          loop
          playsInline
          preload="auto"
          onError={() => setFailedSrc(mediaSrc)}
          className="absolute inset-0 h-full w-full"
          style={{ objectFit: theme.background.fit }}
        />
      )}
      {theme.background.overlay > 0 && (
        <div
          className="absolute inset-0 bg-black"
          style={{ opacity: theme.background.overlay }}
        />
      )}
      {theme.vignette > 0 && (
        <div
          className="absolute inset-0"
          style={{
            background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${(0.62 * theme.vignette).toFixed(3)}) 100%)`,
          }}
        />
      )}
    </div>
  );
}

/**
 * Fundo de vídeo de exemplo da prévia, gerado só com CSS do app:
 * palco com feixes, claro, escuro ou grade — para julgar legibilidade
 * e posição do lower-third sem mídia externa.
 */
function PreviewScene({ scene }: { scene: StreamSettings["previewScene"] }) {
  const background =
    scene === "claro"
      ? "linear-gradient(160deg, #e8e4d8 0%, #cfd8dc 55%, #9fb3bd 100%)"
      : scene === "escuro"
        ? "linear-gradient(160deg, #1b2432 0%, #0d1320 60%, #05080f 100%)"
        : scene === "grade"
          ? "repeating-conic-gradient(#3a4356 0% 25%, #232b3a 0% 50%) 0 0 / 48px 48px"
          : "radial-gradient(ellipse at 50% 115%, rgba(253,230,138,.35) 0%, transparent 55%), linear-gradient(115deg, transparent 42%, rgba(147,197,253,.28) 50%, transparent 58%), linear-gradient(245deg, transparent 42%, rgba(253,230,138,.22) 50%, transparent 58%), radial-gradient(ellipse at 30% 30%, rgba(56,189,248,.35) 0%, transparent 55%), linear-gradient(180deg, #16233a 0%, #0a1120 70%, #05080f 100%)";
  return (
    <div className="absolute inset-0" style={{ background }} aria-hidden>
      {scene === "palco" && (
        <>
          <div
            className="absolute bottom-0 left-1/2 h-[46%] w-[34%] -translate-x-1/2 rounded-t-full bg-black/45 blur-[2px]"
          />
          <div className="absolute bottom-0 left-[16%] h-[34%] w-[20%] rounded-t-full bg-black/35 blur-[2px]" />
          <div className="absolute right-[16%] bottom-0 h-[34%] w-[20%] rounded-t-full bg-black/35 blur-[2px]" />
        </>
      )}
    </div>
  );
}

/** Guias de área segura da plataforma — somente na prévia do operador. */
function SafeGuides({
  settings,
  config,
}: {
  settings: StreamSettings;
  config: OutputConfig;
}) {
  const insets = effectiveSafeInsets({
    preset: settings.safePreset,
    safeMarginXPercent: config.safeMarginXPercent,
    safeMarginYPercent: config.safeMarginYPercent,
  });
  const preset = streamSafePreset(settings.safePreset);
  const shade = "rgba(239, 68, 68, 0.18)";
  return (
    <div className="pointer-events-none absolute inset-0 z-10" aria-hidden>
      <div className="absolute top-0 right-0 left-0" style={{ height: `${insets.top}%`, background: shade }} />
      <div className="absolute right-0 bottom-0 left-0" style={{ height: `${insets.bottom}%`, background: shade }} />
      <div
        className="absolute left-0"
        style={{ top: `${insets.top}%`, bottom: `${insets.bottom}%`, width: `${insets.left}%`, background: shade }}
      />
      <div
        className="absolute right-0"
        style={{ top: `${insets.top}%`, bottom: `${insets.bottom}%`, width: `${insets.right}%`, background: shade }}
      />
      <div
        className="absolute border-2 border-dashed border-emerald-300/90"
        style={{
          top: `${insets.top}%`,
          bottom: `${insets.bottom}%`,
          left: `${insets.left}%`,
          right: `${insets.right}%`,
        }}
      />
      <span className="absolute top-2 left-2 rounded bg-black/65 px-2 py-0.5 text-[10px] font-bold text-emerald-200">
        Área segura · {preset.label} (guia só da prévia)
      </span>
    </div>
  );
}

function animationClass(view: StreamViewModel): string {
  if (view.animationsPaused || view.settings.animation === "none") return "";
  return `stream-anim-${view.settings.animation}`;
}

function animationStyle(view: StreamViewModel): React.CSSProperties | undefined {
  if (view.animationsPaused || view.settings.animation === "none") return undefined;
  return { animationDuration: `${view.settings.animationMs}ms` };
}

/** Sombra de legibilidade sobre vídeo, pela força configurada. */
function textShadow(settings: StreamSettings): string {
  const strength = settings.shadowStrength;
  if (strength <= 0) return "none";
  return `0 2px ${(18 * strength).toFixed(1)}px rgba(0,0,0,${(0.9 * strength).toFixed(3)}), 0 0 ${(4 * strength).toFixed(1)}px rgba(0,0,0,${(0.9 * strength).toFixed(3)})`;
}

function StreamContent({
  view,
  config,
  compact,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
}) {
  const { settings, scene } = view;
  const now = useNow(
    scene.kind === "waiting" ||
      scene.kind === "notice" ||
      view.planItem?.kind === "countdown" ||
      view.planItem?.kind === "clock",
  );

  if (scene.kind === "clean") {
    return <span className="sr-only">Transmissão sem conteúdo</span>;
  }

  if (scene.kind === "waiting" || scene.kind === "logo") {
    return (
      <WaitingScreen view={view} config={config} compact={compact} now={now} />
    );
  }

  if (scene.kind === "notice") {
    const body = (
      <NoticeBody view={view} compact={compact} now={now} />
    );
    if (settings.noticeStyle === "fullscreen") {
      return (
        <FullscreenShell view={view} config={config}>
          {body}
        </FullscreenShell>
      );
    }
    return <BarShell view={view}>{body}</BarShell>;
  }

  if (scene.kind === "lower-third") {
    return (
      <BarShell view={view}>
        <LowerThirdBody view={view} config={config} compact={compact} now={now} />
      </BarShell>
    );
  }

  // Tela cheia (letra + tema) ou versículo em destaque.
  return (
    <FullscreenShell view={view} config={config}>
      {scene.kind === "verse" && view.bible ? (
        <BibleBody view={view} config={config} compact={compact} large />
      ) : (
        <FullscreenBody view={view} config={config} compact={compact} now={now} />
      )}
    </FullscreenShell>
  );
}

/** Relógio/contagem locais: tick só quando a cena precisa. */
function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
}

/** Faixa ancorada do lower-third/aviso sobre o vídeo. */
function BarShell({
  view,
  children,
}: {
  view: StreamViewModel;
  children: React.ReactNode;
}) {
  const { settings } = view;
  const box = lowerThirdBox(settings);
  const border =
    settings.borderEnabled && settings.borderWidthPx > 0
      ? `${settings.borderWidthPx}px solid ${settings.borderColor}`
      : undefined;
  return (
    <div
      className="absolute z-10 flex"
      style={{
        left: `${box.leftPercent}%`,
        top: `${box.topPercent}%`,
        width: `${box.widthPercent}%`,
        minHeight: `${box.minHeightPercent}%`,
        alignItems: "center",
      }}
    >
      <div
        key={`${view.scene.kind}-${view.phraseKey}-${settings.mode}`}
        className={`w-full px-[3cqw] py-[2cqh] ${animationClass(view)}`}
        style={{
          ...animationStyle(view),
          background: streamBarCss(settings),
          border,
          borderRadius: settings.cornerRadiusPx,
          boxShadow:
            settings.shadowStrength > 0
              ? `0 10px ${(36 * settings.shadowStrength).toFixed(0)}px rgba(0,0,0,${(0.45 * settings.shadowStrength).toFixed(3)})`
              : undefined,
          textAlign: settings.align,
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Conteúdo centrado em tela cheia, dentro da área segura da saída. */
function FullscreenShell({
  view,
  config,
  children,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  children: React.ReactNode;
}) {
  const { settings } = view;
  const alignItems =
    settings.align === "left"
      ? "flex-start"
      : settings.align === "right"
        ? "flex-end"
        : "center";
  return (
    <div
      className="absolute z-10 flex flex-col items-center justify-center"
      style={{
        top: `${config.safeMarginYPercent}%`,
        bottom: `${config.safeMarginYPercent}%`,
        left: `${config.safeMarginXPercent}%`,
        right: `${config.safeMarginXPercent}%`,
        alignItems,
        textAlign: settings.align,
      }}
    >
      <div
        key={`${view.scene.kind}-${view.phraseKey}-${settings.mode}`}
        className={`max-w-full px-[4cqw] ${animationClass(view)}`}
        style={animationStyle(view)}
      >
        {children}
      </div>
    </div>
  );
}

function phraseFontSize(input: {
  phrase: string;
  settings: StreamSettings;
  config: OutputConfig;
  compact: boolean;
  /** 1 = tela cheia; menor = faixa do lower-third. */
  factor: number;
}): string {
  const tier = PHRASE_FONT_TIERS[phraseSizeTier(input.phrase)];
  const scale =
    input.settings.fontScale * input.config.fontScale * input.factor;
  const min = compactMin(tier.min, input.compact);
  return `min(calc(clamp(${min}px, ${tier.widthPercent}cqw, ${tier.max}px) * ${scale}), calc(${15 * scale}cqh))`;
}

function compactMin(min: number, compact: boolean): number {
  return compact ? Math.max(10, Math.round(min * 0.45)) : min;
}

function CreditsLine({
  view,
  compact,
  large = false,
}: {
  view: StreamViewModel;
  compact: boolean;
  large?: boolean;
}) {
  if (!view.creditsLine) return null;
  const { settings } = view;
  return (
    <p
      className={`font-bold tracking-[0.22em] uppercase ${compact ? "mb-1" : "mb-[1.6cqh]"}`}
      style={{
        color: settings.accentColor,
        fontSize: `calc(clamp(${compact ? 8 : 11}px, ${large ? 1.9 : 1.5}cqw, ${large ? 26 : 20}px) * ${settings.fontScale})`,
        textShadow: textShadow(settings),
      }}
    >
      {view.creditsLine}
      {view.section ? ` · ${view.section}` : ""}
    </p>
  );
}

function PhraseText({
  view,
  config,
  compact,
  factor,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  factor: number;
}) {
  const { settings } = view;
  return (
    <>
      <p
        className="leading-[1.16] font-extrabold tracking-wide [overflow-wrap:anywhere]"
        style={{
          fontSize: phraseFontSize({
            phrase: view.phrase,
            settings,
            config,
            compact,
            factor,
          }),
          fontWeight: settings.fontWeight,
          textTransform: settings.uppercase ? "uppercase" : "none",
          color: settings.textColor,
          textShadow: textShadow(settings),
        }}
      >
        {view.phrase}
      </p>
      {config.showNextPhrase && view.nextPhrase && (
        <p
          className={`font-semibold tracking-[0.12em] [overflow-wrap:anywhere] ${compact ? "mt-1" : "mt-[2cqh]"}`}
          style={{
            fontSize: `calc(clamp(${compact ? 9 : 13}px, 1.8cqw, 24px) * ${settings.fontScale * config.fontScale})`,
            textTransform: settings.uppercase ? "uppercase" : "none",
            color: settings.textColor,
            opacity: 0.55,
            textShadow: textShadow(settings),
          }}
        >
          {view.nextPhrase}
        </p>
      )}
    </>
  );
}

function LowerThirdBody({
  view,
  config,
  compact,
  now,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  now: number;
}) {
  if (view.bible) {
    return <BibleBody view={view} config={config} compact={compact} />;
  }
  if (view.planItem) {
    return <PlanBody view={view} config={config} compact={compact} now={now} factor={0.62} />;
  }
  if (!view.phrase) {
    return <span className="sr-only">Transmissão aguardando conteúdo</span>;
  }
  return (
    <>
      <CreditsLine view={view} compact={compact} />
      <PhraseText view={view} config={config} compact={compact} factor={0.62} />
    </>
  );
}

function FullscreenBody({
  view,
  config,
  compact,
  now,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  now: number;
}) {
  if (view.bible) {
    return <BibleBody view={view} config={config} compact={compact} large />;
  }
  if (view.planItem) {
    return <PlanBody view={view} config={config} compact={compact} now={now} factor={1} />;
  }
  if (!view.phrase) {
    return <span className="sr-only">Transmissão aguardando conteúdo</span>;
  }
  return (
    <>
      <CreditsLine view={view} compact={compact} large />
      <PhraseText view={view} config={config} compact={compact} factor={1} />
    </>
  );
}

/**
 * Versículo na transmissão: texto, referência (interruptor do
 * operador) e crédito da licença SEMPRE visível — é exigência da
 * licença da Bíblia Livre e das traduções importadas.
 */
function BibleBody({
  view,
  config,
  compact,
  large = false,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  large?: boolean;
}) {
  const bible = view.bible;
  if (!bible) return null;
  const { settings } = view;
  const page = bible.pages[bible.pageIndex] ?? [];
  const chars = page.reduce((sum, verse) => sum + verse.text.length, 0);
  const adaptive = bibleFontScale(chars);
  const scale = settings.fontScale * config.fontScale * (large ? 1 : 0.72);
  return (
    <div>
      <p
        className="leading-snug font-bold"
        style={{
          fontSize: `min(calc(clamp(${compact ? 12 : 24}px, ${large ? 5 : 3.6}cqw, ${large ? 68 : 46}px) * ${scale * adaptive}), calc(${large ? 15 : 11}cqh * ${scale * adaptive}))`,
          color: settings.textColor,
          textShadow: textShadow(settings),
        }}
      >
        {page.map((verse) => (
          <span key={verse.number}>
            {verse.number > 0 && (
              <sup
                className="mr-1 align-super text-[0.45em] font-extrabold"
                style={{ color: settings.accentColor }}
              >
                {verse.number}
              </sup>
            )}
            {verse.text}{" "}
          </span>
        ))}
      </p>
      {view.bibleReference && (
        <p
          className={`font-black tracking-wide uppercase ${compact ? "mt-1" : "mt-[2.5cqh]"}`}
          style={{
            fontSize: `calc(clamp(${compact ? 10 : 15}px, ${large ? 2.6 : 1.9}cqw, ${large ? 34 : 24}px) * ${settings.fontScale})`,
            color: settings.accentColor,
            textShadow: textShadow(settings),
          }}
        >
          {view.bibleReference}
          <span className="ml-2 font-semibold normal-case opacity-80">
            {bible.version}
          </span>
        </p>
      )}
      <p
        className="mt-1 opacity-70"
        style={{
          fontSize: `calc(clamp(${compact ? 7 : 9}px, 1cqw, 13px) * ${settings.fontScale})`,
          color: settings.textColor,
        }}
      >
        {bible.credit}
      </p>
    </div>
  );
}

/**
 * Item do plano na transmissão, sem controles nem texto técnico:
 * aviso/contagem/relógio como conteúdo; mídia só imagem/vídeo mudo
 * (sem player); referência que não carrega mostra só o título.
 */
function PlanBody({
  view,
  config,
  compact,
  now,
  factor,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  now: number;
  factor: number;
}) {
  const plan = view.planItem;
  const { settings } = view;
  const [mediaFailed, setMediaFailed] = useState(false);
  if (!plan) return null;

  const title = (
    <p
      className={`font-bold tracking-[0.24em] uppercase ${compact ? "mb-1" : "mb-[1.6cqh]"}`}
      style={{
        color: settings.accentColor,
        fontSize: `calc(clamp(${compact ? 8 : 12}px, 1.7cqw, 22px) * ${settings.fontScale})`,
        textShadow: textShadow(settings),
      }}
    >
      {plan.title}
    </p>
  );

  if (plan.kind === "countdown" || plan.kind === "clock") {
    const value =
      plan.kind === "countdown"
        ? formatCountdown(
            plan.countdownEndsAt
              ? countdownRemainingSec(plan.countdownEndsAt, now)
              : (plan.countdownSec ?? 0),
          )
        : new Date(now).toLocaleTimeString("pt-BR", {
            hour: "2-digit",
            minute: "2-digit",
          });
    return (
      <div role="timer" aria-label={`${plan.title}: ${value}`}>
        {title}
        <p
          className="leading-none font-black tabular-nums"
          style={{
            fontSize: `min(calc(clamp(${compact ? 24 : 56}px, ${13 * factor}cqw, ${190 * factor}px) * ${settings.fontScale * config.fontScale}), calc(${32 * factor}cqh))`,
            color: settings.textColor,
            textShadow: textShadow(settings),
          }}
        >
          {value}
        </p>
        {plan.body && (
          <p
            className={compact ? "mt-1" : "mt-[2cqh]"}
            style={{
              fontSize: `calc(clamp(${compact ? 10 : 15}px, 2cqw, 26px) * ${settings.fontScale})`,
              color: settings.textColor,
              textShadow: textShadow(settings),
            }}
          >
            {plan.body}
          </p>
        )}
      </div>
    );
  }

  // D33 (+ movimento): mídia da biblioteca local chega resolvida
  // (mediaDataUrl) neste computador; URL segue como antes. Imagem
  // fixa/em movimento e vídeo em loop, sem controles, mudo por
  // padrão (som só se o item pedir); Pausar animações mostra o
  // quadro parado. Sem arquivo aqui, cai para título/texto — nunca
  // referência técnica na live.
  const mediaSrc =
    plan.kind === "image" || plan.kind === "video"
      ? (plan.mediaDataUrl ??
        (isLoadableMediaRef(plan.mediaRef) ? plan.mediaRef : undefined))
      : undefined;
  if (mediaSrc && !mediaFailed) {
    return (
      <div
        className="mx-auto w-full"
        style={{ background: plan.mediaBackground ?? "transparent" }}
      >
        <PlanMediaLayer
          plan={plan}
          src={mediaSrc}
          animationsPaused={view.animationsPaused}
          frozen={view.frozen}
          performance={view.performance}
          className="relative block h-[70cqh] w-full"
          onError={() => setMediaFailed(true)}
        />
        {plan.body && (
          <p
            className="mt-2 font-bold"
            style={{
              color: settings.textColor,
              textShadow: textShadow(settings),
            }}
          >
            {plan.body}
          </p>
        )}
      </div>
    );
  }

  // Texto/aviso/personalizado/áudio/mídia indisponível: título + texto,
  // nunca referência de arquivo nem mensagem técnica na live.
  return (
    <div>
      {plan.body ? title : null}
      <p
        className="leading-[1.16] font-extrabold tracking-wide [overflow-wrap:anywhere]"
        style={{
          fontSize: phraseFontSize({
            phrase: plan.body || plan.title,
            settings,
            config,
            compact,
            factor,
          }),
          fontWeight: settings.fontWeight,
          textTransform: settings.uppercase ? "uppercase" : "none",
          color: settings.textColor,
          textShadow: textShadow(settings),
        }}
      >
        {plan.body || plan.title}
      </p>
    </div>
  );
}

function NoticeBody({
  view,
  compact,
  now,
}: {
  view: StreamViewModel;
  compact: boolean;
  now: number;
}) {
  const { settings } = view;
  const remaining = view.countdownEndsAt
    ? countdownRemainingSec(view.countdownEndsAt, now)
    : null;
  return (
    <div role="status" aria-label={settings.noticeTitle || "Aviso da live"}>
      {settings.noticeTitle && (
        <p
          className={`font-bold tracking-[0.24em] uppercase ${compact ? "mb-1" : "mb-[1.6cqh]"}`}
          style={{
            color: settings.accentColor,
            fontSize: `calc(clamp(${compact ? 8 : 12}px, 1.8cqw, 24px) * ${settings.fontScale})`,
            textShadow: textShadow(settings),
          }}
        >
          {settings.noticeTitle}
        </p>
      )}
      {settings.noticeMessage && (
        <p
          className="leading-snug font-extrabold [overflow-wrap:anywhere]"
          style={{
            fontSize: `calc(clamp(${compact ? 14 : 26}px, 3.6cqw, 52px) * ${settings.fontScale})`,
            color: settings.textColor,
            textShadow: textShadow(settings),
          }}
        >
          {settings.noticeMessage}
        </p>
      )}
      {remaining !== null && (
        <p
          className={`leading-none font-black tabular-nums ${compact ? "mt-1" : "mt-[2.5cqh]"}`}
          style={{
            fontSize: `calc(clamp(${compact ? 20 : 44}px, 7cqw, 104px) * ${settings.fontScale})`,
            color: settings.textColor,
            textShadow: textShadow(settings),
          }}
          role="timer"
          aria-label={`Contagem: ${formatCountdown(remaining)}`}
        >
          {formatCountdown(remaining)}
        </p>
      )}
    </div>
  );
}

/**
 * Tela de espera da live (e cena logo): logo da igreja, título,
 * mensagem, relógio e contagem para o início — tudo por timestamp,
 * restaurado na reconexão. Versículo do dia entra discreto quando
 * configurado, como na tela de logo do telão.
 */
function WaitingScreen({
  view,
  config,
  compact,
  now,
}: {
  view: StreamViewModel;
  config: OutputConfig;
  compact: boolean;
  now: number;
}) {
  const { settings } = view;
  const isWaiting = view.scene.kind === "waiting";
  const remaining = view.countdownEndsAt
    ? countdownRemainingSec(view.countdownEndsAt, now)
    : null;
  const clock = new Date(now).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (
    <div
      className="absolute z-10 flex flex-col items-center justify-center text-center"
      style={{
        top: `${config.safeMarginYPercent}%`,
        bottom: `${config.safeMarginYPercent}%`,
        left: `${config.safeMarginXPercent}%`,
        right: `${config.safeMarginXPercent}%`,
      }}
    >
      <div
        key={`espera-${settings.mode}`}
        className={`flex max-w-full flex-col items-center px-[4cqw] ${animationClass(view)}`}
        style={animationStyle(view)}
        role="img"
        aria-label={isWaiting ? settings.waitingTitle || "Tela de espera da live" : "Logo da igreja"}
      >
        {view.churchLogoDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- data URL local do operador, sem otimização do Next
          <img
            decoding="async"
            src={view.churchLogoDataUrl}
            alt=""
            className={compact ? "max-h-20 max-w-[60%] object-contain" : "max-h-[38cqh] max-w-[60cqw] object-contain"}
          />
        ) : (
          <div className="flex flex-col items-center gap-2">
            <LogoSymbol variant="mono-branca" className={compact ? "h-12 w-12" : "h-28 w-28"} />
            <span
              className="font-black tracking-wide"
              style={{ fontSize: `calc(clamp(${compact ? 16 : 30}px, 4.4cqw, 60px) * ${settings.fontScale})` }}
            >
              Louvor<span style={{ color: settings.accentColor }}>Pro</span>
            </span>
          </div>
        )}
        {isWaiting && settings.waitingTitle && (
          <p
            className={`font-black tracking-wide uppercase ${compact ? "mt-2" : "mt-[3.5cqh]"}`}
            style={{
              fontSize: `calc(clamp(${compact ? 14 : 26}px, 3.8cqw, 54px) * ${settings.fontScale})`,
              color: settings.textColor,
              textShadow: textShadow(settings),
            }}
          >
            {settings.waitingTitle}
          </p>
        )}
        {isWaiting && settings.waitingMessage && (
          <p
            className={compact ? "mt-1" : "mt-[1.6cqh]"}
            style={{
              fontSize: `calc(clamp(${compact ? 11 : 17}px, 2.4cqw, 32px) * ${settings.fontScale})`,
              color: settings.textColor,
              opacity: 0.85,
              textShadow: textShadow(settings),
            }}
          >
            {settings.waitingMessage}
          </p>
        )}
        {isWaiting && (remaining !== null || settings.showWaitingClock) && (
          <p
            className={`leading-none font-black tabular-nums ${compact ? "mt-2" : "mt-[3.5cqh]"}`}
            style={{
              fontSize: `calc(clamp(${compact ? 22 : 48}px, 8cqw, 120px) * ${settings.fontScale})`,
              color: settings.textColor,
              textShadow: textShadow(settings),
            }}
            role="timer"
            aria-label={
              remaining !== null
                ? `Começamos em ${formatCountdown(remaining)}`
                : `Agora são ${clock}`
            }
          >
            {remaining !== null ? formatCountdown(remaining) : clock}
          </p>
        )}
        {isWaiting && remaining !== null && settings.showWaitingClock && (
          <p
            className={compact ? "mt-1" : "mt-[1.6cqh]"}
            style={{
              fontSize: `calc(clamp(${compact ? 10 : 14}px, 1.9cqw, 24px) * ${settings.fontScale})`,
              color: settings.textColor,
              opacity: 0.7,
            }}
          >
            {clock}
          </p>
        )}
        {view.verseOfDay && (
          <div className={compact ? "mt-2" : "mt-[4cqh]"}>
            <p
              className="mx-auto max-w-4xl leading-snug font-semibold"
              style={{
                fontSize: `calc(clamp(${compact ? 10 : 16}px, 2.3cqw, 32px) * ${settings.fontScale})`,
                color: settings.textColor,
                textShadow: textShadow(settings),
              }}
            >
              {view.verseOfDay.text}
            </p>
            <p
              className="mt-1 font-black tracking-wide uppercase"
              style={{
                fontSize: `calc(clamp(${compact ? 9 : 13}px, 1.7cqw, 22px) * ${settings.fontScale})`,
                color: settings.accentColor,
              }}
            >
              {view.verseOfDay.label}
              <span className="ml-2 font-semibold normal-case opacity-60">
                {view.verseOfDay.version}
              </span>
            </p>
            <p className="mt-0.5 text-[10px] opacity-70">{view.verseOfDay.credit}</p>
          </div>
        )}
      </div>
    </div>
  );
}
