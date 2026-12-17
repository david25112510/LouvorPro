"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  FOLLOW_LIMITS,
  followAlongUrl,
  followStateFingerprint,
  isLoopbackBase,
  type FollowMode,
  type FollowPublicState,
} from "@/lib/follow-along";
import { newId } from "@/lib/lyrics";
import type { FollowAlongSettings, FollowProjection } from "@/lib/types";
import { apiUrl, cloudStatus } from "@/lib/platform/api";

/**
 * Operador da letra no celular (decisão D31).
 *
 * Enquanto o acompanhamento está ligado nas preferências, esta aba
 * publica o estado público (lista branca derivada do ao vivo) no
 * servidor do app: na hora quando a frase muda, e a cada poucos
 * segundos como presença (o público distingue "aguardando" de letra
 * velha). Só o operador principal publica — outra aba vê o aviso e
 * pode assumir. Desligar corta a leitura pública e revoga as
 * sessões no servidor na hora.
 *
 * Sem servidor acessível ou sem login na nuvem, o estado declara o
 * limite e nada é fingido — o culto segue no telão como sempre.
 */

export type FollowOperatorStatus =
  | "desligado"
  | "conectando"
  | "principal"
  | "outra-aba"
  | "precisa-login"
  | "sem-servidor"
  | "erro";

export interface FollowOperatorState {
  status: FollowOperatorStatus;
  mode: FollowMode | null;
  /** Endereço público resolvido (QR/link); null sem base válida. */
  url: string | null;
  /** Operador em localhost: QR não funciona no celular da congregação. */
  loopbackWarning: boolean;
  /** Código vigente quando exigido (só o operador vê). */
  code: string | null;
  /** Celulares lendo agora (contagem efêmera do servidor). */
  readers: number;
  error: string | null;
  /** Para o ProjectionState v12 (QR entre músicas), quando ligado. */
  projection: FollowProjection | undefined;
  assumePrincipal: () => void;
  rotateCode: () => Promise<void>;
  rotateAddress: () => Promise<void>;
}

const TICK_MS = 400;
const ERROR_RETRY_MS = 3_000;

interface HeartbeatResponse {
  principal: boolean;
  mode: FollowMode;
  enabled: boolean;
  requireCode: boolean;
  code: string | null;
  publicToken: string | null;
  baseUrl: string | null;
  readers: number;
  version: number;
}

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error) return data.error;
  } catch {
    // corpo ilegível: mensagem genérica abaixo
  }
  return `O servidor respondeu ${response.status}.`;
}

