"use client";

import { useEffect } from "react";
import { Logo } from "@/components/brand/Logo";
import { Button, ErrorState } from "@/components/ui";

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
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col items-center justify-center gap-8 px-4 py-10 text-texto">
      <Logo />
      <ErrorState
        className="w-full"
        title="Algo tropeçou por aqui"
        description="O LouvorPro encontrou um erro inesperado. Suas músicas e o setlist continuam salvos neste navegador — tente de novo para voltar ao operador. Se o problema repetir, feche e abra a página."
        action={
          <>
            <Button variant="primary" onClick={reset}>
              Tentar de novo
            </Button>
            <Button onClick={() => window.location.reload()}>
              Recarregar a página
            </Button>
          </>
        }
      />
    </main>
  );
}
