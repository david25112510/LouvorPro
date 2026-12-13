"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { StreamStage } from "@/components/projection/StreamStage";
import {
  Button,
  Card,
  CardTitle,
  Input,
  Select,
  StatusBadge,
} from "@/components/ui";
import {
  OUTPUT_CONNECTION_LABELS,
  withOutputConfig,
  type OutputConnection,
} from "@/lib/outputs";
import { countdownRemainingSec, formatCountdown } from "@/lib/service-plan";
import {
  effectiveSafeInsets,
  lowerThirdInvadesSafeArea,
  STREAM_MODE_DESCRIPTIONS,
  STREAM_MODE_LABELS,
  STREAM_MODES,
  STREAM_SAFE_PRESETS,
  streamSafePreset,
  withStreamSettings,
} from "@/lib/stream";
import type {
  OutputAlign,
  OutputAspect,
  OutputBackground,
  ProjectionState,
  Settings,
  StreamAnchor,
  StreamAnimation,
  StreamBarBackground,
  StreamMode,
  StreamNoticeStyle,
  StreamPreviewScene,
  StreamSafePreset,
  ThemeFontFamily,
} from "@/lib/types";

/**
 * Transmissão no painel do operador (Fase 13, decisão D22): alternar
 * o modo da live num toque (sem afetar telão/retorno), prévia
 * simulando a live com fundo de vídeo de exemplo gerado pelo app e
 * guias de área segura da plataforma, contagem da live e a
 * configuração completa do lower-third/aviso/espera.
 *
 * A captura no OBS Studio/vMix é da janela /projecao/transmissao
 * (guia passo a passo no USER_GUIDE) — sem plugin nem serviço pago.
 * Guias e fundo de exemplo existem SÓ nesta prévia.
 */
