"use client";

import { useCallback, useEffect, useState } from "react";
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
import {
  PRIVACY_POLICY_VERSION,
  privacyAcceptanceCurrent,
} from "@/lib/privacy";
import { lazyPanel } from "@/components/LazyPanel";
import { apiUrl, cloudStatus } from "@/lib/platform/api";
import { DESKTOP_LOCAL_ONLY_NOTICE } from "@/lib/desktop";
import { MfaPanel } from "@/components/MfaPanel";

// Fase 18: equipe só aparece logado e com o painel aberto — fora do
// pacote inicial do operador.
const TeamPanel = lazyPanel(
  () => import("./TeamPanel").then((m) => ({ default: m.TeamPanel })),
  "o painel da equipe",
);

export interface AccountUser {
  id: string;
  name: string | null;
  email: string;
  /** Fase 16: e-mail confirmado (ausente em cliente/resposta antiga). */
  emailVerified?: boolean;
  /** Fase 16: novo e-mail aguardando confirmação. */
  pendingEmail?: string | null;
  /** Fase 17: aceite da política e exclusão agendada. */
  privacyAcceptedAt?: string | null;
  privacyVersion?: string | null;
  deletionScheduledFor?: string | null;
  /** Saneamento P1-6: MFA TOTP ativado. */
  mfaEnabled?: boolean;
}

interface SessionView {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string | null;
  expiresAt: string;
  current: boolean;
}

