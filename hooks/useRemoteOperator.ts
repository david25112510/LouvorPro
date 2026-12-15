"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { newId } from "@/lib/lyrics";
import {
  auditLabel,
  shouldApplyCommand,
  type RemoteAuditView,
  type RemoteDeviceView,
  type RemoteQueuedCommand,
} from "@/lib/remote";
import type {
  RemoteProjection,
  RemoteRole,
  RemoteSettings,
  RemoteStateSnapshot,
} from "@/lib/types";
import { apiUrl, cloudStatus } from "@/lib/platform/api";

/**
 * Operador principal do controle remoto (Fase 12, decisão D21).
 *
 * Enquanto o remoto está ligado nas preferências, esta aba faz
 * heartbeat curto no servidor do app: confirma comandos aplicados,
 * publica o estado refletido (frase atual/próxima, plano, exibição)
 * e recebe a fila de comandos dos dispositivos aprovados, aplicando
 * cada um pelos mesmos caminhos do teclado/botões (callback do
 * LouvorApp). Só o principal aplica — outra aba da mesma conta vê
 * "outra aba é o principal" e pode assumir explicitamente.
 *
 * Desligar nas preferências corta tudo no servidor (revoga sessões,
 * cancela código, libera o posto). Sem servidor acessível ou sem
 * login na nuvem, o estado declara o limite e nada é fingido.
 */

export type RemoteOperatorStatus =
  | "desligado"
  | "conectando"
  | "principal"
  | "outra-aba"
  | "precisa-login"
  | "sem-servidor"
  | "erro";

export interface RemoteOperatorState {
  status: RemoteOperatorStatus;
  mode: "nuvem" | "local" | null;
  devices: RemoteDeviceView[];
  audit: RemoteAuditView[];
  pairingCode: { code: string; expiresAt: number } | null;
  error: string | null;
  /** Resumo para o ProjectionState v9 (dispositivos/último comando). */
  projection: RemoteProjection;
  generateCode: () => Promise<void>;
  cancelCode: () => Promise<void>;
  approveDevice: (deviceId: string, role: RemoteRole) => Promise<void>;
  refuseDevice: (deviceId: string) => Promise<void>;
  revokeDevice: (deviceId: string) => Promise<void>;
  setDeviceRole: (deviceId: string, role: RemoteRole) => Promise<void>;
  assumePrincipal: () => void;
  revokeAll: () => Promise<void>;
}

const HEARTBEAT_MS = 800;
const ERROR_RETRY_MS = 3000;

