"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card } from "@/components/ui";
import { Logo } from "@/components/brand/Logo";

/**
 * Página do link de confirmação de e-mail / troca de e-mail
 * (Fase 16). O token vem na URL, é consumido uma única vez pela
 * API e sai da barra de endereço assim que a página abre.
 */
export default function ConfirmarEmailPage() {
  const router = useRouter();
  const [state, setState] = useState<"carregando" | "ok" | "erro">("carregando");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get("token");
    window.history.replaceState(null, "", "/conta/confirmar");
    if (!token) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- link sem token: estado final da página
      setState("erro");
      setMessage(
        "Este link está incompleto. Entre na conta e peça um novo link de confirmação no painel da conta.",
      );
      return;
    }
    void (async () => {
      try {
        const response = await fetch("/api/auth/confirmar", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        const data = (await response.json().catch(() => null)) as {
          ok?: boolean;
          email?: string;
          error?: string;
        } | null;
        if (!response.ok || !data?.ok) {
          setState("erro");
          setMessage(data?.error ?? "Não foi possível confirmar agora. Tente de novo.");
          return;
        }
        setState("ok");
        setMessage(
          data.email
            ? `E-mail confirmado: o login da conta agora é ${data.email}.`
            : "E-mail confirmado. Sua conta está completa.",
        );
      } catch {
        setState("erro");
        setMessage("Sem conexão com o servidor. Abra o link de novo quando a internet voltar.");
      }
    })();
  }, []);

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-10 text-texto">
      <Logo tagline="Confirmação de e-mail" />
      <Card className="mt-6 px-5 py-5">
        {state === "carregando" && (
          <p className="text-sm text-texto-secundario">Confirmando seu e-mail…</p>
        )}
        {state === "ok" && <Alert tone="sucesso">{message}</Alert>}
        {state === "erro" && <Alert tone="perigo">{message}</Alert>}
        <div className="mt-4">
          <Button variant="primary" onClick={() => router.push("/")}>
            Ir para o LouvorPro
          </Button>
        </div>
      </Card>
    </main>
  );
}
