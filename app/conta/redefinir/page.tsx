"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, Button, Card, Input } from "@/components/ui";
import { Logo } from "@/components/brand/Logo";
import { checkPasswordPolicy } from "@/lib/accounts";

/**
 * Página do link de recuperação de senha (Fase 16): token de
 * uso único (1h) + senha nova na política atual. Ao redefinir,
 * todas as sessões são encerradas no servidor.
 */
export default function RedefinirSenhaPage() {
  const router = useRouter();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const value = new URLSearchParams(window.location.search).get("token");
    window.history.replaceState(null, "", "/conta/redefinir");
    // eslint-disable-next-line react-hooks/set-state-in-effect -- token lido da URL uma única vez
    setToken(value);
    if (!value) {
      setError("Este link está incompleto. Peça um novo link de recuperação na tela de entrada.");
    }
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    const policy = checkPasswordPolicy(password);
    if (!policy.ok) {
      setError(policy.error);
      return;
    }
    if (password !== confirmation) {
      setError("A confirmação não é igual à senha nova.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/auth/redefinir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !data?.ok) {
        setError(data?.error ?? "Não foi possível redefinir agora. Tente de novo.");
        return;
      }
      setDone(true);
    } catch {
      setError("Sem conexão com o servidor. Tente de novo quando a internet voltar.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-10 text-texto">
      <Logo tagline="Recuperação de senha" />
      <Card className="mt-6 px-5 py-5">
        {done ? (
          <>
            <Alert tone="sucesso">
              Senha redefinida. Todas as sessões abertas foram encerradas —
              entre com a senha nova.
            </Alert>
            <div className="mt-4">
              <Button variant="primary" onClick={() => router.push("/")}>
                Ir para o LouvorPro
              </Button>
            </div>
          </>
        ) : (
          <form onSubmit={submit} className="grid gap-3">
            <p className="text-sm leading-relaxed text-texto-secundario">
              Escolha a senha nova da conta. Use pelo menos 10 caracteres com
              letras e números — uma frase que só você sabe funciona bem.
            </p>
            <Input
              label="Senha nova"
              type="password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
            />
            <Input
              label="Repita a senha nova"
              type="password"
              required
              value={confirmation}
              onChange={(event) => setConfirmation(event.target.value)}
              autoComplete="new-password"
            />
            {error && <Alert tone="perigo">{error}</Alert>}
            <div>
              <Button type="submit" variant="primary" loading={busy} disabled={!token}>
                Redefinir senha
              </Button>
            </div>
          </form>
        )}
      </Card>
    </main>
  );
}