interface HeartbeatResponse {
  principal: boolean;
  mode: "nuvem" | "local";
  commands: RemoteQueuedCommand[];
  devices: RemoteDeviceView[];
  audit: RemoteAuditView[];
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

export function useRemoteOperator(input: {
  settings: RemoteSettings;
  /** Estado refletido atual (derivado do ao vivo pelo LouvorApp). */
  snapshot: RemoteStateSnapshot;
  /** Aplica um comando remoto pelos caminhos locais do operador. */
  onCommand: (command: RemoteQueuedCommand) => void;
}): RemoteOperatorState {
  const { settings, snapshot, onCommand } = input;
  const [status, setStatus] = useState<RemoteOperatorStatus>("desligado");
  const [mode, setMode] = useState<"nuvem" | "local" | null>(null);
  const [devices, setDevices] = useState<RemoteDeviceView[]>([]);
  const [audit, setAudit] = useState<RemoteAuditView[]>([]);
  const [pairingCode, setPairingCode] = useState<{
    code: string;
    expiresAt: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastCommand, setLastCommand] = useState<{
    at: number;
    label: string;
  } | null>(null);

  const [instanceId] = useState(() => newId("operador"));
  const snapshotRef = useRef(snapshot);
  const onCommandRef = useRef(onCommand);
  const settingsRef = useRef(settings);
  useEffect(() => {
    snapshotRef.current = snapshot;
    onCommandRef.current = onCommand;
    settingsRef.current = settings;
  }, [snapshot, onCommand, settings]);

  const appliedIdsRef = useRef<Set<string>>(new Set());
  // Saneamento P0-1: revogados nesta sessão — comando em trânsito
  // despachado antes da revogação não é aplicado ao chegar.
  const locallyRevokedRef = useRef<Set<string>>(new Set());
  const pendingConfirmRef = useRef<
    { id: string; result: "applied" | "expired" | "ignored" | "cancelled" }[]
  >([]);
  const forcePrincipalRef = useRef(false);
  const wasEnabledRef = useRef(false);
  const devicesJsonRef = useRef("");
  const auditJsonRef = useRef("");

  const applyDevices = useCallback(
    (nextDevices: RemoteDeviceView[], nextAudit: RemoteAuditView[]) => {
      const devicesJson = JSON.stringify(nextDevices);
      if (devicesJson !== devicesJsonRef.current) {
        devicesJsonRef.current = devicesJson;
        setDevices(nextDevices);
      }
      const auditJson = JSON.stringify(nextAudit);
      if (auditJson !== auditJsonRef.current) {
        auditJsonRef.current = auditJson;
        setAudit(nextAudit);
      }
    },
    [],
  );

  // Heartbeat enquanto ligado. Reconexão automática com espera maior
  // em erro; comando aplicado é confirmado no heartbeat seguinte
  // (ou no imediato, quando a fila traz comando novo).
  useEffect(() => {
    if (!settings.enabled) {
      if (wasEnabledRef.current) {
        wasEnabledRef.current = false;
        // Desligar corta as sessões no servidor na hora.
        void fetch(apiUrl("/api/remoto/operador"), { method: "DELETE" }).catch(
          () => undefined,
        );
      }
      return;
    }
    // Aplicativo Windows sem base de API (Fase 20): o remoto depende
    // do servidor da nuvem; declara em vez de bater numa rota local
    // inexistente a cada heartbeat.
    if (!cloudStatus().available) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- estado honesto do remoto sem nuvem no desktop
      setStatus("sem-servidor");
      setError(
        "Controle remoto indisponível no aplicativo Windows em modo local: ele depende da nuvem do LouvorPro, ainda não ligada para o desktop.",
      );
      return;
    }
    wasEnabledRef.current = true;
    let cancelled = false;
    let timer: number | undefined;

    const beat = async () => {
      let delay = HEARTBEAT_MS;
      try {
        const response = await fetch(apiUrl("/api/remoto/operador"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            instanceId,
            forcePrincipal: forcePrincipalRef.current,
            state: { ...snapshotRef.current, updatedAt: Date.now() },
            applied: pendingConfirmRef.current,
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
          pendingConfirmRef.current = [];
          setMode(data.mode);
          setError(null);
          setStatus(data.principal ? "principal" : "outra-aba");
          applyDevices(data.devices, data.audit);
          if (data.principal && data.commands.length > 0) {
            const now = Date.now();
            for (const command of data.commands) {
              if (
                shouldApplyCommand({
                  command,
                  appliedIds: appliedIdsRef.current,
                  now,
                  locallyRevokedDeviceIds: locallyRevokedRef.current,
                  devices: data.devices,
                })
              ) {
                appliedIdsRef.current.add(command.id);
                onCommandRef.current(command);
                setLastCommand({ at: now, label: auditLabel(command) });
                pendingConfirmRef.current.push({
                  id: command.id,
                  result: "applied",
                });
              } else {
                pendingConfirmRef.current.push({
                  id: command.id,
                  result: appliedIdsRef.current.has(command.id)
                    ? "ignored"
                    : locallyRevokedRef.current.has(command.deviceId)
                      ? "cancelled"
                      : "expired",
                });
              }
            }
            // Confirma já no próximo ciclo curto, sem esperar o ritmo.
            delay = 50;
          }
        }
      } catch {
        if (cancelled) return;
        // Sem servidor acessível (modo local sem rede/servidor):
        // declara o limite e segue tentando reconectar.
        setStatus("sem-servidor");
        setError(
          "Servidor do LouvorPro inacessível neste endereço. O controle remoto precisa do app rodando em servidor (nuvem ou rede da igreja).",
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
  }, [applyDevices, instanceId, settings.enabled]);

  // Código de pareamento some da tela ao expirar.
  useEffect(() => {
    if (!pairingCode) return;
    const remaining = Math.max(0, pairingCode.expiresAt - Date.now());
    const timer = window.setTimeout(() => setPairingCode(null), remaining);
    return () => window.clearTimeout(timer);
  }, [pairingCode]);

  const generateCode = useCallback(async () => {
    try {
      const response = await fetch(apiUrl("/api/remoto/pareamento"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      const data = (await response.json()) as {
        code: string;
        expiresAt: number;
      };
      setPairingCode({ code: data.code, expiresAt: data.expiresAt });
      setError(null);
    } catch {
      setError("Servidor inacessível para gerar o código de pareamento.");
    }
  }, []);

  const cancelCode = useCallback(async () => {
    setPairingCode(null);
    await fetch(apiUrl("/api/remoto/pareamento"), { method: "DELETE" }).catch(
      () => undefined,
    );
  }, []);

  const deviceAction = useCallback(
    async (
      deviceId: string,
      body: { action: string; role?: RemoteRole; sessionHours?: number },
    ) => {
      try {
        const response = await fetch(apiUrl(`/api/remoto/dispositivos/${deviceId}`), {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!response.ok) setError(await readError(response));
        else setError(null);
      } catch {
        setError("Servidor inacessível para atualizar o dispositivo.");
      }
    },
    [],
  );

  const approveDevice = useCallback(
    (deviceId: string, role: RemoteRole) =>
      deviceAction(deviceId, {
        action: "approve",
        role,
        sessionHours: settingsRef.current.sessionHours,
      }),
    [deviceAction],
  );
  const refuseDevice = useCallback(
    (deviceId: string) => {
      locallyRevokedRef.current.add(deviceId);
      return deviceAction(deviceId, { action: "refuse" });
    },
    [deviceAction],
  );
  const revokeDevice = useCallback(
    (deviceId: string) => {
      // Trava local imediata, antes mesmo da resposta do servidor.
      locallyRevokedRef.current.add(deviceId);
      return deviceAction(deviceId, { action: "revoke" });
    },
    [deviceAction],
  );
  const setDeviceRole = useCallback(
    (deviceId: string, role: RemoteRole) =>
      deviceAction(deviceId, { action: "setRole", role }),
    [deviceAction],
  );

  const assumePrincipal = useCallback(() => {
    forcePrincipalRef.current = true;
  }, []);

  const revokeAll = useCallback(async () => {
    // Revoga todos e libera o posto; o heartbeat seguinte retoma o
    // posto (o remoto continua ligado, só as sessões caem).
    for (const device of devices) locallyRevokedRef.current.add(device.id);
    await fetch(apiUrl("/api/remoto/operador"), { method: "DELETE" }).catch(
      () => undefined,
    );
    setPairingCode(null);
  }, [devices]);

  const projection: RemoteProjection = {
    connectedDevices: devices.filter(
      (device) => device.status === "approved" && device.connected,
    ).length,
    // Pedido pendente velho já foi limpo pelo servidor no heartbeat.
    pendingDevices: devices.filter((device) => device.status === "pending")
      .length,
    lastCommandAt: lastCommand?.at,
    lastCommandLabel: lastCommand?.label,
  };

  return {
    // Desligado manda no status exibido; ligando, o primeiro
    // heartbeat ainda não voltou = conectando.
    status: !settings.enabled
      ? "desligado"
      : status === "desligado"
        ? "conectando"
        : status,
    mode,
    devices,
    audit,
    pairingCode: settings.enabled ? pairingCode : null,
    error,
    projection,
    generateCode,
    cancelCode,
    approveDevice,
    refuseDevice,
    revokeDevice,
    setDeviceRole,
    assumePrincipal,
    revokeAll,
  };
}
