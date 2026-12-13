"use client";

import { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ThemePicker } from "@/components/themes/ThemePicker";
import { ThemeStudio } from "@/components/themes/ThemeStudio";
import { Alert, Button, Card, CardTitle, Tooltip } from "@/components/ui";
import { validateChurchLogoFile } from "@/lib/operator";
import type { ThemeMediaMap } from "@/lib/repository";
import { builtinThemeIndex, isBuiltinThemeId } from "@/lib/theme-studio";
import type { PulseMode, Settings } from "@/lib/types";
import { ShortcutEditor } from "./ShortcutEditor";

/**
 * Ajustes do operador (Fase 4): tema/ritmo da letra, fundo pulsando com
 * nível de áudio, logo da igreja (upload local validado) e atalhos.
 * Tema/ritmo/transição são da prévia — no modo prévia só vão ao telão
 * no "Enviar ao vivo"; no direto, na hora.
 */
export function OperatorSettings({
  settings,
  setSettings,
  beatFlash,
  emergency,
  micActive,
  micError,
  audioLevel,
  churchLogo,
  onLogoChange,
  themeMedia,
  onThemeMediaChange,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  beatFlash: boolean;
  emergency: boolean;
  micActive: boolean;
  micError: string | null;
  audioLevel: number;
  churchLogo: string | null;
  onLogoChange: (dataUrl: string | null) => boolean;
  themeMedia: ThemeMediaMap;
  onThemeMediaChange: () => void;
}) {
  const [studioOpen, setStudioOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [logoNotice, setLogoNotice] = useState<string | null>(null);

  const handleLogoFile = (file: File | undefined) => {
    if (!file) return;
    const validation = validateChurchLogoFile(file);
    if (!validation.ok) {
      setLogoError(validation.error);
      setLogoNotice(null);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      const saved = onLogoChange(dataUrl);
      setLogoError(null);
      setLogoNotice(
        saved
          ? "Logo guardado neste navegador. Use o comando Logo para mostrar no telão."
          : "Logo carregado para esta sessão, mas não coube no armazenamento do navegador — ele some ao fechar.",
      );
    };
    reader.onerror = () => {
      setLogoError("Não consegui ler o arquivo do logo. Tente de novo.");
      setLogoNotice(null);
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <Card>
          <CardTitle className="mb-3">Tema e ritmo da letra</CardTitle>
          <ThemePicker
            label="Tema padrão do telão"
            value={settings.defaultThemeId}
            customThemes={settings.customThemes}
            hint="Música, culto e item do plano podem ter tema próprio — eles mandam sobre o padrão, nessa ordem: item, música, culto."
            onChange={(themeId) => {
              if (!themeId) return;
              setSettings((s) => ({
                ...s,
                defaultThemeId: themeId,
                themeIndex: isBuiltinThemeId(themeId)
                  ? builtinThemeIndex(themeId)
                  : s.themeIndex,
              }));
            }}
          />
          <Button
            className="mt-3"
            aria-expanded={studioOpen}
            onClick={() => setStudioOpen((open) => !open)}
          >
            {studioOpen ? "Fechar estúdio de temas" : "Abrir estúdio de temas"}
          </Button>
          <label
            htmlFor="velocidade-letra"
            className="mt-4 flex flex-wrap items-center gap-3 font-semibold"
          >
            Velocidade da letra
            <input
              id="velocidade-letra"
              type="range"
              min={180}
              max={900}
              step={20}
              value={settings.wordMs}
              onChange={(event) =>
                setSettings((s) => ({ ...s, wordMs: Number(event.target.value) }))
              }
              className="w-44 accent-dourado"
            />
            <span className="text-texto-suave">
              {settings.wordMs <= 300
                ? "rápida"
                : settings.wordMs >= 650
                  ? "lenta"
                  : "normal"}
            </span>
          </label>
        </Card>

        <Card>
          <CardTitle className="mb-3">
            Fundo pulsando
            <Tooltip text="Acende a cada batida detectada">
              <span
                role="img"
                aria-label={
                  beatFlash && !emergency
                    ? "Batida detectada agora"
                    : "Indicador de batida"
                }
                className={`inline-block h-3.5 w-3.5 rounded-full transition ${
                  beatFlash && !emergency
                    ? "scale-150 bg-dourado shadow-brilho"
                    : "bg-linha-forte"
                }`}
              />
            </Tooltip>
          </CardTitle>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["off", "Desligado"],
                ["demo", "Batida demo"],
                ["mic", "Microfone"],
              ] as [PulseMode, string][]
            ).map(([value, label]) => (
              <Button
                key={value}
                size="sm"
                variant={settings.pulseMode === value ? "primary" : "secondary"}
                aria-pressed={settings.pulseMode === value}
                onClick={() =>
                  setSettings((s) => ({ ...s, pulseMode: value }))
                }
              >
                {label}
              </Button>
            ))}
          </div>
          <div
            className="mt-4"
            role="meter"
            aria-label="Nível de áudio"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(audioLevel * 100)}
          >
            <div className="h-2.5 overflow-hidden rounded-pilula bg-superficie-fundo">
              <div
                className="h-full rounded-pilula bg-dourado transition-[width] duration-150"
                style={{ width: `${Math.round(audioLevel * 100)}%` }}
              />
            </div>
            <p className="mt-1 text-sm text-texto-suave">
              Nível de áudio: {Math.round(audioLevel * 100)}%
            </p>
          </div>
          {settings.pulseMode === "demo" && (
            <label
              htmlFor="bpm-demo"
              className="mt-4 flex flex-wrap items-center gap-3 font-semibold"
            >
              BPM
              <input
                id="bpm-demo"
                type="range"
                min={60}
                max={160}
                step={1}
                value={settings.bpm}
                onChange={(event) =>
                  setSettings((s) => ({ ...s, bpm: Number(event.target.value) }))
                }
                className="w-44 accent-dourado"
              />
              <span className="text-texto-suave">{settings.bpm} BPM</span>
            </label>
          )}
          {settings.pulseMode === "mic" && (
            <>
              <label
                htmlFor="sensibilidade-bumbo"
                className="mt-4 flex flex-wrap items-center gap-3 font-semibold"
              >
                Sensibilidade do bumbo
                <input
                  id="sensibilidade-bumbo"
                  type="range"
                  min={0.5}
                  max={2}
                  step={0.1}
                  value={settings.sensitivity}
                  onChange={(event) =>
                    setSettings((s) => ({
                      ...s,
                      sensitivity: Number(event.target.value),
                    }))
                  }
                  className="w-44 accent-dourado"
                />
                <span className="text-texto-suave">
                  {micActive ? "ouvindo…" : "aguardando microfone"}
                </span>
              </label>
              {micError && (
                <p role="alert" className="mt-2 text-perigo-texto">
                  {micError}
                </p>
              )}
            </>
          )}
        </Card>

        <Card>
          <CardTitle className="mb-2">Logo da igreja</CardTitle>
          <p className="mb-4 text-sm leading-relaxed text-texto-suave">
            PNG, JPG, WebP ou SVG de até 1,5 MB, guardado só neste
            navegador (não vai para a nuvem nem para o backup). Sem logo,
            o comando Logo mostra a identidade do LouvorPro numa tela
            calma.
          </p>
          {churchLogo && (
            <div className="mb-4 flex items-center gap-4 rounded-campo bg-superficie-fundo p-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- data URL local */}
              <img
                src={churchLogo}
                alt="Logo da igreja guardado"
                className="max-h-16 max-w-40 object-contain"
              />
              <span className="text-sm font-semibold text-texto-secundario">
                Logo guardado neste navegador
              </span>
            </div>
          )}
          {logoError && (
            <Alert tone="perigo" className="mb-4" onDismiss={() => setLogoError(null)}>
              {logoError}
            </Alert>
          )}
          {logoNotice && (
            <Alert tone="sucesso" className="mb-4" onDismiss={() => setLogoNotice(null)}>
              {logoNotice}
            </Alert>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            className="sr-only"
            aria-label="Enviar logo da igreja"
            onChange={(event) => {
              handleLogoFile(event.target.files?.[0]);
              event.target.value = "";
            }}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => fileRef.current?.click()}>
              {churchLogo ? "Trocar logo" : "Enviar logo"}
            </Button>
            {churchLogo && (
              <Button
                variant="ghost"
                onClick={() => {
                  onLogoChange(null);
                  setLogoError(null);
                  setLogoNotice("Logo removido deste navegador.");
                }}
              >
                Remover logo
              </Button>
            )}
          </div>
        </Card>
      </div>

      <ShortcutEditor
        shortcuts={settings.shortcuts}
        onChange={(shortcuts) =>
          setSettings((s) => ({ ...s, shortcuts }))
        }
      />

      {studioOpen && (
        <Card className="lg:col-span-2">
          <ThemeStudio
            settings={settings}
            setSettings={setSettings}
            themeMedia={themeMedia}
            onThemeMediaChange={onThemeMediaChange}
          />
        </Card>
      )}
    </div>
  );
}
