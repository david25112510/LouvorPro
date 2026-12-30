"use client";

import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { ThemePicker } from "@/components/themes/ThemePicker";
import { lazyPanel } from "@/components/LazyPanel";
import { Alert, Button, Card, CardTitle, Input } from "@/components/ui";
import { validatePixKey } from "@/lib/pix-event";
import type { BeatState } from "@/hooks/useBeat";
import { validateChurchLogoFile } from "@/lib/operator";
import type { ThemeMediaMap } from "@/lib/repository";
import { builtinThemeIndex, isBuiltinThemeId } from "@/lib/theme-studio";
import type { Settings } from "@/lib/types";
const ThemeStudio = lazyPanel(
  () => import("@/components/themes/ThemeStudio").then((m) => ({ default: m.ThemeStudio })),
  "o estúdio de temas",
);
const AudioPanel = lazyPanel(
  () => import("./AudioPanel").then((m) => ({ default: m.AudioPanel })),
  "o painel de áudio",
);
import { ShortcutEditor } from "./ShortcutEditor";
import { DESKTOP_GLOBAL_SHORTCUTS } from "@/lib/desktop";
import {
  globalShortcutsEnabled,
  isDesktop,
  setGlobalShortcutsEnabled,
} from "@/lib/platform/desktop";

/**
 * Ajustes do operador (Fase 4): tema/ritmo da letra, áudio reativo
 * (Fase 9, AudioPanel), logo da igreja (upload local validado) e atalhos.
 * Tema/ritmo/transição são da prévia — no modo prévia só vão ao telão
 * no "Enviar ao vivo"; no direto, na hora.
 */
export function OperatorSettings({
  settings,
  setSettings,
  beatFlash,
  emergency,
  beat,
  referenceBpm,
  bpmFromSong,
  songTitle,
  effectiveBeatsPerBar,
  beatsFromSong,
  autoAdvanceProgress,
  churchLogo,
  onLogoChange,
  themeMedia,
  onThemeMediaChange,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  beatFlash: boolean;
  emergency: boolean;
  beat: BeatState;
  referenceBpm: number;
  bpmFromSong: boolean;
  songTitle: string | null;
  effectiveBeatsPerBar: number;
  beatsFromSong: boolean;
  autoAdvanceProgress: { bars: number; target: number } | null;
  churchLogo: string | null;
  onLogoChange: (dataUrl: string | null) => boolean;
  themeMedia: ThemeMediaMap;
  onThemeMediaChange: () => void;
}) {
  const [studioOpen, setStudioOpen] = useState(false);
  const [globalShortcuts, setGlobalShortcuts] = useState<boolean | null>(
    null,
  );
  // Só depois de montar: no servidor não há janela para detectar a
  // casca desktop (evita divergência de hidratação).
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- detecção da casca desktop só existe no cliente
    setDesktop(isDesktop());
  }, []);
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

        <AudioPanel
          settings={settings}
          setSettings={setSettings}
          beat={beat}
          beatFlash={beatFlash}
          emergency={emergency}
          referenceBpm={referenceBpm}
          bpmFromSong={bpmFromSong}
          songTitle={songTitle}
          effectiveBeatsPerBar={effectiveBeatsPerBar}
          beatsFromSong={beatsFromSong}
          autoAdvanceProgress={autoAdvanceProgress}
        />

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
                loading="lazy"
                decoding="async"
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

      {desktop && (
        <Card className="lg:col-span-2">
          <CardTitle className="mb-2">
            Atalhos globais do aplicativo Windows
          </CardTitle>
          <p className="mb-3 text-sm leading-relaxed text-texto-suave">
            Opcional e desligado por padrão: quando ligado, estas
            combinações funcionam mesmo com outra janela em foco (a
            apresentação do pastor, por exemplo) — e deixam de valer
            para os outros programas enquanto o LouvorPro estiver
            aberto. Não conflitam com os atalhos do operador abaixo.
          </p>
          <ul className="mb-3 list-disc pl-5 text-sm text-texto-suave">
            {DESKTOP_GLOBAL_SHORTCUTS.map((shortcut) => (
              <li key={shortcut.accelerator}>{shortcut.label}</li>
            ))}
          </ul>
          <Button
            onClick={() => {
              const next = !(globalShortcuts ?? globalShortcutsEnabled());
              setGlobalShortcutsEnabled(next);
              setGlobalShortcuts(next);
            }}
          >
            {(globalShortcuts ?? globalShortcutsEnabled())
              ? "Desligar atalhos globais"
              : "Ligar atalhos globais"}
          </Button>
        </Card>
      )}

      <Card className="lg:col-span-2">
        <CardTitle className="mb-2">Igreja / Pix da oferta</CardTitle>
        <p className="mb-3 text-sm leading-relaxed text-texto-suave">
          Chave Pix usada pelo item “Oferta / campanha” do plano do
          culto. O QR é gerado neste computador, sem enviar nada para
          fora — quem escaneia paga pelo próprio banco. Confira a
          chave com a tesouraria antes do culto.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Input
            label="Chave Pix da igreja"
            value={settings.church?.pixKey ?? ""}
            placeholder="CPF/CNPJ, e-mail, telefone ou aleatória"
            hint={
              settings.church?.pixKey
                ? validatePixKey(settings.church.pixKey).ok
                  ? `Chave reconhecida (${validatePixKey(settings.church.pixKey).kind}).`
                  : undefined
                : undefined
            }
            error={
              settings.church?.pixKey &&
              !validatePixKey(settings.church.pixKey).ok
                ? validatePixKey(settings.church.pixKey).error
                : null
            }
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                church: {
                  ...current.church,
                  pixKey: event.target.value || undefined,
                },
              }))
            }
          />
          <Input
            label="Nome do recebedor"
            value={settings.church?.pixName ?? ""}
            placeholder="Ex.: Igreja Templo da Glória"
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                church: {
                  ...current.church,
                  pixName: event.target.value || undefined,
                },
              }))
            }
          />
          <Input
            label="Cidade"
            value={settings.church?.pixCity ?? ""}
            placeholder="Ex.: Contagem"
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                church: {
                  ...current.church,
                  pixCity: event.target.value || undefined,
                },
              }))
            }
          />
        </div>
      </Card>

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
