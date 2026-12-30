"use client";

import { useState } from "react";
import { Alert, Badge, Button, Card, StatusBadge } from "@/components/ui";
import type { PendingConflict, StorageInfo } from "@/hooks/useAppState";
import {
  CONNECTION_LABELS,
  decideUpdateAction,
  describeConflict,
  describePending,
  describeSince,
  summarizeStorageUsage,
  type ConflictChoice,
  type ConnectionState,
  type PendingSummary,
  type SyncHistoryEntry,
  type SyncQueueState,
} from "@/lib/offline";
import type { Settings } from "@/lib/types";

const CONNECTION_TONES: Record<
  ConnectionState,
  "sucesso" | "perigo" | "alerta" | "info" | "neutro"
> = {
  online: "sucesso",
  offline: "perigo",
  "servidor-inacessivel": "alerta",
  "nuvem-desligada": "info",
  "sem-conta": "neutro",
  "desktop-local": "sucesso",
};

const HISTORY_LABELS: Record<SyncHistoryEntry["kind"], string> = {
  enviado: "Enviado",
  recebido: "Recebido",
  mesclado: "Mesclado",
  conflito: "Conflito",
  erro: "Erro",
  fila: "Fila",
  atualizacao: "Atualização",
  armazenamento: "Armazenamento",
};

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Painel offline/sincronização (Fase 14): estado de conexão honesto,
 * fila pendente, última sincronização, modo culto, atualização segura
 * do app, uso de armazenamento, resolução de conflitos e histórico —
 * tudo em linguagem simples para o voluntário.
 */