export function StreamPanel({
  settings,
  setSettings,
  liveState,
  churchLogo,
  streamConnection,
  onOpenStream,
  countdownEndsAt,
  onCountdown,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  liveState: ProjectionState;
  churchLogo: string | null;
  streamConnection: OutputConnection;
  onOpenStream: () => void;
  countdownEndsAt: number | null;
  onCountdown: (endsAt: number | null) => void;
}) {
  const config = settings.stream;
  const output = settings.outputs.stream;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!countdownEndsAt) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [countdownEndsAt]);

  const patch = (changes: Parameters<typeof withStreamSettings>[1]) =>
    setSettings((current) => ({
      ...current,
      stream: withStreamSettings(current.stream, changes),
    }));
  const patchOutput = (
    changes: Parameters<typeof withOutputConfig>[2],
  ) =>
    setSettings((current) => ({
      ...current,
      outputs: withOutputConfig(current.outputs, "stream", changes),
    }));

  const previewState: ProjectionState = {
    ...liveState,
    outputs: settings.outputs,
    churchLogoDataUrl: churchLogo ?? liveState.churchLogoDataUrl,
    stream: {
      settings: config,
      countdownEndsAt: countdownEndsAt ?? undefined,
      credits: liveState.stream?.credits,
    },
  };
  const preset = streamSafePreset(config.safePreset);
  const insets = effectiveSafeInsets({
    preset: config.safePreset,
    safeMarginXPercent: output.safeMarginXPercent,
    safeMarginYPercent: output.safeMarginYPercent,
  });
  const invades =
    config.mode === "lower-third" &&
    lowerThirdInvadesSafeArea(config, insets);
  const remaining = countdownEndsAt
    ? countdownRemainingSec(countdownEndsAt, now)
    : null;
  const previewAspect =
    output.aspect === "9:16"
      ? "9 / 16"
      : output.aspect === "1:1"
        ? "1 / 1"
        : output.aspect === "4:5"
          ? "4 / 5"
          : output.aspect === "4:3"
            ? "4 / 3"
            : output.aspect === "21:9"
              ? "21 / 9"
              : output.aspect === "custom"
                ? `${output.customWidth} / ${output.customHeight}`
                : "16 / 9";
  const vertical =
    output.aspect === "9:16" || output.aspect === "4:5";

  return (
    <Card as="section" aria-label="Transmissão e streaming" className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <CardTitle className="mb-0">Transmissão (live)</CardTitle>
        <StatusBadge
          tone={streamConnection === "conectada" ? "sucesso" : "neutro"}
          pulsing={streamConnection === "conectada"}
          label={OUTPUT_CONNECTION_LABELS[streamConnection]}
        />
        <Button size="sm" className="ml-auto" onClick={onOpenStream}>
          {streamConnection === "conectada"
            ? "Focar janela da transmissão"
            : "Abrir transmissão"}
        </Button>
      </div>
      <p className="mt-2 mb-4 text-sm leading-relaxed text-texto-suave">
        A live tem apresentação própria, independente do telão e do
        retorno do palco: alternar o modo aqui vale na hora e não mexe
        nas outras saídas. Capture a janela{" "}
        <strong>/projecao/transmissao</strong> no OBS Studio ou vMix
        (passo a passo no guia do operador). Mensagem do palco,
        histórico e controles nunca aparecem na transmissão;
        emergência e tela preta limpam a live.
      </p>

      <div
        className="mb-2 flex flex-wrap gap-2"
        role="group"
        aria-label="Modo da transmissão"
      >
        {STREAM_MODES.map((mode) => (
          <Button
            key={mode}
            size="sm"
            variant={config.mode === mode ? "primary" : "secondary"}
            aria-pressed={config.mode === mode}
            onClick={() => patch({ mode: mode as StreamMode })}
          >
            {STREAM_MODE_LABELS[mode]}
          </Button>
        ))}
      </div>
      <p className="mb-4 text-sm text-texto-suave" role="status">
        {STREAM_MODE_DESCRIPTIONS[config.mode]}
      </p>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <div
            className={`relative mx-auto overflow-hidden rounded-cartao border border-linha-forte bg-black shadow-elevado ${
              vertical ? "max-w-[320px]" : "w-full"
            }`}
            style={{ aspectRatio: previewAspect }}
          >
            <StreamStage
              state={previewState}
              output={output}
              compact
              preview
            />
          </div>
          <p className="mt-2 text-sm text-texto-suave">
            Prévia simulando a live: fundo de vídeo de exemplo gerado
            pelo LouvorPro e guias de área segura aparecem só aqui —
            a janela capturada pelo OBS/vMix vai limpa.
            {liveState.emergency &&
              " Emergência ativa: a transmissão está limpa agora."}
          </p>
          {invades && (
            <p className="mt-2 text-sm font-semibold text-alerta-texto" role="alert">
              Atenção: a faixa invade a área coberta pela interface do{" "}
              {preset.label}. Suba a margem inferior, reduza a altura
              ou diminua a largura para a letra não ficar atrás dos
              botões/legenda da plataforma.
            </p>
          )}

          <div className="mt-4 rounded-cartao border border-linha bg-superficie-fundo p-4">
            <h3 className="font-black text-texto">Contagem da live</h3>
            <p className="mt-1 text-sm text-texto-suave">
              Vale para a tela de espera e o aviso. Conta por horário,
              então a janela da transmissão mostra o número certo
              mesmo se reconectar no meio.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <Input
                label="Minutos"
                type="number"
                min={1}
                max={120}
                value={config.countdownMinutes}
                onChange={(event) =>
                  patch({ countdownMinutes: Number(event.target.value) })
                }
                wrapperClassName="w-28"
              />
              {remaining === null ? (
                <Button
                  onClick={() =>
                    onCountdown(
                      Date.now() + config.countdownMinutes * 60_000,
                    )
                  }
                >
                  Iniciar contagem
                </Button>
              ) : (
                <>
                  <span
                    className="text-2xl font-black tabular-nums text-texto"
                    role="timer"
                    aria-label={`Contagem da live: ${formatCountdown(remaining)}`}
                  >
                    {formatCountdown(remaining)}
                  </span>
                  <Button variant="secondary" onClick={() => onCountdown(null)}>
                    Parar contagem
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <details open className="rounded-cartao border border-linha bg-superficie-fundo p-4">
            <summary className="cursor-pointer font-black text-texto">
              Faixa do lower-third
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Select
                label="Posição da faixa"
                value={config.anchor}
                onChange={(event) =>
                  patch({ anchor: event.target.value as StreamAnchor })
                }
              >
                <option value="bottom-center">Base, centro</option>
                <option value="bottom-left">Base, esquerda</option>
                <option value="bottom-right">Base, direita</option>
                <option value="top-center">Topo, centro</option>
                <option value="top-left">Topo, esquerda</option>
                <option value="top-right">Topo, direita</option>
              </Select>
              <Select
                label="Fundo da faixa"
                value={config.barBackground}
                onChange={(event) =>
                  patch({
                    barBackground: event.target.value as StreamBarBackground,
                  })
                }
              >
                <option value="solid">Sólido (cor + opacidade)</option>
                <option value="transparent">Transparente (só o texto)</option>
                <option value="chroma-green">Chroma verde</option>
                <option value="chroma-magenta">Chroma magenta</option>
                <option value="chroma-blue">Chroma azul</option>
              </Select>
              <Slider
                label={`Largura da faixa: ${Math.round(config.widthPercent)}%`}
                min={40}
                max={100}
                step={1}
                value={config.widthPercent}
                onChange={(value) => patch({ widthPercent: value })}
              />
              <Slider
                label={`Altura mínima: ${Math.round(config.heightPercent)}%`}
                min={8}
                max={45}
                step={1}
                value={config.heightPercent}
                onChange={(value) => patch({ heightPercent: value })}
              />
              <Slider
                label={`Margem horizontal: ${Math.round(config.marginXPercent)}%`}
                min={0}
                max={20}
                step={0.5}
                value={config.marginXPercent}
                onChange={(value) => patch({ marginXPercent: value })}
              />
              <Slider
                label={`Margem vertical: ${Math.round(config.marginYPercent)}%`}
                min={0}
                max={20}
                step={0.5}
                value={config.marginYPercent}
                onChange={(value) => patch({ marginYPercent: value })}
              />
              <ColorField
                label="Cor do fundo sólido"
                value={config.barColor}
                onChange={(value) => patch({ barColor: value })}
              />
              <Slider
                label={`Opacidade do fundo: ${Math.round(config.barOpacity * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={config.barOpacity}
                onChange={(value) => patch({ barOpacity: value })}
              />
              <label className="flex items-center gap-2 text-sm font-semibold">
                <input
                  type="checkbox"
                  checked={config.borderEnabled}
                  onChange={(event) =>
                    patch({ borderEnabled: event.target.checked })
                  }
                  className="h-4 w-4 accent-dourado"
                />
                Borda na faixa (legibilidade)
              </label>
              <ColorField
                label="Cor da borda"
                value={config.borderColor}
                onChange={(value) => patch({ borderColor: value })}
              />
              <Slider
                label={`Espessura da borda: ${config.borderWidthPx}px`}
                min={0}
                max={6}
                step={0.5}
                value={config.borderWidthPx}
                onChange={(value) => patch({ borderWidthPx: value })}
              />
              <Slider
                label={`Sombra do texto: ${Math.round(config.shadowStrength * 100)}%`}
                min={0}
                max={1}
                step={0.05}
                value={config.shadowStrength}
                onChange={(value) => patch({ shadowStrength: value })}
              />
              <Slider
                label={`Cantos arredondados: ${config.cornerRadiusPx}px`}
                min={0}
                max={48}
                step={2}
                value={config.cornerRadiusPx}
                onChange={(value) => patch({ cornerRadiusPx: value })}
              />
              <Select
                label="Animação de entrada"
                value={config.animation}
                onChange={(event) =>
                  patch({ animation: event.target.value as StreamAnimation })
                }
              >
                <option value="fade">Suave (fade)</option>
                <option value="slide-up">Subindo</option>
                <option value="slide-down">Descendo</option>
                <option value="none">Sem animação</option>
              </Select>
              <Slider
                label={`Duração da animação: ${config.animationMs}ms`}
                min={0}
                max={1200}
                step={50}
                value={config.animationMs}
                onChange={(value) => patch({ animationMs: value })}
              />
            </div>
          </details>

          <details className="rounded-cartao border border-linha bg-superficie-fundo p-4">
            <summary className="cursor-pointer font-black text-texto">
              Texto, fonte e créditos
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Select
                label="Fonte da transmissão"
                value={config.fontFamily}
                onChange={(event) =>
                  patch({
                    fontFamily: event.target.value as ThemeFontFamily,
                  })
                }
              >
                <option value="archivo">Archivo (do LouvorPro)</option>
                <option value="sistema">Do sistema</option>
                <option value="serifada">Serifada</option>
                <option value="mono">Monoespaçada</option>
              </Select>
              <Select
                label="Alinhamento do texto"
                value={config.align}
                onChange={(event) =>
                  patch({ align: event.target.value as OutputAlign })
                }
              >
                <option value="left">Esquerda</option>
                <option value="center">Centro</option>
                <option value="right">Direita</option>
              </Select>
              <Slider
                label={`Tamanho da fonte: ${config.fontScale.toFixed(2).replace(".", ",")}×`}
                min={0.5}
                max={2}
                step={0.05}
                value={config.fontScale}
                onChange={(value) => patch({ fontScale: value })}
              />
              <Slider
                label={`Peso da fonte: ${config.fontWeight}`}
                min={400}
                max={900}
                step={100}
                value={config.fontWeight}
                onChange={(value) => patch({ fontWeight: value })}
              />
              <ColorField
                label="Cor do texto"
                value={config.textColor}
                onChange={(value) => patch({ textColor: value })}
              />
              <ColorField
                label="Cor de destaque (título/referência)"
                value={config.accentColor}
                onChange={(value) => patch({ accentColor: value })}
              />
              <Toggle
                label="Letra em caixa alta"
                checked={config.uppercase}
                onChange={(checked) => patch({ uppercase: checked })}
              />
              <Toggle
                label="Mostrar nome da música"
                checked={config.showSongTitle}
                onChange={(checked) => patch({ showSongTitle: checked })}
              />
              <Toggle
                label="Mostrar compositores/CCLI cadastrados"
                checked={config.showComposers}
                onChange={(checked) => patch({ showComposers: checked })}
              />
              <Toggle
                label="Mostrar referência bíblica"
                checked={config.showBibleReference}
                onChange={(checked) =>
                  patch({ showBibleReference: checked })
                }
              />
            </div>
            <p className="mt-3 text-sm text-texto-suave">
              Créditos vêm do cadastro da música (compositores,
              artista, CCLI, direitos) — o LouvorPro nunca inventa
              autor. O crédito da licença da Bíblia aparece sempre
              junto ao versículo.
            </p>
          </details>

          <details className="rounded-cartao border border-linha bg-superficie-fundo p-4">
            <summary className="cursor-pointer font-black text-texto">
              Aviso e tela de espera
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Select
                label="Estilo do aviso"
                value={config.noticeStyle}
                onChange={(event) =>
                  patch({
                    noticeStyle: event.target.value as StreamNoticeStyle,
                  })
                }
              >
                <option value="overlay">Faixa sobre o vídeo</option>
                <option value="fullscreen">Tela cheia com o tema</option>
              </Select>
              <Toggle
                label="Relógio na tela de espera"
                checked={config.showWaitingClock}
                onChange={(checked) =>
                  patch({ showWaitingClock: checked })
                }
              />
              <Input
                label="Título do aviso"
                value={config.noticeTitle}
                maxLength={120}
                onChange={(event) =>
                  patch({ noticeTitle: event.target.value })
                }
              />
              <Input
                label="Texto do aviso"
                value={config.noticeMessage}
                maxLength={500}
                onChange={(event) =>
                  patch({ noticeMessage: event.target.value })
                }
              />
              <Input
                label="Título da espera (igreja/culto)"
                value={config.waitingTitle}
                maxLength={120}
                onChange={(event) =>
                  patch({ waitingTitle: event.target.value })
                }
              />
              <Input
                label="Texto da espera"
                value={config.waitingMessage}
                maxLength={500}
                onChange={(event) =>
                  patch({ waitingMessage: event.target.value })
                }
              />
            </div>
          </details>

          <details className="rounded-cartao border border-linha bg-superficie-fundo p-4">
            <summary className="cursor-pointer font-black text-texto">
              Proporção, fundo da página e áreas seguras
            </summary>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Select
                label="Proporção da transmissão"
                value={output.aspect}
                onChange={(event) =>
                  patchOutput({
                    aspect: event.target.value as OutputAspect,
                  })
                }
              >
                <option value="16:9">16:9 (YouTube/TV)</option>
                <option value="9:16">9:16 (Reels/TikTok/Shorts)</option>
                <option value="1:1">1:1 (quadrada)</option>
                <option value="4:5">4:5 (feed vertical)</option>
                <option value="4:3">4:3</option>
                <option value="21:9">21:9 (ultrawide)</option>
                <option value="auto">Automática (preenche a janela)</option>
                <option value="custom">Personalizada (em Saídas)</option>
              </Select>
              <Select
                label="Fundo da página (atrás da faixa)"
                value={output.background}
                onChange={(event) =>
                  patchOutput({
                    background: event.target.value as OutputBackground,
                  })
                }
              >
                <option value="transparent">Transparente</option>
                <option value="chroma-green">Chroma verde</option>
                <option value="chroma-magenta">Chroma magenta</option>
                <option value="chroma-blue">Chroma azul</option>
                <option value="theme">Tema do telão</option>
              </Select>
              <Select
                label="Guias de área segura (prévia)"
                value={config.safePreset}
                onChange={(event) =>
                  patch({
                    safePreset: event.target.value as StreamSafePreset,
                  })
                }
              >
                {STREAM_SAFE_PRESETS.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </Select>
              <Select
                label="Fundo de exemplo da prévia"
                value={config.previewScene}
                onChange={(event) =>
                  patch({
                    previewScene: event.target.value as StreamPreviewScene,
                  })
                }
              >
                <option value="palco">Palco com feixes</option>
                <option value="claro">Claro (teste de contraste)</option>
                <option value="escuro">Escuro</option>
                <option value="grade">Grade (ver transparência)</option>
              </Select>
              <Toggle
                label="Mostrar guias na prévia"
                checked={config.showSafeGuides}
                onChange={(checked) => patch({ showSafeGuides: checked })}
              />
            </div>
            <p className="mt-3 text-sm text-texto-suave">{preset.note}</p>
            <p className="mt-1 text-sm text-texto-suave">
              Fundo transparente de verdade depende do método de
              captura: no OBS, captura de navegador/janela comum
              entrega a página sobre preto ou sobre a cor escolhida —
              para recortar, use chroma (verde/magenta/azul) ou o
              fundo sólido da faixa. O guia do operador detalha cada
              caminho.
            </p>
          </details>
        </div>
      </div>
    </Card>
  );
}

function Slider({
  label,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        className="accent-dourado"
        aria-label={label}
      />
    </label>
  );
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm font-semibold">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-4 w-4 accent-dourado"
      />
      {label}
    </label>
  );
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-semibold">
      {label}
      <span className="flex items-center gap-2">
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-14 cursor-pointer rounded-campo border border-linha bg-superficie-fundo"
          aria-label={label}
        />
        <span className="font-mono text-xs text-texto-suave">{value}</span>
      </span>
    </label>
  );
}
