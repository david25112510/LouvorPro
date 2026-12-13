"use client";

import type { Dispatch, SetStateAction } from "react";
import { BiblePanel } from "@/components/bible/BiblePanel";
import { Stage } from "@/components/Stage";
import { Badge, Button, Card, CardTitle, Tooltip } from "@/components/ui";
import type { useBible } from "@/hooks/useBible";
import { THEMES, themeAt } from "@/lib/themes";
import type {
  ProjectionState,
  PulseMode,
  Settings,
  Song,
} from "@/lib/types";

export interface OperatorPanelProps {
  projectionState: ProjectionState;
  stagePulse: { strength: number; seq: number };
  beatFlash: boolean;
  emergency: boolean;
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  queue: Song[];
  currentSong: Song | null;
  safePhraseIndex: number;
  micActive: boolean;
  micError: string | null;
  bible: ReturnType<typeof useBible>;
  onPrev: () => void;
  onNext: () => void;
  onOpenProjection: () => void;
  onProjectInPage: () => void;
  onToggleEmergency: () => void;
  onGoTo: (songId: string, index: number) => void;
  onProjectBible: () => void;
}

/**
 * Painel do operador: prévia ao vivo, controles de avanço/projeção,
 * tema e ritmo da letra, fundo pulsando, Bíblia e lista de frases.
 * Só apresentação — estado e regras vivem nos hooks e no LouvorApp.
 */
export function OperatorPanel({
  projectionState,
  stagePulse,
  beatFlash,
  emergency,
  settings,
  setSettings,
  queue,
  currentSong,
  safePhraseIndex,
  micActive,
  micError,
  bible,
  onPrev,
  onNext,
  onOpenProjection,
  onProjectInPage,
  onToggleEmergency,
  onGoTo,
  onProjectBible,
}: OperatorPanelProps) {
  const prev = onPrev;
  const next = onNext;
  const openProjection = onOpenProjection;
  const goTo = onGoTo;
  return (
    <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div>
        <div className="relative aspect-video overflow-hidden rounded-cartao border border-linha-forte shadow-elevado">
          <Stage state={projectionState} pulse={stagePulse} compact />
          <span className="absolute top-3 left-3 z-10">
            {emergency ? (
              <Badge tone="perigo">Emergência no telão</Badge>
            ) : (
              <Badge tone="dourado">Prévia do telão</Badge>
            )}
          </span>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button onClick={prev}>← Anterior</Button>
          <Button variant="primary" size="lg" onClick={next}>
            Próxima frase →
          </Button>
          <Button onClick={openProjection}>Abrir projeção</Button>
          <Button onClick={onProjectInPage}>Projetar nesta tela</Button>
          <Button
            variant={emergency ? "danger" : "secondary"}
            aria-pressed={emergency}
            onClick={onToggleEmergency}
          >
            Emergência (E)
          </Button>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-texto-suave">
          Atalhos: <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">espaço</kbd>{" "}
          avança · <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">←</kbd>{" "}
          volta · <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">T</kbd>{" "}
          troca o tema · <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">E</kbd>{" "}
          tela de emergência · <kbd className="rounded-md border border-linha-forte bg-superficie-alta px-1.5 py-0.5 font-sans text-xs font-bold text-texto">B</kbd>{" "}
          busca na Bíblia. Arraste a janela de projeção para o projetor/TV e
          clique nela para tela cheia.
        </p>

        <Card className="mt-6">
          <CardTitle className="mb-3">Tema e ritmo da letra</CardTitle>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((theme, index) => (
              <Button
                key={theme.name}
                size="sm"
                variant={settings.themeIndex === index ? "primary" : "secondary"}
                aria-pressed={settings.themeIndex === index}
                onClick={() =>
                  setSettings((s) => ({ ...s, themeIndex: index }))
                }
              >
                {theme.name}
              </Button>
            ))}
          </div>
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

        <Card className="mt-4">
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

        <BiblePanel
          inputRef={bible.inputRef}
          passage={bible.passage}
          page={bible.page}
          pageCount={bible.pages.length}
          projecting={bible.projecting}
          history={bible.history}
          onSearch={bible.search}
          onProject={onProjectBible}
          onBackToSong={bible.stopProjecting}
          onShiftVerse={bible.shiftVerse}
          onPage={bible.setPage}
        />
      </div>

      <Card>
        <CardTitle>
          {currentSong ? currentSong.title : "Nenhuma música"}
        </CardTitle>
        <p className="mt-1 mb-4 text-sm text-texto-suave">
          {queue.length > 0
            ? `Música ${queue.findIndex((s) => s.id === currentSong?.id) + 1} de ${queue.length} no setlist · tema ${themeAt(settings.themeIndex).name}`
            : "Cadastre uma música na aba Músicas."}
        </p>
        <div className="mb-4 flex flex-wrap gap-2">
          {queue.map((song) => (
            <Button
              key={song.id}
              size="sm"
              variant={song.id === currentSong?.id ? "primary" : "secondary"}
              aria-pressed={song.id === currentSong?.id}
              onClick={() => goTo(song.id, 0)}
            >
              {song.title}
            </Button>
          ))}
        </div>
        <ol className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
          {currentSong?.phrases.map((phrase, index) => (
            <li key={phrase.id}>
              <button
                type="button"
                onClick={() => goTo(currentSong.id, index)}
                aria-current={index === safePhraseIndex || undefined}
                className={`w-full rounded-campo px-4 py-2.5 text-left transition duration-200 ease-suave ${
                  index === safePhraseIndex
                    ? "bg-dourado font-bold text-sobre-dourado shadow-brilho"
                    : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                }`}
              >
                {phrase.section && (
                  <span className="mr-2 text-xs font-bold tracking-wider uppercase opacity-70">
                    {phrase.section}
                  </span>
                )}
                {phrase.text}
              </button>
            </li>
          ))}
        </ol>
      </Card>
    </section>
  );
}
