"use client";

import { useState } from "react";

export interface AccountUser {
  id: string;
  name: string | null;
  email: string;
}

const btn =
  "rounded-full border border-white/25 bg-white/10 px-5 py-3 text-base font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
const btnPrimary =
  "rounded-full border border-amber-500 bg-amber-500 px-6 py-3 text-base font-bold text-amber-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40";
const btnSmall =
  "rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-40";
const input =
  "w-full rounded-xl border border-white/20 bg-black/40 px-4 py-3 text-base text-white placeholder-white/35 outline-none focus:border-amber-400";

/**
 * Conta e sincronização (Fase 3). Deslogado, o app funciona em modo local
 * como sempre; logado, músicas/setlist/preferências sincronizam com a nuvem.
 */
export function AccountPanel({
  user,
  cloudConfigured,
  online,
  syncStatus,
  importOffer,
  onAuth,
  onImportLocal,
  onDismissImport,
}: {
  user: AccountUser | null;
  cloudConfigured: boolean | null;
  online: boolean;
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
    <div className="mb-6 rounded-2xl border border-white/10 bg-white/5 px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <span
          aria-hidden
          className={`inline-block h-3 w-3 rounded-full ${online ? "bg-emerald-400" : "bg-red-400"}`}
        />
        <p className="min-w-0 flex-1 text-sm text-white/80">
          {user ? (
            <>
              Conta: <strong className="text-white">{user.name || user.email}</strong>
              {" · "}
              {online ? syncStatus : "offline — alterações ficam na fila e sincronizam ao reconectar"}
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
          <button type="button" className={btnSmall} onClick={logout} disabled={busy}>
            Sair
          </button>
        ) : (
          <button
            type="button"
            className={btnSmall}
            onClick={() => setOpen((value) => !value)}
          >
            {open ? "Fechar" : "Entrar / criar conta"}
          </button>
        )}
      </div>

      {user && importOffer && (
        <div className="mt-4 rounded-xl bg-amber-500/15 p-4">
          <p className="font-semibold text-amber-200">
            Sua conta ainda está vazia e este navegador tem músicas salvas.
          </p>
          <p className="mt-1 text-sm text-amber-100/80">
            Quer importar os dados locais para a conta? Depois disso eles ficam
            disponíveis em qualquer computador.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className={btnPrimary} onClick={onImportLocal}>
              Importar dados locais
            </button>
            <button type="button" className={btn} onClick={onDismissImport}>
              Agora não
            </button>
          </div>
        </div>
      )}

      {!user && open && (
        <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
          {mode === "register" && (
            <input
              className={input}
              placeholder="Nome da igreja / seu nome (opcional)"
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
            />
          )}
          <input
            className={input}
            type="email"
            required
            placeholder="E-mail"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
          <input
            className={input}
            type="password"
            required
            minLength={8}
            placeholder="Senha (mínimo 8 caracteres)"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === "register" ? "new-password" : "current-password"}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={btnPrimary} disabled={busy}>
              {busy
                ? "Aguarde…"
                : mode === "register"
                  ? "Criar conta"
                  : "Entrar"}
            </button>
            <button
              type="button"
              className={btn}
              onClick={() => {
                setMode(mode === "register" ? "login" : "register");
                setError(null);
              }}
            >
              {mode === "register" ? "Já tenho conta" : "Criar conta"}
            </button>
          </div>
          {error && <p className="text-red-300 sm:col-span-2">{error}</p>}
          <p className="text-sm text-white/50 sm:col-span-2">
            Sem conta, tudo continua salvo neste navegador. Com conta, suas
            músicas, setlist e preferências sincronizam na nuvem — e o culto
            continua funcionando offline depois de carregado.
          </p>
        </form>
      )}
    </div>
  );
}
