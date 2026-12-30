"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Select,
  StatusBadge,
} from "@/components/ui";
import { QrCode } from "@/components/follow/QrCode";
import { isDesktop } from "@/lib/platform/api";
import type { RemoteOperatorState } from "@/hooks/useRemoteOperator";
import {
  REMOTE_LIMITS,
  REMOTE_ROLE_DESCRIPTIONS,
  REMOTE_ROLE_LABELS,
  REMOTE_ROLES,
  withRemoteSettings,
} from "@/lib/remote";
import type { RemoteRole, Settings } from "@/lib/types";

/**
 * Controle remoto no painel do operador (Fase 12, decisão D21):
 * ligar/desligar (nasce desligado), gerar o código temporário de
 * pareamento, aprovar/recusar dispositivos com papel, trocar papel,
 * revogar na hora e ver a auditoria de comandos remotos.
 *
 * Sem servidor acessível (modo local sem rede) ou sem login na
 * nuvem, o painel declara o limite — o culto segue na mesma máquina.
 * O operador principal sempre manda mais: desligar corta todas as
 * sessões, e comando remoto passa pelos mesmos caminhos locais.
 */

const STATUS_LABELS: Record<RemoteOperatorState["status"], string> = {
  desligado: "Remoto desligado",
  conectando: "Conectando ao servidor…",
  principal: "Você é o operador principal",
  "outra-aba": "Outra aba é o operador principal",
  "precisa-login": "Precisa fazer login",
  "sem-servidor": "Sem servidor acessível",
  erro: "Erro no canal remoto",
};

