"use client";

import { useEffect } from "react";
import { LogoSymbol } from "@/components/brand/Logo";

/**
 * Rede de segurança das saídas de projeção: se algo quebrar na janela
 * do telão/palco/transmissão/celular, a congregação vê a tela calma
 * com a identidade — nunca um erro técnico. Tenta recuperar sozinha
 * (reset) depois de alguns segundos; o handshake restaura o estado.
 */
export default function ProjecaoError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("LouvorPro: erro na janela de projeção", error);
    const timer = window.setTimeout(reset, 4000);
    return () => window.clearTimeout(timer);
  }, [error, reset]);

  return (
    <main className="fixed inset-0 flex flex-col items-center justify-center gap-4 bg-noite text-texto">
      <LogoSymbol variant="mono-branca" className="h-28 w-28" />
      <p className="text-5xl font-black tracking-wide">
        Louvor<span className="text-dourado-luminoso">Pro</span>
      </p>
      <button
        type="button"
        onClick={reset}
        className="mt-4 rounded-pilula bg-superficie-alta px-4 py-2 text-sm font-semibold text-texto-secundario opacity-70 transition hover:opacity-100"
      >
        Reconectar projeção
      </button>
    </main>
  );
}
