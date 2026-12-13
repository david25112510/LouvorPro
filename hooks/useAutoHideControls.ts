"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Controles da projeção nesta tela esmaecem sozinhos após 3 s e voltam
 * ao mover o mouse ou tocar (redesign do telão aprovado em 12/12/2026).
 */
export function useAutoHideControls(active: boolean) {
  const [visible, setVisible] = useState(true);
  const timer = useRef<number | null>(null);

  const wake = useCallback(() => {
    setVisible(true);
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setVisible(false), 3000);
  }, []);

  const show = useCallback(() => setVisible(true), []);

  useEffect(() => {
    if (!active) return;
    timer.current = window.setTimeout(() => setVisible(false), 3000);
    return () => {
      if (timer.current) window.clearTimeout(timer.current);
    };
  }, [active]);

  return { visible, wake, show };
}
