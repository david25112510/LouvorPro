"use client";

import { useState } from "react";
import { Alert, Button, Input } from "@/components/ui";
import { apiUrl } from "@/lib/platform/api";

/**
 * MFA TOTP opt-in (Saneamento P1-6), recomendado para administradores
 * da igreja: preparar com a senha, cadastrar o segredo no aplicativo
 * autenticador, confirmar com um código e guardar os códigos de
 * recuperação (mostrados uma única vez). Desativar exige senha+código.
 */
export function MfaPanel({
  enabled,
  onChanged,
}: {
  enabled: boolean;
  onChanged: (enabled: boolean) => void;
}) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function call(body: Record<string, string>) {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(apiUrl("/api/auth/mfa"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await response.json().catch(() => null)) as {
        error?: string;
        secret?: string;
        recoveryCodes?: string[];
      } | null;
      if (!response.ok) {
        setError(data?.error ?? "Não foi possível concluir agora.");
        return null;
      }
      return data;
    } catch {
      setError("Sem conexão com o servidor. Tente de novo quando a internet voltar.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid content-start gap-3">
      <h3 className="text-sm font-semibold text-texto">
        Verificação em duas etapas (MFA)
      </h3>
      <p className="text-sm leading-relaxed text-texto-suave">
        {enabled
          ? "Ativada: o login pede o código do aplicativo autenticador. Guarde os códigos de recuperação fora do celular."
          : "Opcional e recomendado para administradores: além da senha, o login pede um código do aplicativo autenticador."}
      </p>
      {error && <Alert tone="perigo">{error}</Alert>}
      {notice && <Alert tone="info">{notice}</Alert>}
      {secret && (
        <Alert tone="alerta" title="Cadastre este segredo no autenticador">
          <code className="break-all">{secret}</code>
          <span className="mt-1 block">
            Depois informe abaixo o código de 6 dígitos para ativar.
          </span>
        </Alert>
      )}
      {recoveryCodes && (
        <Alert tone="alerta" title="Códigos de recuperação — guarde agora">
          <span className="block">
            Eles aparecem uma única vez e cada um vale uma vez, se você
            perder o autenticador:
          </span>
          <code className="mt-1 block whitespace-pre-wrap">
            {recoveryCodes.join("\n")}
          </code>
        </Alert>
      )}
      <Input
        label="Sua senha"
        type="password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        autoComplete="current-password"
      />
      {(secret || enabled) && (
        <Input
          label="Código do autenticador ou de recuperação"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          autoComplete="one-time-code"
          inputMode="numeric"
        />
      )}
      <div className="flex flex-wrap gap-2">
        {!enabled && !secret && (
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            onClick={async () => {
              const data = await call({ action: "preparar", password });
              if (data?.secret) setSecret(data.secret);
            }}
          >
            Ativar MFA
          </Button>
        )}
        {!enabled && secret && (
          <Button
            size="sm"
            variant="primary"
            loading={busy}
            onClick={async () => {
              const data = await call({ action: "ativar", code });
              if (data) {
                setRecoveryCodes(data.recoveryCodes ?? []);
                setSecret(null);
                setCode("");
                setNotice("MFA ativado.");
                onChanged(true);
              }
            }}
          >
            Confirmar e ativar
          </Button>
        )}
        {enabled && (
          <Button
            size="sm"
            loading={busy}
            onClick={async () => {
              const data = await call({ action: "desativar", password, code });
              if (data) {
                setCode("");
                setNotice("MFA desativado.");
                onChanged(false);
              }
            }}
          >
            Desativar MFA
          </Button>
        )}
      </div>
    </div>
  );
}
