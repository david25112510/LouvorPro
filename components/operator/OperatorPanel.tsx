"use client";

import type { Dispatch, SetStateAction } from "react";
import { BiblePanel } from "@/components/bible/BiblePanel";
import { Stage } from "@/components/Stage";
import { btn, btnPrimary, btnSmall } from "@/components/ui/styles";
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
        <div className="aspect-video overflow-hidden rounded-2xl border border-white/15 shadow-2xl">
          <Stage state={projectionState} pulse={stagePulse} compact />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" className={btn} onClick={prev}>
            ← Anterior
          </button>
          <button type="button" className={btnPrimary} onClick={next}>
            Próxima frase →
          </button>
          <button type="button" className={btn} onClick={openProjection}>
            Abrir projeção
          </button>
          <button
            type="button"
            className={btn}
            onClick={onProjectInPage}
          >
            Projetar nesta tela
          </button>
          <button
            type="button"
            className={emergency ? btnPrimary : btn}
            onClick={onToggleEmergency}
          >
            Emergência (E)
          </button>
        </div>
        <p className="mt-3 text-sm text-white/50">
          Atalhos: <strong>espaço</strong> avança · <strong>←</strong> volta ·{" "}
          <strong>T</strong> troca o tema · <strong>E</strong> tela de emergência ·{" "}
          <strong>B</strong> busca na Bíblia.
          Arraste a janela de projeção para o projetor/TV e clique nela para tela
          cheia.
        </p>

        <div className="mt-6 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="mb-3 text-lg font-bold">Tema e ritmo da letra</h2>
          <div className="flex flex-wrap gap-2">
            {THEMES.map((theme, index) => (
              <button
                key={theme.name}
                type="button"
                onClick={() =>
                  setSettings((s) => ({ ...s, themeIndex: index }))
                }
                className={
                  settings.themeIndex === index ? btnPrimary : btnSmall
                }
              >
                {theme.name}
              </button>
            ))}
          </div>
          <label className="mt-4 flex items-center gap-3 font-semibold">
            Velocidade da letra
            <input
              type="range"
              min={180}
              max={900}
              step={20}
              value={settings.wordMs}
              onChange={(event) =>
                setSettings((s) => ({ ...s, wordMs: Number(event.target.value) }))
              }
              className="w-44 accent-amber-500"
            />
            <span className="text-white/60">
              {settings.wordMs <= 300
                ? "rápida"
                : settings.wordMs >= 650
                  ? "lenta"
                  : "normal"}
            </span>
          </label>
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-5">
          <h2 className="mb-3 flex items-center gap-3 text-lg font-bold">
            Fundo pulsando
            <span
              aria-hidden
              className={`inline-block h-3.5 w-3.5 rounded-full transition ${
                beatFlash && !emergency ? "scale-150 bg-amber-400" : "bg-white/20"
              }`}
            />
          </h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ["off", "Desligado"],
                ["demo", "Batida demo"],
                ["mic", "Microfone"],
              ] as [PulseMode, string][]
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() =>
                  setSettings((s) => ({ ...s, pulseMode: value }))
                }
                className={settings.pulseMode === value ? btnPrimary : btnSmall}
              >
                {label}
              </button>
            ))}
          </div>
          {settings.pulseMode === "demo" && (
            <label className="mt-4 flex items-center gap-3 font-semibold">
              BPM
              <input
                type="range"
                min={60}
                max={160}
                step={1}
                value={settings.bpm}
                onChange={(event) =>
                  setSettings((s) => ({ ...s, bpm: Number(event.target.value) }))
                }
                className="w-44 accent-amber-500"
              />
              <span className="text-white/60">{settings.bpm} BPM</span>
            </label>
          )}
          {settings.pulseMode === "mic" && (
            <>
              <label className="mt-4 flex items-center gap-3 font-semibold">
                Sensibilidade do bumbo
                <input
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
                  className="w-44 accent-amber-500"
                />
                <span className="text-white/60">
                  {micActive ? "ouvindo…" : "aguardando microfone"}
                </span>
              </label>
              {micError && <p className="mt-2 text-red-300">{micError}</p>}
            </>
          )}
        </div>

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

      <div className="rounded-2xl border border-white/10 bg-white/5 p-5">
        <h2 className="text-lg font-bold">
          {currentSong ? currentSong.title : "Nenhuma música"}
        </h2>
        <p className="mb-4 text-sm text-white/50">
          {queue.length > 0
            ? `Música ${queue.findIndex((s) => s.id === currentSong?.id) + 1} de ${queue.length} no setlist · tema ${themeAt(settings.themeIndex).name}`
            : "Cadastre uma música na aba Músicas."}
        </p>
        <div className="mb-4 flex flex-wrap gap-2">
          {queue.map((song) => (
            <button
              key={song.id}
              type="button"
              onClick={() => goTo(song.id, 0)}
              className={song.id === currentSong?.id ? btnPrimary : btnSmall}
            >
              {song.title}
            </button>
          ))}
        </div>
        <ol className="max-h-[55vh] space-y-1.5 overflow-y-auto pr-1">
          {currentSong?.phrases.map((phrase, index) => (
            <li key={phrase.id}>
              <button
                type="button"
                onClick={() => goTo(currentSong.id, index)}
                className={`w-full rounded-xl px-4 py-2.5 text-left transition ${
                  index === safePhraseIndex
                    ? "bg-amber-500 font-bold text-amber-950"
                    : "bg-white/5 text-white/85 hover:bg-white/10"
                }`}
              >
                {phrase.section && (
                  <span className="mr-2 text-xs font-bold tracking-wider uppercase opacity-60">
                    {phrase.section}
                  </span>
                )}
                {phrase.text}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
