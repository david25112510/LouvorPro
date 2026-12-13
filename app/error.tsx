"use client";

import { useEffect } from "react";

/**
 * Rede de segurança: se algo quebrar na renderização, o operador vê uma
 * tela compreensível com botão para tentar de novo — nunca uma tela
 * branca no meio do culto. Os dados locais não são apagados.
 */
export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("LouvorPro: erro inesperado", error);
  }, [error]);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center px-4 py-10 text-center text-white">
      <div className="text-6xl" aria-hidden>
        🙏
      </div>
      <h1 className="mt-4 text-3xl font-extrabold tracking-tight">
        Algo tropeçou por aqui
      </h1>
      <p className="mt-3 text-white/70">
        O LouvorPro encontrou um erro inesperado. Suas músicas e o setlist
        continuam salvos neste navegador — tente de novo para voltar ao
        operador. Se o problema repetir, feche e abra a página.
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button
          type="button"
          onClick={reset}
          className="rounded-full border border-amber-500 bg-amber-500 px-6 py-3 text-base font-bold text-amber-950 transition hover:bg-amber-400"
        >
          Tentar de novo
        </button>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="rounded-full border border-white/25 bg-white/10 px-5 py-3 text-base font-semibold text-white transition hover:bg-white/20"
        >
          Recarregar a página
        </button>
      </div>
    </main>
  );
}