export function SyncPanel({
  connectionState,
  syncStatus,
  queue,
  pending,
  history,
  lastSyncAt,
  serviceMode,
  onToggleServiceMode,
  onSyncNow,
  pendingConflict,
  onResolveConflict,
  updateAvailable,
  updateDismissed,
  onApplyUpdate,
  onDismissUpdate,
  storageInfo,
  onPrepareOffline,
  onClearOldCaches,
  settings,
  setSettings,
  loggedIn,
}: {
  connectionState: ConnectionState;
  syncStatus: string;
  queue: SyncQueueState;
  pending: PendingSummary;
  history: SyncHistoryEntry[];
  lastSyncAt: string | null;
  serviceMode: boolean;
  onToggleServiceMode: (enabled: boolean) => void;
  onSyncNow: () => void;
  pendingConflict: PendingConflict | null;
  onResolveConflict: (
    choice: ConflictChoice | Record<string, ConflictChoice>,
  ) => void;
  updateAvailable: boolean;
  updateDismissed: boolean;
  onApplyUpdate: () => boolean;
  onDismissUpdate: () => void;
  storageInfo: StorageInfo | null;
  onPrepareOffline: () => Promise<boolean>;
  onClearOldCaches: () => Promise<number>;
  settings: Settings;
  setSettings: (update: (current: Settings) => Settings) => void;
  loggedIn: boolean;
}) {
  const [choiceState, setChoiceState] = useState<{
    key: string;
    choices: Record<string, ConflictChoice>;
  }>({ key: "", choices: {} });
  const [preparing, setPreparing] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [prepareNotice, setPrepareNotice] = useState<string | null>(null);
  const conflictKey = pendingConflict
    ? pendingConflict.conflicts.map((item) => item.key).join("|")
    : "";
  // Escolhas valem só para este conflito; conflito novo começa limpo.
  const choices =
    choiceState.key === conflictKey ? choiceState.choices : {};
  const setChoices = (
    update: (
      current: Record<string, ConflictChoice>,
    ) => Record<string, ConflictChoice>,
  ) => setChoiceState({ key: conflictKey, choices: update(choices) });

  const connection = CONNECTION_LABELS[connectionState];
  const desktopLocal = connectionState === "desktop-local";
  const updateAction = decideUpdateAction({
    updateAvailable,
    serviceMode,
    userConfirmed: false,
    dismissed: updateDismissed,
  });
  const storage = storageInfo
    ? summarizeStorageUsage(storageInfo)
    : null;
  const [now] = useState(() => Date.now());
  const allChosen =
    pendingConflict !== null &&
    pendingConflict.conflicts.every((item) => choices[item.key]);

  return (
    <Card className="mb-6 px-5 py-4">
      <div className="flex flex-wrap items-center gap-3">
        <StatusBadge
          tone={CONNECTION_TONES[connectionState]}
          pulsing={connectionState === "online"}
          label={connection.label}
        />
        {serviceMode && <Badge tone="dourado">Modo culto ativo</Badge>}
        {pending.count > 0 && (
          <Badge tone="alerta">
            {pending.count === 1
              ? "1 pendência"
              : `${pending.count} pendências`}
          </Badge>
        )}
        {updateAction === "indicador-discreto" && (
          <Badge tone="info">Nova versão aguardando</Badge>
        )}
        <p className="min-w-0 flex-1 text-sm text-texto-secundario">
          {connection.description}
        </p>
        <Button
          size="sm"
          variant={serviceMode ? "primary" : "secondary"}
          aria-pressed={serviceMode}
          onClick={() => onToggleServiceMode(!serviceMode)}
        >
          {serviceMode ? "Sair do modo culto" : "Ativar modo culto"}
        </Button>
      </div>

      {updateAction === "mostrar-banner" && (
        <Alert
          tone="info"
          className="mt-4"
          title="Nova versão do LouvorPro disponível — atualizar quando puder."
          actions={
            <>
              <Button variant="primary" size="sm" onClick={onApplyUpdate}>
                Atualizar agora
              </Button>
              <Button size="sm" onClick={onDismissUpdate}>
                Depois do culto
              </Button>
            </>
          }
        >
          A atualização nunca entra sozinha no meio do culto. Seus dados
          locais são preservados.
        </Alert>
      )}

      <div className="mt-4 grid gap-3 text-sm text-texto-secundario sm:grid-cols-2 lg:grid-cols-4">
        <p>
          <strong className="text-texto">Armazenamento de dados:</strong> {desktopLocal ? "Neste computador" : syncStatus}
        </p>
        <p>
          <strong className="text-texto">Última sincronização:</strong>{" "}
          {desktopLocal ? "nuvem não configurada" : lastSyncAt
            ? `${describeSince(lastSyncAt, now)} (${formatTime(lastSyncAt)})`
            : "nunca neste aparelho"}
        </p>
        <p>
          <strong className="text-texto">Pendências:</strong>{" "}
          {describePending(queue, now)}
        </p>
        <p>
          <strong className="text-texto">Armazenamento:</strong>{" "}
          {storage
            ? storage.label
            : "calculando o uso neste aparelho…"}
          {storageInfo &&
            (storageInfo.indexedDbAvailable
              ? " Cópia durável ativa (IndexedDB)."
              : " Sem IndexedDB neste navegador: vale só o armazenamento local.")}
          {storage?.warning &&
            " Perto do limite — exporte um backup e limpe caches antigos."}
        </p>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!desktopLocal && <Button size="sm" onClick={onSyncNow} disabled={!loggedIn}>
          Sincronizar agora
        </Button>}
        <Button
          size="sm"
          loading={preparing}
          onClick={async () => {
            setPreparing(true);
            try {
              const ok = await onPrepareOffline();
              setPrepareNotice(
                ok
                  ? "Pronto: app e Bíblia guardados para abrir sem internet."
                  : desktopLocal ? "Não consegui preparar todos os recursos locais. Confira a biblioteca e a Bíblia antes do culto." : "Não consegui preparar agora. Abra o app com internet antes do culto e tente de novo.",
              );
            } finally {
              setPreparing(false);
            }
          }}
        >
          Preparar para offline
        </Button>
        <Button
          size="sm"
          loading={clearing}
          onClick={async () => {
            setClearing(true);
            try {
              await onClearOldCaches();
            } finally {
              setClearing(false);
            }
          }}
        >
          Limpar caches antigos
        </Button>
        {!desktopLocal && <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-texto-secundario">
          <input
            type="checkbox"
            className="h-4 w-4 accent-dourado"
            checked={settings.sync.autoSync}
            onChange={(event) =>
              setSettings((current) => ({
                ...current,
                sync: { ...current.sync, autoSync: event.target.checked },
              }))
            }
          />
          Sincronizar automaticamente ao reconectar
        </label>}
      </div>
      {prepareNotice && (
        <p className="mt-2 text-sm text-texto-secundario">{prepareNotice}</p>
      )}
      <p className="mt-2 text-sm text-texto-suave">
        Modo culto: durante o uso ao vivo, atualização do app e avisos
        que não são do culto ficam só no indicador discreto — nada
        interrompe a projeção. Biblioteca, plano, Bíblia, temas e todas
        as saídas funcionam sem internet depois do preparo.
      </p>

      {pendingConflict && serviceMode && (
        <p className="mt-3 text-sm text-alerta-texto">
          Edição simultânea aguardando sua escolha — resolva ao sair do
          modo culto. Nada foi sobrescrito.
        </p>
      )}

      {pendingConflict && !serviceMode && (
        <Alert
          tone="alerta"
          className="mt-4"
          title="Edição simultânea: escolha qual versão manter"
        >
          <p>
            {pendingConflict.source === "aba"
              ? "Outra aba alterou o mesmo item ao mesmo tempo."
              : "Outro aparelho alterou o mesmo item antes de sincronizar."}{" "}
            Nada foi sobrescrito. Itens diferentes já foram mesclados
            sozinhos; só estes precisam da sua escolha:
          </p>
          <ul className="mt-3 grid gap-3">
            {pendingConflict.conflicts.map((item) => (
              <li
                key={item.key}
                className="rounded-cartao border border-linha bg-superficie px-3 py-2"
              >
                <p className="font-semibold text-texto">
                  {describeConflict(
                    item,
                    pendingConflict.source === "aba"
                      ? "na outra aba"
                      : "no outro aparelho",
                  )}
                </p>
                <p className="text-xs text-texto-suave">
                  {item.localUpdatedAt &&
                    `Aqui: ${formatTime(item.localUpdatedAt)}`}
                  {item.localUpdatedAt && item.remoteUpdatedAt && " · "}
                  {item.remoteUpdatedAt &&
                    `Outro lado: ${formatTime(item.remoteUpdatedAt)}`}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {(
                    [
                      ["local", "Manter minha versão"],
                      ["remote", "Usar a outra versão"],
                      ["merge", "Mesclar (fica a mais recente)"],
                    ] as [ConflictChoice, string][]
                  ).map(([choice, label]) => (
                    <Button
                      key={choice}
                      size="sm"
                      variant={
                        choices[item.key] === choice ? "primary" : "secondary"
                      }
                      aria-pressed={choices[item.key] === choice}
                      onClick={() =>
                        setChoices((current) => ({
                          ...current,
                          [item.key]: choice,
                        }))
                      }
                    >
                      {label}
                    </Button>
                  ))}
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!allChosen}
              onClick={() => onResolveConflict(choices)}
            >
              Aplicar escolhas
            </Button>
            <Button size="sm" onClick={() => onResolveConflict("merge")}>
              Mesclar tudo que for seguro
            </Button>
            <Button size="sm" onClick={() => onResolveConflict("local")}>
              Manter tudo daqui
            </Button>
            <Button size="sm" onClick={() => onResolveConflict("remote")}>
              Usar tudo do outro lado
            </Button>
          </div>
        </Alert>
      )}

      {history.length > 0 && (
        <details className="mt-4 text-sm text-texto-secundario">
          <summary className="cursor-pointer font-semibold text-texto">
            Histórico de sincronização e erros
          </summary>
          <ul className="mt-2 grid gap-1.5">
            {history.slice(0, 12).map((entry) => (
              <li key={entry.id} className="flex flex-wrap gap-x-2">
                <span className="text-texto-suave">{formatTime(entry.at)}</span>
                <Badge
                  tone={
                    entry.kind === "erro" || entry.kind === "conflito"
                      ? "alerta"
                      : entry.kind === "enviado" || entry.kind === "mesclado"
                        ? "sucesso"
                        : "neutro"
                  }
                >
                  {HISTORY_LABELS[entry.kind]}
                </Badge>
                <span>{entry.message}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Card>
  );
}
