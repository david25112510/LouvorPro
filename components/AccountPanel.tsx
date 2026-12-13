"use client";

import { useState } from "react";
import {
  Alert,
  Button,
  Card,
  Input,
  StatusBadge,
} from "@/components/ui";
import {
  CONNECTION_LABELS,
  type ConnectionState,
} from "@/lib/offline";

export interface AccountUser {
  id: string;
  name: string | null;
  email: string;
}

/**
 * Conta e sincronização (Fase 3, estado honesto na Fase 14).
 * Deslogado, o app funciona em modo local como sempre; logado,
 * músicas/cultos/preferências sincronizam com a nuvem. Online,
 * offline, servidor inacessível e nuvem desligada são estados
 * diferentes e aparecem como são — nuvem desligada não é culpa da
 * internet da igreja.
 */
export function AccountPanel({
  user,
  cloudConfigured,
  online,
  connectionState,
  syncStatus,
  importOffer,
  onAuth,
  onImportLocal,
  onDismissImport,
}: {
  user: AccountUser | null;
  cloudConfigured: boolean | null;
  online: boolean;
  connectionState: ConnectionState;
  syncStatus: string;
  importOffer: boolean;
  onAuth: (user: AccountUser | null) => void;
  onImportLocal: () => void;
  onDismissImport: () => void;
}) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        mode === "register" ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: name || undefined, email, password }),
        },
      );
      const data = (await response.json().catch(() => null)) as {
        user?: AccountUser;
        error?: string;
      } | null;
      if (!response.ok || !data?.user) {
        setError(data?.error ?? "Não foi possível entrar. Tente de novo.");
        return;
      }
      setPassword("");
      setOpen(false);
      onAuth(data.user);
    } catch {
      setError("Sem conexão com o servidor. O modo local continua funcionando.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Logout local mesmo sem rede: a sessão expira no servidor.
    } finally {
      setBusy(false);
      onAuth(null);
    }
  };

  return (
    <Card className="mb-6 px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge
          tone={
            connectionState === "online"
              ? "sucesso"
              : connectionState === "offline"
                ? "perigo"
                : connectionState === "servidor-inacessivel"
                  ? "alerta"
                  : "info"
          }
          pulsing={connectionState === "online"}
          label={CONNECTION_LABELS[connectionState].label}
        />
        <p className="min-w-0 flex-1 text-sm text-texto-secundario">
          {user ? (
            <>
              Conta: <strong className="text-texto">{user.name || user.email}</strong>
              {" · "}
              {syncStatus}
            </>
          ) : (
            <>
              Modo local neste navegador
              {online ? "" : " · offline"}
              {cloudConfigured === false
                ? " · nuvem ainda não configurada neste servidor"
                : " · entre para sincronizar entre computadores"}
            </>
          )}
        </p>
        {user ? (
          <Button size="sm" onClick={logout} loading={busy}>
            Sair
          </Button>
        ) : (
          <Button
            size="sm"
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Fechar" : "Entrar / criar conta"}
          </Button>
        )}
      </div>

      {user && importOffer && (
        <Alert
          tone="alerta"
          className="mt-4"
          title="Sua conta ainda está vazia e este navegador tem músicas salvas."
          actions={
            <>
              <Button variant="primary" size="sm" onClick={onImportLocal}>
                Importar dados locais
              </Button>
              <Button size="sm" onClick={onDismissImport}>
                Agora não
              </Button>
            </>
          }
        >
          Quer importar os dados locais para a conta? Depois disso eles ficam
          disponíveis em qualquer computador.
        </Alert>
      )}

      {!user && open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          {mode === "register" && (
            <Input
              label="Nome da igreja / seu nome (opcional)"
              placeholder="Como a conta se chama"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
            />
          )}
          <Input
            label="E-mail"
            type="email"
            required
            placeholder="voce@igreja.org"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
          <Input
            label="Senha"
            hint="Mínimo de 8 caracteres."
            type="password"
            required
            minLength={8}
            placeholder="Sua senha"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
          />
          <div className="flex flex-wrap items-center gap-2 self-end">
            <Button type="submit" variant="primary" loading={busy}>
              {busy
                ? "Aguarde…"
                : mode === "register"
                  ? "Criar conta"
                  : "Entrar"}
            </Button>
            <Button
              onClick={() => {
                setMode(mode === "register" ? "login" : "register");
                setError(null);
              }}
            >
              {mode === "register" ? "Já tenho conta" : "Criar conta"}
            </Button>
          </div>
          {error && (
            <Alert tone="perigo" className="sm:col-span-2">
              {error}
            </Alert>
          )}
          <p className="text-sm leading-relaxed text-texto-suave sm:col-span-2">
            Sem conta, tudo continua salvo neste navegador. Com conta, suas
            músicas, cultos e preferências sincronizam na nuvem — e o culto
            continua funcionando offline depois de carregado.
          </p>
        </form>
      )}
    </Card>
  );
}