function timeLabel(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function RemotePanel({
  settings,
  setSettings,
  remote,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  remote: RemoteOperatorState;
}) {
  const config = settings.remote;
  const [now, setNow] = useState(() => Date.now());
  const [roleDrafts, setRoleDrafts] = useState<Record<string, RemoteRole>>({});
  const [desktop, setDesktop] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- detecção da casca nativa no cliente
    setDesktop(isDesktop());
  }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const patch = (changes: Parameters<typeof withRemoteSettings>[1]) =>
    setSettings((current) => ({
      ...current,
      remote: withRemoteSettings(current.remote, changes),
    }));

  const pending = remote.devices.filter((device) => device.status === "pending");
  const approved = remote.devices.filter(
    (device) => device.status === "approved",
  );
  const codeRemainingSec = remote.pairingCode
    ? Math.max(0, Math.ceil((remote.pairingCode.expiresAt - now) / 1000))
    : 0;
  const remoteUrl = remote.url;
  const copyUrl = async () => {
    if (!remoteUrl) return;
    try {
      await navigator.clipboard.writeText(remoteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch { setCopied(false); }
  };

  return (
    <Card as="section" aria-label="Controle remoto" className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Controle remoto</CardTitle>
        <StatusBadge
          tone={
            remote.status === "principal"
              ? "sucesso"
              : remote.status === "desligado"
                ? "neutro"
                : "alerta"
          }
          pulsing={remote.status === "principal"}
          label={STATUS_LABELS[remote.status]}
        />
      </div>
      <p className="mt-2 max-w-3xl text-sm text-texto-suave">
        O celular do voluntário ou do ministro controla a projeção pelo
        servidor do próprio LouvorPro (nuvem ou servidor local na rede da
        igreja), sem serviço pago. Nada é aceito sem pareamento: código
        temporário de uso único, aprovação sua com papel, sessão com
        expiração e revogação imediata. Sem servidor acessível, o controle
        continua nesta máquina, como sempre.
      </p>
      {desktop && (
        <p className="mt-2 text-sm text-texto-suave">
          No aplicativo Windows, ative a rede local e conecte o celular ao
          mesmo Wi-Fi do PC. Não precisa de internet, conta ou servidor
          externo. Se o Windows solicitar, permita apenas redes privadas.
          Use uma rede de confiança (HTTP local sem criptografia).
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-4">
        <Button
          variant={config.enabled ? "danger" : "primary"}
          aria-pressed={config.enabled}
          onClick={() => patch({ enabled: !config.enabled })}
        >
          {config.enabled
            ? "Desligar e cortar sessões"
            : desktop ? "Ativar rede local — controle remoto" : "Ligar controle remoto"}
        </Button>
        <Select
          label="Papel padrão ao aprovar"
          value={config.defaultRole}
          onChange={(event) =>
            patch({ defaultRole: event.target.value as RemoteRole })
          }
        >
          {REMOTE_ROLES.map((role) => (
            <option key={role} value={role}>
              {REMOTE_ROLE_LABELS[role]}
            </option>
          ))}
        </Select>
        <Select
          label="Sessão remota dura"
          value={String(config.sessionHours)}
          onChange={(event) =>
            patch({ sessionHours: Number(event.target.value) })
          }
        >
          {[1, 2, 3, 4, 6, 8, 12].map((hours) => (
            <option key={hours} value={hours}>
              {hours}h
            </option>
          ))}
        </Select>
        {config.enabled && remote.mode && (
          <Badge tone="info">
            {remote.mode === "nuvem"
              ? "Servidor: nuvem (conta da igreja)"
              : "Servidor: local (rede da igreja)"}
          </Badge>
        )}
      </div>
      <p className="mt-2 text-sm text-texto-suave">
        {REMOTE_ROLE_DESCRIPTIONS[config.defaultRole]}
      </p>

      {config.enabled && remote.status === "precisa-login" && (
        <Alert tone="alerta" className="mt-4">
          Na nuvem, o controle remoto é ligado à conta da igreja: faça login
          no painel de conta acima para gerar códigos e aprovar dispositivos.
          Sem login, nenhum comando remoto é aceito.
        </Alert>
      )}
      {config.enabled && remote.status === "sem-servidor" && (
        <Alert tone="alerta" className="mt-4">
          {desktop
            ? remote.error || "Não foi possível iniciar a rede local. Confira a conexão privada e permita o app no Firewall do Windows, se solicitado."
            : "Este endereço não tem o servidor do LouvorPro respondendo. Use o app em servidor na nuvem ou na rede da igreja e abra o celular pelo mesmo endereço."}
        </Alert>
      )}
      {config.enabled && remote.status === "outra-aba" && (
        <Alert
          tone="info"
          className="mt-4"
          actions={
            <Button size="sm" onClick={remote.assumePrincipal}>
              Assumir nesta aba
            </Button>
          }
        >
          Outra aba/janela desta conta é o operador principal do remoto e é
          ela que aplica os comandos (para nada avançar em dobro). Assuma
          aqui se esta é a aba do culto.
        </Alert>
      )}
      {remote.error &&
        remote.status !== "precisa-login" &&
        remote.status !== "sem-servidor" && (
          <Alert tone="perigo" className="mt-4">
            {remote.error}
          </Alert>
        )}

      {config.enabled && remote.status === "principal" && (
        <>
          {remoteUrl && (
            <div className="mt-5 flex flex-wrap items-center gap-4 rounded-cartao border border-linha bg-superficie-fundo p-4">
              <QrCode value={remoteUrl} size={144} label="QR code do controle remoto" />
              <div className="min-w-64 flex-1">
                <p className="font-bold text-texto">Abrir controle remoto no celular</p>
                <p className="mt-1 text-sm text-texto-suave">
                  Aponte a câmera para o QR. O endereço não concede acesso:
                  gere o código de pareamento e aprove o aparelho abaixo.
                </p>
                <div className="mt-3 flex flex-wrap items-end gap-2">
                  <Input label="Endereço do controle remoto" value={remoteUrl}
                    readOnly onFocus={(event) => event.target.select()}
                    wrapperClassName="min-w-64 flex-1" />
                  <Button onClick={() => void copyUrl()}>{copied ? "Link copiado" : "Copiar link"}</Button>
                </div>
              </div>
            </div>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-4 rounded-cartao border border-linha bg-superficie-fundo p-4">
            {remote.pairingCode ? (
              <>
                <div>
                  <p className="text-xs font-bold tracking-wider text-texto-suave uppercase">
                    Código de pareamento (uso único)
                  </p>
                  <p
                    className="font-display text-5xl font-black tracking-[0.18em] text-dourado-luminoso"
                    aria-label={`Código ${remote.pairingCode.code}`}
                  >
                    {remote.pairingCode.code}
                  </p>
                  <p className="mt-1 text-sm text-texto-suave">
                    Expira em {Math.floor(codeRemainingSec / 60)}:
                    {String(codeRemainingSec % 60).padStart(2, "0")} · o
                    celular abre <strong className="text-texto">{remoteUrl ?? "o QR acima"}</strong>{" "}
                    e digita o código; você aprova aqui.
                  </p>
                </div>
                <Button onClick={() => void remote.cancelCode()}>
                  Cancelar código
                </Button>
              </>
            ) : (
              <>
                <div className="min-w-64 flex-1">
                  <p className="font-bold text-texto">Parear um celular</p>
                  <p className="text-sm text-texto-suave">
                    Gere o código, dite para o voluntário e aprove o
                    dispositivo aqui com o papel dele. O código vale{" "}
                    {REMOTE_LIMITS.pairingCodeMinutes.default} minutos e uma
                    única vez.
                  </p>
                </div>
                <Button
                  variant="primary"
                  onClick={() => void remote.generateCode()}
                >
                  Gerar código de pareamento
                </Button>
              </>
            )}
          </div>

          {pending.length > 0 && (
            <div className="mt-5">
              <h3 className="font-bold text-texto">
                Aguardando sua aprovação
              </h3>
              <ul className="mt-2 space-y-2">
                {pending.map((device) => {
                  const role = roleDrafts[device.id] ?? config.defaultRole;
                  return (
                    <li
                      key={device.id}
                      className="flex flex-wrap items-end gap-3 rounded-cartao border border-alerta/40 bg-alerta/5 p-3"
                    >
                      <div className="min-w-48 flex-1">
                        <p className="font-bold text-texto">{device.name}</p>
                        <p className="text-sm text-texto-suave">
                          Pediu acesso às {timeLabel(device.createdAt)} — sem
                          aprovação, ele não comanda nem vê a frase.
                        </p>
                      </div>
                      <Select
                        label="Papel"
                        value={role}
                        onChange={(event) =>
                          setRoleDrafts((current) => ({
                            ...current,
                            [device.id]: event.target.value as RemoteRole,
                          }))
                        }
                      >
                        {REMOTE_ROLES.map((candidate) => (
                          <option key={candidate} value={candidate}>
                            {REMOTE_ROLE_LABELS[candidate]}
                          </option>
                        ))}
                      </Select>
                      <Button
                        variant="primary"
                        onClick={() =>
                          void remote.approveDevice(device.id, role)
                        }
                      >
                        Aprovar
                      </Button>
                      <Button
                        variant="danger"
                        onClick={() => void remote.refuseDevice(device.id)}
                      >
                        Recusar
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          <div className="mt-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-bold text-texto">Dispositivos pareados</h3>
              {approved.length > 0 && (
                <Button size="sm" variant="danger" onClick={() => void remote.revokeAll()}>
                  Encerrar todas as sessões
                </Button>
              )}
            </div>
            {approved.length === 0 ? (
              <p className="mt-2 text-sm text-texto-suave">
                Nenhum dispositivo aprovado no momento.
              </p>
            ) : (
              <ul className="mt-2 space-y-2">
                {approved.map((device) => (
                  <li
                    key={device.id}
                    className="flex flex-wrap items-end gap-3 rounded-cartao border border-linha bg-superficie-fundo p-3"
                  >
                    <div className="min-w-48 flex-1">
                      <p className="flex flex-wrap items-center gap-2 font-bold text-texto">
                        {device.name}
                        <Badge tone={device.connected ? "sucesso" : "neutro"}>
                          {device.connected ? "conectado" : "sem sinal"}
                        </Badge>
                      </p>
                      <p className="text-sm text-texto-suave">
                        {REMOTE_ROLE_LABELS[device.role]}
                        {device.expiresAt
                          ? ` · sessão até ${timeLabel(device.expiresAt)}`
                          : ""}
                        {device.lastSeenAt
                          ? ` · visto às ${timeLabel(device.lastSeenAt)}`
                          : ""}
                      </p>
                    </div>
                    <Select
                      label="Papel"
                      value={device.role}
                      onChange={(event) =>
                        void remote.setDeviceRole(
                          device.id,
                          event.target.value as RemoteRole,
                        )
                      }
                    >
                      {REMOTE_ROLES.map((candidate) => (
                        <option key={candidate} value={candidate}>
                          {REMOTE_ROLE_LABELS[candidate]}
                        </option>
                      ))}
                    </Select>
                    <Button
                      variant="danger"
                      onClick={() => void remote.revokeDevice(device.id)}
                    >
                      Revogar
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="mt-5">
            <h3 className="font-bold text-texto">
              Auditoria de comandos remotos
            </h3>
            {remote.audit.length === 0 ? (
              <p className="mt-2 text-sm text-texto-suave">
                Nenhum comando remoto ainda neste servidor.
              </p>
            ) : (
              <ol className="mt-2 max-h-56 space-y-1 overflow-auto text-sm">
                {remote.audit.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 border-b border-linha/60 py-1"
                  >
                    <span className="text-texto-secundario">{entry.label}</span>
                    <span className="text-texto-suave">
                      {timeLabel(entry.createdAt)} ·{" "}
                      {entry.status === "applied"
                        ? "aplicado"
                        : entry.status === "queued"
                          ? "na fila"
                          : entry.status === "expired"
                            ? "expirou sem aplicar"
                            : entry.status === "cancelled"
                              ? "cancelado (revogação/desligamento)"
                              : entry.status === "rejected"
                                ? "recusado (sem permissão)"
                                : "ignorado"}
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <p className="mt-2 text-xs text-texto-suave">
              A auditoria guarda só quem, quando e o quê, por poucos dias —
              sem IP nem dados do aparelho além do nome informado.
            </p>
          </div>
        </>
      )}
    </Card>
  );
}
