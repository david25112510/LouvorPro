"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Input } from "@/components/ui";
import { Logo } from "@/components/brand/Logo";
import { CHURCH_ROLE_LABELS, type ChurchRole } from "@/lib/accounts";

/**
 * Página do link de convite para a equipe (Fase 16). Aceitar
 * exige estar logado na conta convidada; o código sai da barra
 * de endereço assim que a página abre e só vale uma vez.
 */
export default function ConvitePage() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("codigo");
    window.history.replaceState(null, "", "/convite");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- código lido da URL uma única vez
    if (value) setCode(value);
  }, []);

  const act = async (action: "aceitar" | "recusar") => {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/convites/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        churchName?: string;
        role?: ChurchRole;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error ?? "Não foi possível concluir agora. Tente de novo.");
        return;
      }
      setDone(
        action === "aceitar"
          ? `Você entrou para a equipe de ${data.churchName} como ${data.role ? CHURCH_ROLE_LABELS[data.role] : "membro"}. A biblioteca e o plano compartilhados aparecem no painel da conta.`
          : "Convite recusado. O código não vale mais.",
      );
    } catch {
      setError("Sem conexão com o servidor. Tente de novo quando a internet voltar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-10 text-texto">
      <Logo tagline="Convite para a equipe" />
      <Card className="mt-6 px-5 py-5">
        {done ? (
          <>
            <Alert tone="sucesso">{done}</Alert>
            <div className="mt-4">
              <Button variant="primary" onClick={() => router.push("/")}>
                Ir para o LouvorPro
              </Button>
            </div>
          </>
        ) : (
          <div className="grid gap-3">
            <p className="text-sm leading-relaxed text-texto-secundario">
              Você foi convidado para a equipe de uma igreja no LouvorPro.
              Entre na sua conta no painel principal e depois volte a esta
              página — ou cole o código do convite abaixo já logado.
            </p>
            <Input
              label="Código do convite"
              placeholder="ABCD-EFGH-JKMN"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="off"
            />
            {error && <Alert tone="perigo">{error}</Alert>}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                loading={busy}
                disabled={!code.trim()}
                onClick={() => void act("aceitar")}
              >
                Aceitar convite
              </Button>
              <Button disabled={!code.trim() || busy} onClick={() => void act("recusar")}>
                Recusar
              </Button>
              <Button onClick={() => router.push("/")}>
                Entrar na conta primeiro
              </Button>
            </div>
          </div>
        )}
      </Card>
    </main>
  );
}