export function useFollowOperator(input: {
  settings: FollowAlongSettings;
  /** Estado público derivado do ao vivo pelo LouvorApp. */
  publicState: FollowPublicState;
}): FollowOperatorState {
  const { settings, publicState } = input;
  const [status, setStatus] = useState<FollowOperatorStatus>("desligado");
  const [mode, setMode] = useState<FollowMode | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [publicToken, setPublicToken] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [readers, setReaders] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [instanceId] = useState(() => newId("operador"));
  const stateRef = useRef(publicState);
  const settingsRef = useRef(settings);
  useEffect(() => {
    stateRef.current = publicState;
    settingsRef.current = settings;
  }, [publicState, settings]);

  const forcePrincipalRef = useRef(false);
  const wasEnabledRef = useRef(false);
  const lastSentRef = useRef<{ fingerprint: string; requireCode: boolean; at: number } | null>(
    null,
  );

  const applyResponse = useCallback((data: HeartbeatResponse) => {
    setMode(data.mode);
    setCode(data.code);
    setPublicToken(data.publicToken);
    setBaseUrl(data.baseUrl);
    setReaders(data.readers);
    setError(null);
    setStatus(data.principal ? "principal" : "outra-aba");
  }, []);

  useEffect(() => {
    if (!settings.enabled) {
      if (wasEnabledRef.current) {
        wasEnabledRef.current = false;
        lastSentRef.current = null;
        // Desligar corta a leitura pública no servidor na hora.
        void fetch(apiUrl("/api/acompanhar/operador"), {
          method: "DELETE",
        }).catch(() => undefined);
      }
      return;
    }
    // Aplicativo Windows sem base de API (Fase 20): a letra no
    // celular depende do servidor (nuvem ou rede da igreja).
    if (!cloudStatus().available) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- estado honesto sem servidor no desktop
      setStatus("sem-servidor");
      setError(
        "Letra no celular indisponível no aplicativo Windows em modo local: ela depende do servidor do LouvorPro (nuvem ou rede da igreja).",
      );
      return;
    }
    wasEnabledRef.current = true;
    let cancelled = false;
    let timer: number | undefined;

    const beat = async () => {
      let delay = TICK_MS;
      const fingerprint = followStateFingerprint(stateRef.current);
      const last = lastSentRef.current;
      const now = Date.now();
      const due =
        !last ||
        last.fingerprint !== fingerprint ||
        last.requireCode !== settingsRef.current.requireCode ||
        now - last.at >= FOLLOW_LIMITS.publishKeepaliveMs ||
        forcePrincipalRef.current;
      if (!due) {
        if (!cancelled) timer = window.setTimeout(() => void beat(), delay);
        return;
      }
      try {
        const response = await fetch(apiUrl("/api/acompanhar/operador"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instanceId,
            forcePrincipal: forcePrincipalRef.current,
            requireCode: settingsRef.current.requireCode,
            state: stateRef.current,
          }),
        });
        forcePrincipalRef.current = false;
        if (cancelled) return;
        if (!response.ok) {
          const message = await readError(response);
          if (cancelled) return;
          setError(message);
          setStatus(
            response.status === 401
              ? "precisa-login"
              : response.status === 409
                ? "outra-aba"
                : "erro",
          );
          delay = ERROR_RETRY_MS;
        } else {
          const data = (await response.json()) as HeartbeatResponse;
          if (cancelled) return;
          lastSentRef.current = {
            fingerprint,
            requireCode: settingsRef.current.requireCode,
            at: Date.now(),
          };
          applyResponse(data);
        }
      } catch {
        if (cancelled) return;
        setStatus("sem-servidor");
        setError(
          "Servidor do LouvorPro inacessível neste endereço. A letra no celular precisa do app rodando em servidor (nuvem ou rede da igreja).",
        );
        delay = ERROR_RETRY_MS;
      }
      if (!cancelled) timer = window.setTimeout(() => void beat(), delay);
    };

    void beat();
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [applyResponse, instanceId, settings.enabled]);

  const assumePrincipal = useCallback(() => {
    forcePrincipalRef.current = true;
    lastSentRef.current = null;
  }, []);

  const rotate = useCallback(
    async (action: "novo-codigo" | "novo-endereco") => {
      try {
        const response = await fetch(apiUrl("/api/acompanhar/operador"), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        });
        if (!response.ok) {
          setError(await readError(response));
          return;
        }
        const data = (await response.json()) as HeartbeatResponse;
        applyResponse(data);
      } catch {
        setError("Servidor inacessível para atualizar a sala.");
      }
    },
    [applyResponse],
  );

  const rotateCode = useCallback(() => rotate("novo-codigo"), [rotate]);
  const rotateAddress = useCallback(() => rotate("novo-endereco"), [rotate]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : null;
  const effectiveBase = baseUrl ?? origin;
  const url =
    settings.enabled && mode
      ? followAlongUrl({ mode, baseUrl: effectiveBase, publicToken })
      : null;
  const projection: FollowProjection | undefined =
    settings.enabled && settings.showQrOnScreen && url
      ? { url, ...(settings.requireCode && code ? { code } : {}) }
      : undefined;

  return {
    status: !settings.enabled
      ? "desligado"
      : status === "desligado"
        ? "conectando"
        : status,
    mode,
    url,
    loopbackWarning: Boolean(url && isLoopbackBase(effectiveBase)),
    code: settings.enabled ? code : null,
    readers: settings.enabled ? readers : 0,
    error,
    projection,
    assumePrincipal,
    rotateCode,
    rotateAddress,
  };
}
