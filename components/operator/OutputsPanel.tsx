"use client";

import { useState, type Dispatch, type SetStateAction } from "react";
import { Button, Card, CardTitle, Input, Select, StatusBadge } from "@/components/ui";
import {
  OUTPUT_CONNECTION_LABELS,
  OUTPUT_DESCRIPTIONS,
  OUTPUT_LABELS,
  OUTPUT_ROLES,
  outputNeedsAttention,
  parseScreenDetails,
  withOutputConfig,
  type OutputConnection,
  type ScreenInfo,
} from "@/lib/outputs";
import {
  detectDesktopScreens,
  isDesktop,
} from "@/lib/platform/desktop";
import type {
  OutputAlign,
  OutputAspect,
  OutputBackground,
  OutputRole,
  OutputVerticalAlign,
  Settings,
} from "@/lib/types";

interface ScreenDetailsWindow {
  getScreenDetails?: () => Promise<unknown>;
}

/**
 * Saídas de projeção (Fase 7): telão, retorno do palco, transmissão e
 * celular — status de cada uma (ack/heartbeat/`bye`), abrir/reabrir
 * num clique, configuração salva por saída (proporção, área segura,
 * escala de fonte, alinhamento, espelho, próxima frase, fundo da
 * transmissão) e detecção de telas quando o navegador permite.
 *
 * Só apresentação: abrir janela e acompanhar o handle é do LouvorApp;
 * a configuração mora em Settings.outputs (backup/nuvem tolerantes).
 */
