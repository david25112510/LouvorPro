"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  resolvePerformanceTier,
  type DeviceSignals,
  type PerformanceMode,
  type ResolvedPerformance,
} from "@/lib/performance";
import {
  loadPerformanceMode,
  savePerformanceMode,
} from "@/lib/repository";

/**
 * Modo de desempenho deste computador (Fase 18): escolha guardada só
 * neste navegador + sinais baratos do aparelho para o automático.
 * O nível resolvido vai para o estado ao vivo (v11) e para a prévia
 * do operador, para os dois mostrarem o mesmo perfil.
 */
export function usePerformanceMode(): {
  mode: PerformanceMode;
  setMode: (mode: PerformanceMode) => void;
  resolved: ResolvedPerformance;
} {
  const [mode, setModeState] = useState<PerformanceMode>(() =>
    loadPerformanceMode(),
  );
  const [signals] = useState<DeviceSignals>(() => {
    if (typeof navigator === "undefined") return {};
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    return {
      hardwareConcurrency: nav.hardwareConcurrency,
      deviceMemoryGb: nav.deviceMemory,
      saveData: nav.connection?.saveData === true,
    };
  });

  const setMode = useCallback((next: PerformanceMode) => {
    setModeState(next);
    savePerformanceMode(next);
  }, []);

  // Outra aba do operador neste computador trocou o modo: acompanha.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === "louvorpro.performance-mode.v1") {
        setModeState(loadPerformanceMode());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const resolved = useMemo(
    () => resolvePerformanceTier(mode, signals),
    [mode, signals],
  );
  return { mode, setMode, resolved };
}