/**
 * Conta e sincronização (Fase 3, estado honesto na Fase 14;
 * conta completa e equipe na Fase 16). Deslogado, o app funciona
 * em modo local como sempre; logado, músicas/cultos/preferências
 * sincronizam com a nuvem. Online, offline, servidor inacessível
 * e nuvem desligada são estados diferentes e aparecem como são —
 * nuvem desligada não é culpa da internet da igreja. Sem
 * provedor de e-mail configurado, confirmação/recuperação são
 * declaradas indisponíveis e nada trava.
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
  const [mode, setMode] = useState<"login" | "register" | "forgot">("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [emailConfigured, setEmailConfigured] = useState<boolean | null>(null);
  const [sessions, setSessions] = useState<SessionView[]>([]);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [exportPassword, setExportPassword] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);

  const refreshEmailConfig = useCallback(async () => {
    try {
      const response = await fetch(apiUrl("/api/auth/me"));
      const data = (await response.json().catch(() => null)) as {
        emailConfigured?: boolean;
        user?: AccountUser | null;
      } | null;
      if (typeof data?.emailConfigured === "boolean") {
        setEmailConfigured(data.emailConfigured);
      }
      if (data?.user) onAuth(data.user);
    } catch {
      // Sem rede, o estado conhecido continua valendo.
    }
  }, [onAuth]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- busca estado da conta ao logar
    if (user) void refreshEmailConfig();
    // Só na entrada da conta: onAuth muda a cada render do pai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const loadSessions = useCallback(async () => {
    try {
      const response = await fetch(apiUrl("/api/auth/sessoes"));
      const data = (await response.json().catch(() => null)) as {
        sessions?: SessionView[];
      } | null;
      if (response.ok && data?.sessions) setSessions(data.sessions);
    } catch {
      // Lista de sessões é informativa; sem rede, fica a anterior.
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carrega sessões ao abrir o painel
    if (settingsOpen && user) void loadSessions();
  }, [settingsOpen, user, loadSessions]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "forgot") {
        const response = await fetch(apiUrl("/api/auth/recuperar"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email }),
        });
        const data = (await response.json().catch(() => null)) as {
          message?: string;
          error?: string;
        } | null;
        if (!response.ok) {
          setError(data?.error ?? "Não foi possível pedir a recuperação agora.");
          return;
        }
        setNotice(
          data?.message ??
            "Se existir uma conta com este e-mail, o link de recuperação chega em alguns minutos.",
        );
        return;
      }
      const response = await fetch(
        mode === "register" ? apiUrl("/api/auth/register") : apiUrl("/api/auth/login"),
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
          name: name || undefined,
          email,
          password,
          ...(mode === "register"
            ? { aceitePrivacidade: privacyAccepted }
            : mfaCode
              ? { mfaCode }
              : {}),
        }),
        },
      );
      const data = (await response.json().catch(() => null)) as {
        user?: AccountUser;
        error?: string;
        message?: string;
        mfaRequired?: boolean;
        emailConfigured?: boolean;
        confirmationSent?: boolean;
      } | null;
      if (data?.mfaRequired) {
        setMfaRequired(true);
        setError(data.error ?? "Informe o código do autenticador.");
        return;
      }
      if (mode === "register" && response.ok && !data?.user) {
        // Cadastro com e-mail já existente: resposta genérica
        // anti-enumeração — orienta sem confirmar a conta.
        setNotice(data?.message ?? "Se o e-mail estiver livre, a conta foi criada.");
        setPassword("");
        setMode("login");
        return;
      }
      if (!response.ok || !data?.user) {
        setError(data?.error ?? "Não foi possível entrar. Tente de novo.");
        return;
      }
      setPassword("");
      setOpen(false);
      if (mode === "register") {
        setNotice(
          data.confirmationSent
            ? "Conta criada. Enviamos o link de confirmação para o seu e-mail (vale 48 horas)."
            : data.emailConfigured === false
              ? "Conta criada. O envio de e-mail ainda não foi configurado neste servidor, então a confirmação por link está indisponível — a conta funciona normalmente."
              : "Conta criada.",
        );
      }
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
      await fetch(apiUrl("/api/auth/logout"), { method: "POST" });
    } catch {
      // Logout local mesmo sem rede: a sessão expira no servidor.
    } finally {
      setBusy(false);
      setSettingsOpen(false);
      onAuth(null);
    }
  };

  const accountAction = async (
    path: string,
    init: RequestInit,
    success: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const response = await fetch(apiUrl(path), {
        ...init,
        headers: { "Content-Type": "application/json" },
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        pendingEmail?: string;
        sentTo?: string;
      } | null;
      if (!response.ok) {
        setError(data?.error ?? "Não foi possível concluir agora. Tente de novo.");
        return false;
      }
      setNotice(success);
      return true;
    } catch {
      setError("Sem conexão com o servidor. Tente de novo quando a internet voltar.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const resendConfirmation = async () => {
    const ok = await accountAction(
      apiUrl("/api/auth/reenviar-confirmacao"),
      { method: "POST" },
      "Link de confirmação reenviado. Confira a caixa de entrada (e o spam).",
    );
    if (ok) void refreshEmailConfig();
  };

  const changePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await accountAction(
      apiUrl("/api/auth/senha"),
      {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      },
      "Senha trocada. Os outros aparelhos foram desconectados.",
    );
    if (ok) {
      setCurrentPassword("");
      setNewPassword("");
      void loadSessions();
    }
  };

  const changeEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await accountAction(
      apiUrl("/api/auth/email"),
      {
        method: "POST",
        body: JSON.stringify({ currentPassword, newEmail }),
      },
      `Enviamos o link de confirmação para ${newEmail}. O login só muda depois que você confirmar por lá.`,
    );
    if (ok) {
      setNewEmail("");
      void refreshEmailConfig();
    }
  };

  const revokeSession = async (session: SessionView) => {
    const ok = await accountAction(
      apiUrl(`/api/auth/sessoes/${session.id}`),
      { method: "DELETE" },
      session.current
        ? "Esta sessão foi encerrada."
        : "Aparelho desconectado.",
    );
    if (ok) {
      if (session.current) onAuth(null);
      else void loadSessions();
    }
  };

  const revokeAll = async () => {
    const ok = await accountAction(
      apiUrl("/api/auth/sessoes/revogar-todas"),
      { method: "POST", body: JSON.stringify({}) },
      "Todos os outros aparelhos foram desconectados. Este continua logado.",
    );
    if (ok) void loadSessions();
  };

  const exportData = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(apiUrl("/api/conta/exportar"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: exportPassword }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setError(data?.error ?? "Não foi possível exportar agora.");
        return;
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "louvorpro-meus-dados.json";
      link.click();
      URL.revokeObjectURL(url);
      setExportPassword("");
      setNotice("Arquivo com os dados da conta baixado (JSON).");
    } catch {
      setError("Sem conexão com o servidor. Tente de novo quando a internet voltar.");
    } finally {
      setBusy(false);
    }
  };

  const scheduleDeletion = async (event: React.FormEvent) => {
    event.preventDefault();
    const ok = await accountAction(
      apiUrl("/api/conta/excluir"),
      {
        method: "POST",
        body: JSON.stringify({
          password: deletePassword,
          confirmacao: deleteConfirmation,
        }),
      },
      "Exclusão agendada para daqui a 30 dias. Até lá dá para cancelar aqui mesmo — nada foi apagado ainda.",
    );
    if (ok) {
      setDeletePassword("");
      setDeleteConfirmation("");
      void refreshEmailConfig();
    }
  };

  const cancelDeletion = async () => {
    const ok = await accountAction(
      apiUrl("/api/conta/excluir/cancelar"),
      { method: "POST", body: JSON.stringify({}) },
      "Exclusão cancelada. Sua conta continua como estava.",
    );
    if (ok) void refreshEmailConfig();
  };

  const acceptPrivacy = async () => {
    const ok = await accountAction(
      apiUrl("/api/conta/consentimento"),
      {
        method: "POST",
        body: JSON.stringify({ version: PRIVACY_POLICY_VERSION }),
      },
      "Aceite da política de privacidade registrado.",
    );
    if (ok) void refreshEmailConfig();
  };

  // Aplicativo Windows em modo local (Fase 20): conta/sync/equipe
  // dependem da nuvem ainda não ligada para o desktop — declara na
  // tela e não oferece login que não tem para onde ir.
  const [desktopLocalOnly, setDesktopLocalOnly] = useState(false);
  const [localHelpOpen, setLocalHelpOpen] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- detecção da casca desktop só existe no cliente
    setDesktopLocalOnly(cloudStatus().reason === "desktop-sem-api");
  }, []);

  const needsConfirmation =
    user && user.emailVerified === false && emailConfigured === true;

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
              {desktopLocalOnly
                ? "Modo local neste computador"
                : "Modo local neste navegador"}
              {online ? "" : " · offline"}
              {desktopLocalOnly
                ? " · nuvem opcional não configurada"
                : cloudConfigured === false
                  ? " · nuvem ainda não configurada neste servidor"
                  : " · entre para sincronizar entre computadores"}
            </>
          )}
        </p>
        {user ? (
          <>
            <Button
              size="sm"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((value) => !value)}
            >
              {settingsOpen ? "Fechar conta e equipe" : "Conta e equipe"}
            </Button>
            <Button size="sm" onClick={logout} loading={busy}>
              Sair
            </Button>
          </>
        ) : desktopLocalOnly ? (
          <Button size="sm" aria-expanded={localHelpOpen} onClick={() => setLocalHelpOpen((value) => !value)}>
            {localHelpOpen ? "Fechar explicação" : "Como funciona a nuvem?"}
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

      {desktopLocalOnly && !user && localHelpOpen && (
        <Alert tone="info" className="mt-4">
          {DESKTOP_LOCAL_ONLY_NOTICE}
        </Alert>
      )}
      {notice && (
        <Alert tone="sucesso" className="mt-4">
          {notice}
        </Alert>
      )}
      {error && user && (
        <Alert tone="perigo" className="mt-4">
          {error}
        </Alert>
      )}

      {needsConfirmation && (
        <Alert
          tone="alerta"
          className="mt-4"
          title="Confirme o e-mail da conta."
          actions={
            <Button size="sm" loading={busy} onClick={() => void resendConfirmation()}>
              Reenviar link
            </Button>
          }
        >
          Enviamos um link para {user.email}. A conta já sincroniza; a
          confirmação é necessária para criar igreja e convidar a equipe.
        </Alert>
      )}
      {user?.pendingEmail && (
        <Alert tone="info" className="mt-4">
          Troca de e-mail aguardando confirmação em {user.pendingEmail}. Até
          confirmar por lá, o login continua em {user.email}.
        </Alert>
      )}

      {user?.deletionScheduledFor && (
        <Alert
          tone="perigo"
          className="mt-4"
          title="Exclusão da conta agendada."
          actions={
            <Button size="sm" loading={busy} onClick={() => void cancelDeletion()}>
              Cancelar exclusão
            </Button>
          }
        >
          A conta e os dados da nuvem serão apagados em{" "}
          {new Date(user.deletionScheduledFor).toLocaleDateString("pt-BR")}.
          Até lá, cancelar desfaz o pedido e nada é apagado. Exporte seus
          dados antes, se quiser guardar uma cópia.
        </Alert>
      )}
      {user &&
        !privacyAcceptanceCurrent({
          privacyAcceptedAt: user.privacyAcceptedAt,
          privacyVersion: user.privacyVersion,
        }) && (
          <Alert
            tone="info"
            className="mt-4"
            title="Política de privacidade atualizada."
            actions={
              <Button size="sm" loading={busy} onClick={() => void acceptPrivacy()}>
                Li e aceito
              </Button>
            }
          >
            Leia como tratamos seus dados na{" "}
            <a className="font-medium underline" href="/privacidade">
              página de privacidade
            </a>{" "}
            e registre o aceite quando puder — o uso não fica travado.
          </Alert>
        )}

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

      {user && settingsOpen && (
        <div className="mt-4 grid gap-5 border-t border-linha pt-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <form onSubmit={changePassword} className="grid content-start gap-3">
              <h3 className="text-sm font-semibold text-texto">Trocar a senha</h3>
              <Input
                label="Senha atual"
                type="password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                autoComplete="current-password"
              />
              <Input
                label="Senha nova"
                hint="Pelo menos 10 caracteres, com letras e números."
                type="password"
                required
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                autoComplete="new-password"
              />
              <div>
                <Button type="submit" size="sm" variant="primary" loading={busy}>
                  Trocar senha
                </Button>
              </div>
            </form>
            <form onSubmit={changeEmail} className="grid content-start gap-3">
              <h3 className="text-sm font-semibold text-texto">Trocar o e-mail</h3>
              <p className="text-sm leading-relaxed text-texto-suave">
                {emailConfigured === false
                  ? "O envio de e-mail ainda não foi configurado neste servidor, então a troca com reverificação está indisponível. O e-mail atual continua valendo."
                  : "Mandamos um link de confirmação para o endereço novo; o login só muda depois da confirmação. Use a senha atual do formulário ao lado."}
              </p>
              <Input
                label="E-mail novo"
                type="email"
                required
                placeholder="voce@igreja.org"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                autoComplete="email"
              />
              <div>
                <Button
                  type="submit"
                  size="sm"
                  loading={busy}
                  disabled={emailConfigured === false}
                >
                  Enviar confirmação
                </Button>
              </div>
            </form>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex-1 text-sm font-semibold text-texto">
                Aparelhos logados ({sessions.length})
              </h3>
              <Button size="sm" loading={busy} onClick={() => void revokeAll()}>
                Sair de todos os outros aparelhos
              </Button>
            </div>
            {sessions.length === 0 ? (
              <p className="mt-2 text-sm text-texto-suave">
                Nenhuma sessão listada agora (sem conexão, a lista pode não carregar).
              </p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {sessions.map((session) => (
                  <li
                    key={session.id}
                    className="flex flex-wrap items-center gap-2 text-sm text-texto-secundario"
                  >
                    <span className="min-w-0 flex-1">
                      <strong className="text-texto">{session.deviceLabel}</strong>
                      {session.current ? " (este aparelho)" : ""}
                      {" · entrou em "}
                      {new Date(session.createdAt).toLocaleDateString("pt-BR")}
                      {session.lastSeenAt
                        ? ` · último uso em ${new Date(session.lastSeenAt).toLocaleDateString("pt-BR")}`
                        : ""}
                    </span>
                    <Button
                      size="sm"
                      loading={busy}
                      onClick={() => void revokeSession(session)}
                    >
                      {session.current ? "Encerrar esta sessão" : "Desconectar"}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="grid gap-3">
            <h3 className="text-sm font-semibold text-texto">
              Privacidade e seus dados
            </h3>
            <p className="text-sm leading-relaxed text-texto-suave">
              Veja a{" "}
              <a className="font-medium underline" href="/privacidade">
                política de privacidade
              </a>{" "}
              (quais dados, para quê e por quanto tempo) ou baixe tudo o
              que a nuvem guarda sobre a sua conta em JSON.
            </p>
            <form onSubmit={exportData} className="grid gap-3">
              <Input label="Confirme sua senha para exportar" type="password" required
                autoComplete="current-password" value={exportPassword}
                onChange={(event) => setExportPassword(event.target.value)} />
              <Button type="submit" size="sm" loading={busy} disabled={!exportPassword}>
                Exportar meus dados (JSON)
              </Button>
            </form>
            {!user.deletionScheduledFor && (
              <form onSubmit={scheduleDeletion} className="grid gap-3">
                <p className="text-sm leading-relaxed text-texto-suave">
                  <strong className="text-texto">Excluir a conta:</strong>{" "}
                  agenda a exclusão para daqui a 30 dias, com cancelamento
                  livre até lá e os outros aparelhos desconectados na hora.
                  Conteúdo compartilhado da igreja passa para a
                  administração da equipe. Nada é apagado na hora.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Input
                    label="Sua senha"
                    type="password"
                    required
                    value={deletePassword}
                    onChange={(event) => setDeletePassword(event.target.value)}
                    autoComplete="current-password"
                  />
                  <Input
                    label="Digite EXCLUIR para confirmar"
                    required
                    value={deleteConfirmation}
                    onChange={(event) =>
                      setDeleteConfirmation(event.target.value)
                    }
                    autoComplete="off"
                  />
                </div>
                <div>
                  <Button type="submit" size="sm" loading={busy}>
                    Agendar exclusão da conta
                  </Button>
                </div>
              </form>
            )}
          </div>

          <MfaPanel
            enabled={Boolean(user.mfaEnabled)}
            onChanged={(enabled) => onAuth({ ...user, mfaEnabled: enabled })}
          />

          <TeamPanel />
        </div>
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
          {mode !== "forgot" && (
            <Input
              label="Senha"
              hint={
                mode === "register"
                  ? "Pelo menos 10 caracteres, com letras e números."
                  : undefined
              }
              type="password"
              required
              minLength={mode === "register" ? 10 : undefined}
              placeholder="Sua senha"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "register" ? "new-password" : "current-password"}
            />
          )}
          {mode === "login" && mfaRequired && (
            <Input
              label="Código do autenticador ou de recuperação"
              value={mfaCode}
              onChange={(event) => setMfaCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
              required
            />
          )}
          <div className="flex flex-wrap items-center gap-2 self-end">
            <Button type="submit" variant="primary" loading={busy}>
              {busy
                ? "Aguarde…"
                : mode === "register"
                  ? "Criar conta"
                  : mode === "forgot"
                    ? "Enviar link de recuperação"
                    : "Entrar"}
            </Button>
            {mode !== "forgot" ? (
              <Button
                onClick={() => {
                  setMode(mode === "register" ? "login" : "register");
                  setError(null);
                }}
              >
                {mode === "register" ? "Já tenho conta" : "Criar conta"}
              </Button>
            ) : (
              <Button
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setNotice(null);
                }}
              >
                Voltar para entrar
              </Button>
            )}
            {mode === "login" && (
              <Button
                onClick={() => {
                  setMode("forgot");
                  setError(null);
                  setNotice(null);
                }}
              >
                Esqueci a senha
              </Button>
            )}
          </div>
          {error && (
            <Alert tone="perigo" className="sm:col-span-2">
              {error}
            </Alert>
          )}
          {mode === "register" && (
            <label className="flex items-start gap-2 text-sm text-texto-secundario sm:col-span-2">
              <input
                type="checkbox"
                required
                checked={privacyAccepted}
                onChange={(event) => setPrivacyAccepted(event.target.checked)}
                className="mt-1"
              />
              <span>
                Li e aceito a{" "}
                <a className="font-medium underline" href="/privacidade">
                  política de privacidade
                </a>{" "}
                (quais dados a conta guarda, para quê e como exportar ou
                excluir tudo).
              </span>
            </label>
          )}
          <p className="text-sm leading-relaxed text-texto-suave sm:col-span-2">
            Sem conta, tudo continua salvo neste navegador. Com conta, suas
            músicas, cultos e preferências sincronizam na nuvem — e o culto
            continua funcionando offline depois de carregado.
            {mode === "forgot"
              ? " O link de recuperação vale por 1 hora e encerra as sessões abertas."
              : ""}
          </p>
        </form>
      )}
    </Card>
  );
}