export function OutputsPanel({
  settings,
  setSettings,
  outputConnections,
  onOpenOutput,
  onCloseOutput,
  onProjectInPage,
  onForgetGeometry,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  outputConnections: Record<OutputRole, OutputConnection>;
  onOpenOutput: (role: OutputRole, screen?: ScreenInfo) => void;
  onCloseOutput: (role: OutputRole) => void;
  onProjectInPage: () => void;
  onForgetGeometry: (role: OutputRole) => void;
}) {
  const [screens, setScreens] = useState<ScreenInfo[] | null>(null);
  const [screenNotice, setScreenNotice] = useState<string | null>(null);

  const patch = (role: OutputRole, changes: Parameters<typeof withOutputConfig>[2]) =>
    setSettings((current) => ({
      ...current,
      outputs: withOutputConfig(current.outputs, role, changes),
    }));

  const detectScreens = async () => {
    // Aplicativo Windows (Fase 20): monitores nativos, sem permissão
    // de navegador. "Abrir telão nesta tela" posiciona + tela cheia.
    if (isDesktop()) {
      const found = await detectDesktopScreens();
      if (found && found.length > 0) {
        setScreens(found);
        setScreenNotice(
          found.length > 1
            ? `${found.length} monitores detectados. Abra o telão direto no monitor do projetor/TV — ele entra em tela cheia lá.`
            : "Só um monitor detectado neste computador. Conecte o projetor/TV e tente de novo.",
        );
        return;
      }
      setScreens(null);
      setScreenNotice(
        "Não consegui listar os monitores do aplicativo. Abra a saída e arraste a janela para o projetor/TV.",
      );
      return;
    }
    const candidate = window as unknown as ScreenDetailsWindow;
    if (typeof candidate.getScreenDetails !== "function") {
      setScreens(null);
      setScreenNotice(
        "Este navegador não oferece detecção de telas. Abra a saída e arraste a janela para o projetor/TV — a posição fica lembrada.",
      );
      return;
    }
    try {
      const details = await candidate.getScreenDetails();
      const found = parseScreenDetails(details);
      setScreens(found);
      setScreenNotice(
        found.length > 1
          ? `${found.length} telas detectadas. Abra o telão direto na tela do projetor/TV.`
          : "Só uma tela detectada neste computador. Conecte o projetor/TV e tente de novo.",
      );
    } catch {
      setScreens(null);
      setScreenNotice(
        "A permissão de telas foi negada ou expirou. Sem problema: abra a saída e arraste a janela para o projetor/TV — a posição fica lembrada.",
      );
    }
  };

  return (
    <Card as="section" aria-label="Saídas de projeção" className="mt-6">
      <CardTitle className="mb-1">Saídas de projeção</CardTitle>
      <p className="mb-4 text-sm leading-relaxed text-texto-suave">
        Cada saída é uma janela própria recebendo o mesmo conteúdo ao vivo,
        com apresentação adequada ao papel. Fechar ou recarregar uma saída
        não derruba as outras: ela reconecta sozinha ao reabrir, e a
        posição/tamanho da janela ficam lembrados neste computador. A
        transmissão tem painel próprio logo acima (modos, lower-third,
        áreas seguras); o celular como controle é o painel de controle
        remoto.
      </p>

      <div className="mb-5 flex flex-wrap items-center gap-3">
        <Button onClick={() => void detectScreens()}>Detectar telas</Button>
        <Button onClick={onProjectInPage}>Projetar nesta tela</Button>
        {screenNotice && (
          <p className="text-sm text-texto-secundario" role="status">
            {screenNotice}
          </p>
        )}
      </div>
      {screens && screens.length > 0 && (
        <ul className="mb-5 space-y-2">
          {screens.map((screen, index) => (
            <li
              key={`${screen.label}-${index}`}
              className="flex flex-wrap items-center gap-3 rounded-campo bg-superficie-fundo px-4 py-3 text-sm"
            >
              <span className="font-bold text-texto">
                {screen.label}
                {screen.isPrimary ? " (principal)" : ""}
                {screen.isInternal ? " · interna" : " · externa"}
              </span>
              <span className="text-texto-suave">
                {screen.width}×{screen.height}
              </span>
              <Button
                size="sm"
                className="ml-auto"
                onClick={() => onOpenOutput("main", screen)}
              >
                Abrir telão nesta tela
              </Button>
            </li>
          ))}
        </ul>
      )}

      <div className="grid gap-4 xl:grid-cols-2">
        {OUTPUT_ROLES.map((role) => {
          const config = settings.outputs[role];
          const status = outputConnections[role];
          const attention = outputNeedsAttention(status);
          return (
            <div
              key={role}
              className="rounded-cartao border border-linha bg-superficie-fundo p-4"
            >
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-black text-texto">{OUTPUT_LABELS[role]}</h3>
                <StatusBadge
                  tone={
                    status === "conectada"
                      ? "sucesso"
                      : attention
                        ? "alerta"
                        : "neutro"
                  }
                  pulsing={status === "conectada"}
                  label={OUTPUT_CONNECTION_LABELS[status]}
                />
                <span className="ml-auto flex gap-2">
                  {status === "conectada" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => onCloseOutput(role)}
                    >
                      Fechar
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant={attention ? "primary" : "secondary"}
                    onClick={() => onOpenOutput(role)}
                  >
                    {status === "conectada"
                      ? "Focar janela"
                      : attention
                        ? "Reabrir saída"
                        : "Abrir saída"}
                  </Button>
                </span>
              </div>
              <p className="mt-1 text-sm text-texto-suave">
                {OUTPUT_DESCRIPTIONS[role]}
              </p>
              {attention && (
                <p className="mt-2 text-sm font-semibold text-alerta-texto" role="alert">
                  {status === "fechada"
                    ? "Esta saída foi fechada. Reabra com um clique — ela volta ao conteúdo atual sozinha."
                    : "Esta saída parou de responder. Se ela voltar, reconecta sozinha; ou reabra com um clique."}
                </p>
              )}

              <details className="mt-3">
                <summary className="cursor-pointer text-sm font-bold text-texto-secundario">
                  Configurar {OUTPUT_LABELS[role].toLowerCase()}
                </summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <Select
                    label="Proporção alvo"
                    value={config.aspect}
                    onChange={(event) =>
                      patch(role, { aspect: event.target.value as OutputAspect })
                    }
                  >
                    <option value="auto">Automática (preenche a janela)</option>
                    <option value="16:9">16:9 (TV/projetor comum)</option>
                    <option value="9:16">9:16 (vertical — Reels/TikTok)</option>
                    <option value="1:1">1:1 (quadrada)</option>
                    <option value="4:5">4:5 (feed vertical)</option>
                    <option value="4:3">4:3 (projetor antigo)</option>
                    <option value="21:9">21:9 (ultrawide)</option>
                    <option value="custom">Personalizada…</option>
                  </Select>
                  {role === "stream" && (
                    <Select
                      label="Fundo da transmissão"
                      value={config.background}
                      onChange={(event) =>
                        patch(role, {
                          background: event.target.value as OutputBackground,
                        })
                      }
                    >
                      <option value="transparent">Transparente (lower-third)</option>
                      <option value="chroma-green">Chroma verde</option>
                      <option value="chroma-magenta">Chroma magenta</option>
                      <option value="chroma-blue">Chroma azul</option>
                      <option value="theme">Tema do telão</option>
                    </Select>
                  )}
                  {config.aspect === "custom" && (
                    <>
                      <Input
                        label="Largura da proporção"
                        type="number"
                        min={1}
                        max={64}
                        value={config.customWidth}
                        onChange={(event) =>
                          patch(role, { customWidth: Number(event.target.value) })
                        }
                      />
                      <Input
                        label="Altura da proporção"
                        type="number"
                        min={1}
                        max={64}
                        value={config.customHeight}
                        onChange={(event) =>
                          patch(role, { customHeight: Number(event.target.value) })
                        }
                      />
                    </>
                  )}
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Área segura horizontal: {config.safeMarginXPercent}%
                    <input
                      type="range"
                      min={0}
                      max={25}
                      step={1}
                      value={config.safeMarginXPercent}
                      onChange={(event) =>
                        patch(role, {
                          safeMarginXPercent: Number(event.target.value),
                        })
                      }
                      className="accent-dourado"
                      aria-label={`Área segura horizontal de ${OUTPUT_LABELS[role]}`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Área segura vertical: {config.safeMarginYPercent}%
                    <input
                      type="range"
                      min={0}
                      max={25}
                      step={1}
                      value={config.safeMarginYPercent}
                      onChange={(event) =>
                        patch(role, {
                          safeMarginYPercent: Number(event.target.value),
                        })
                      }
                      className="accent-dourado"
                      aria-label={`Área segura vertical de ${OUTPUT_LABELS[role]}`}
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    Escala da fonte: {config.fontScale.toFixed(2).replace(".", ",")}×
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.05}
                      value={config.fontScale}
                      onChange={(event) =>
                        patch(role, { fontScale: Number(event.target.value) })
                      }
                      className="accent-dourado"
                      aria-label={`Escala da fonte de ${OUTPUT_LABELS[role]}`}
                    />
                  </label>
                  <Select
                    label="Alinhamento"
                    value={config.align}
                    onChange={(event) =>
                      patch(role, { align: event.target.value as OutputAlign })
                    }
                  >
                    <option value="left">Esquerda</option>
                    <option value="center">Centro</option>
                    <option value="right">Direita</option>
                  </Select>
                  <Select
                    label="Posição vertical"
                    value={config.verticalAlign}
                    onChange={(event) =>
                      patch(role, {
                        verticalAlign: event.target.value as OutputVerticalAlign,
                      })
                    }
                  >
                    <option value="top">Topo</option>
                    <option value="center">Centro</option>
                    <option value="bottom">Base (lower-third)</option>
                  </Select>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={config.showNextPhrase}
                      onChange={(event) =>
                        patch(role, { showNextPhrase: event.target.checked })
                      }
                      className="h-4 w-4 accent-dourado"
                    />
                    Mostrar próxima frase
                  </label>
                  <label className="flex items-center gap-2 text-sm font-semibold">
                    <input
                      type="checkbox"
                      checked={config.mirror}
                      onChange={(event) =>
                        patch(role, { mirror: event.target.checked })
                      }
                      className="h-4 w-4 accent-dourado"
                    />
                    Espelhar (teleprompter)
                  </label>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-3"
                  onClick={() => onForgetGeometry(role)}
                >
                  Esquecer posição lembrada da janela
                </Button>
              </details>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-sm text-texto-suave">
        Tela cheia: clique na janela da saída (o navegador exige o gesto
        nela). Se o navegador bloquear a janela, permita pop-ups para este
        site ou use “Projetar nesta tela”.
      </p>
    </Card>
  );
}
