"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { LogoSymbol } from "@/components/brand/Logo";
import { Alert, Badge, Button, Card, Input, StatusBadge } from "@/components/ui";
import {
  canRoleCommand,
  formatPairingCode,
  isValidPairingCode,
  normalizePairingCode,
  REMOTE_COMMAND_LABELS,
} from "@/lib/remote";
import type {
  RemoteCommandType,
  RemoteDeviceStatus,
  RemoteRole,
  RemoteStateSnapshot,
} from "@/lib/types";
import { apiUrl } from "@/lib/platform/api";

/**
 * Controle remoto no celular (Fase 12, decisão D21) — mobile-first
 * para o voluntário/ministro: frase atual/próxima grandes, avançar/
 * voltar enormes, itens do plano, emergência, tela preta e mensagem
 * do palco, tudo conforme o papel aprovado pelo operador principal.
 *
 * Sem pareamento aprovado nada responde: a tela pede o código
 * temporário, aguarda a aprovação e só então mostra os comandos.
 * Polling curto com reconexão automática; cada comando tem chave de
 * idempotência e sequência — retry de rede não avança duas vezes, e
 * a confirmação de aplicação volta no estado refletido.
 */

interface SessionResponse {
  status: RemoteDeviceStatus;
  deviceId: string;
  deviceName: string;
  role: RemoteRole;
  roleLabel: string;
  expiresAt: number | null;
  operatorOnline: boolean;
  state: RemoteStateSnapshot | null;
  lastCommand: {
    clientCommandId: string;
    status: "queued" | "applied" | "expired" | "ignored" | "rejected" | "cancelled";
    type: RemoteCommandType;
  } | null;
  serverTime: number;
}

type Phase =
  | "carregando"
  | "parear"
  | "aguardando"
  | "aprovado"
  | "recusado"
  | "revogado"
  | "expirado";

const POLL_MS = 1200;
const SEQ_STORAGE_KEY = "louvorpro.remoto.sequencia.v1";

async function readError(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as { error?: unknown };
    if (typeof data.error === "string" && data.error) return data.error;
  } catch {
    // corpo ilegível
  }
  return `O servidor respondeu ${response.status}.`;
}

function loadSeq(deviceId: string): number {
  try {
    const raw = window.localStorage.getItem(SEQ_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw) as { deviceId?: unknown; seq?: unknown };
    return parsed.deviceId === deviceId && typeof parsed.seq === "number"
      ? parsed.seq
      : 0;
  } catch {
    return 0;
  }
}

function saveSeq(deviceId: string, seq: number): void {
  try {
    window.localStorage.setItem(
      SEQ_STORAGE_KEY,
      JSON.stringify({ deviceId, seq }),
    );
  } catch {
    // sem armazenamento: a sequência vive na memória da tela
  }
}

export function RemoteControl() {
  const [phase, setPhase] = useState<Phase>("carregando");
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [code, setCode] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [pairing, setPairing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const [stageText, setStageText] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const seqRef = useRef(0);
  const lastSentRef = useRef<{ id: string; type: RemoteCommandType } | null>(
    null,
  );
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  const poll = useCallback(async (): Promise<boolean> => {
    try {
      const response = await fetch(apiUrl("/api/remoto/sessao"), {
        cache: "no-store",
      });
      if (response.status === 401) {
        setConnected(true);
        setSession(null);
        if (phaseRef.current !== "parear") setPhase("parear");
        return true;
      }
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await response.json()) as SessionResponse;
      setConnected(true);
      setSession(data);
      if (seqRef.current === 0) seqRef.current = loadSeq(data.deviceId);
      setPhase(
        data.status === "approved"
          ? "aprovado"
          : data.status === "pending"
            ? "aguardando"
            : data.status === "refused"
              ? "recusado"
              : data.status === "revoked"
                ? "revogado"
                : "expirado",
      );
      // Confirmação do último comando enviado por esta tela.
      const sent = lastSentRef.current;
      if (sent && data.lastCommand?.clientCommandId === sent.id) {
        if (data.lastCommand.status === "applied") {
          setFeedback(`${REMOTE_COMMAND_LABELS[sent.type]} aplicado.`);
          lastSentRef.current = null;
          if (typeof navigator !== "undefined" && "vibrate" in navigator) {
            navigator.vibrate(15);
          }
        } else if (data.lastCommand.status === "expired") {
          setFeedback(
            "O comando expirou sem aplicar (operador fora do ar). Tente de novo.",
          );
          lastSentRef.current = null;
        }
      }
      return true;
    } catch {
      setConnected(false);
      return false;
    }
  }, []);

  // Polling com reconexão automática (espera maior sem rede) e
  // retomada imediata ao voltar para a tela ou recuperar a conexão.
  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const loop = async () => {
      const ok = await poll();
      if (!cancelled) {
        timer = window.setTimeout(() => void loop(), ok ? POLL_MS : 3000);
      }
    };
    void loop();
    const wake = () => void poll();
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [poll]);

  // Tela acesa durante o culto enquanto aprovado (se o aparelho deixar).
  useEffect(() => {
    if (phase !== "aprovado" || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    navigator.wakeLock
      .request("screen")
      .then((sentinel) => {
        if (cancelled) void sentinel.release();
        else lock = sentinel;
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      void lock?.release().catch(() => undefined);
    };
  }, [phase]);

  const pair = async () => {
    if (!isValidPairingCode(code)) {
      setError("Confira o código: são 8 caracteres, como ABCD-EFGH.");
      return;
    }
    setPairing(true);
    setError(null);
    try {
      const response = await fetch(apiUrl("/api/remoto/parear"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalizePairingCode(code),
          deviceName: deviceName.trim() || undefined,
        }),
      });
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setCode("");
      seqRef.current = 0;
      setPhase("aguardando");
      void poll();
    } catch {
      setError(
        "Servidor inacessível. Confira se o celular está na mesma rede/servidor do operador.",
      );
    } finally {
      setPairing(false);
    }
  };

  const disconnect = async () => {
    await fetch(apiUrl("/api/remoto/sessao"), { method: "DELETE" }).catch(
      () => undefined,
    );
    setSession(null);
    setFeedback(null);
    setPhase("parear");
  };

  const sendCommand = useCallback(
    async (
      type: RemoteCommandType,
      payload?: { itemId?: string; text?: string },
    ) => {
      if (!session) return;
      seqRef.current += 1;
      const clientSeq = seqRef.current;
      saveSeq(session.deviceId, clientSeq);
      const clientCommandId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `remoto-${Date.now()}-${clientSeq}`;
      lastSentRef.current = { id: clientCommandId, type };
      setFeedback(`Enviando ${REMOTE_COMMAND_LABELS[type].toLowerCase()}…`);
      // Retry com a MESMA chave/sequência: o servidor deduplica, então
      // rede instável nunca avança duas vezes.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          const response = await fetch(apiUrl("/api/remoto/comando"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              clientCommandId,
              clientSeq,
              type,
              payload: payload ?? {},
            }),
          });
          if (response.ok) {
            setError(null);
            void poll();
            return;
          }
          setError(await readError(response));
          setFeedback(null);
          lastSentRef.current = null;
          void poll();
          return;
        } catch {
          if (attempt < 2) {
            await new Promise((resolve) =>
              window.setTimeout(resolve, 600 * (attempt + 1)),
            );
          }
        }
      }
      setConnected(false);
      setFeedback("Sem conexão para enviar. O comando não foi aplicado.");
      lastSentRef.current = null;
    },
    [poll, session],
  );

  const state = session?.state ?? null;
  const role = session?.role ?? "leitura";
  const can = (type: RemoteCommandType) =>
    phase === "aprovado" && canRoleCommand(role, type);

  return (
    <main id="conteudo-remoto" className="min-h-screen bg-noite px-4 py-6 text-texto">
      <a href="#conteudo-remoto" className="skip-link">
        Pular para o conteúdo
      </a>
      <div className="mx-auto w-full max-w-xl">
        <header className="mb-5 flex items-center justify-between gap-3">
          <h1 className="inline-flex items-center gap-2 font-display text-lg font-black">
            <LogoSymbol className="h-8 w-8" />
            LouvorPro Remoto
          </h1>
          <StatusBadge
            tone={connected ? "sucesso" : "perigo"}
            pulsing={connected}
            label={connected ? "conectado" : "sem conexão"}
          />
        </header>

        {phase === "carregando" && (
          <Card className="text-center">
            <p className="text-lg font-bold">Conectando ao servidor…</p>
            <p className="mt-1 text-sm text-texto-suave">
              Verificando se este aparelho já está pareado.
            </p>
          </Card>
        )}

        {phase === "parear" && (
          <Card>
            <h1 className="font-display text-2xl font-black">
              Parear este celular
            </h1>
            <p className="mt-2 text-sm text-texto-suave">
              Peça o código temporário ao operador principal (ele gera no
              painel “Controle remoto”) e digite aqui. Depois ele aprova
              este aparelho com o seu papel no culto. Sem código e sem
              aprovação, nenhum comando é aceito.
            </p>
            <div className="mt-5 space-y-4">
              <Input
                label="Código de pareamento"
                value={code}
                onChange={(event) =>
                  setCode(formatPairingCode(event.target.value))
                }
                placeholder="ABCD-EFGH"
                autoCapitalize="characters"
                autoComplete="one-time-code"
                inputMode="text"
                className="text-center font-display text-3xl font-black tracking-[0.2em] uppercase"
              />
              <Input
                label="Nome deste aparelho (opcional)"
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
                placeholder="Ex.: Celular do ministro"
                maxLength={60}
              />
              {error && <Alert tone="perigo">{error}</Alert>}
              {!connected && (
                <Alert tone="alerta">
                  Servidor inacessível neste endereço. O remoto precisa do
                  LouvorPro rodando em servidor (nuvem ou rede da igreja) —
                  abra pelo mesmo endereço que o operador usa.
                </Alert>
              )}
              <Button
                variant="primary"
                size="lg"
                className="w-full text-lg"
                loading={pairing}
                onClick={() => void pair()}
              >
                Pedir acesso ao operador
              </Button>
            </div>
          </Card>
        )}

        {phase === "aguardando" && (
          <Card className="text-center">
            <Badge tone="alerta">Aguardando aprovação</Badge>
            <h1 className="mt-3 font-display text-2xl font-black">
              Pedido enviado{session ? ` (${session.deviceName})` : ""}
            </h1>
            <p className="mt-2 text-sm text-texto-suave">
              O operador principal precisa aprovar este aparelho no painel
              dele e definir o seu papel. Esta tela entra sozinha quando ele
              aprovar — não feche.
            </p>
            <Button className="mt-5" onClick={() => void disconnect()}>
              Cancelar pedido
            </Button>
          </Card>
        )}

        {(phase === "recusado" || phase === "revogado" || phase === "expirado") && (
          <Card className="text-center">
            <Badge tone="perigo">
              {phase === "recusado"
                ? "Pedido recusado"
                : phase === "revogado"
                  ? "Acesso revogado"
                  : "Sessão expirada"}
            </Badge>
            <h1 className="mt-3 font-display text-2xl font-black">
              {phase === "expirado"
                ? "Sua sessão remota terminou"
                : "Este aparelho não tem acesso"}
            </h1>
            <p className="mt-2 text-sm text-texto-suave">
              {phase === "recusado"
                ? "O operador recusou o pareamento. Fale com ele e peça um código novo se for o caso."
                : phase === "revogado"
                  ? "O operador encerrou o acesso deste aparelho. Para voltar, peça um código novo."
                  : "A validade definida pelo operador acabou. Peça um código novo para parear de novo."}
            </p>
            <Button
              variant="primary"
              className="mt-5"
              onClick={() => void disconnect()}
            >
              Parear de novo
            </Button>
          </Card>
        )}

        {phase === "aprovado" && session && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge tone="dourado">{session.roleLabel}</Badge>
              <span className="text-sm text-texto-suave">
                {session.deviceName}
                {session.expiresAt
                  ? ` · até ${new Date(session.expiresAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
                  : ""}
              </span>
            </div>

            {!session.operatorOnline && (
              <Alert tone="alerta">
                Operador principal fora do ar no momento (aba fechada ou sem
                rede). Os comandos expiram sem aplicar até ele voltar — a
                frase abaixo pode estar desatualizada.
              </Alert>
            )}
            {state?.frozen && (
              <Alert tone="info">
                Projeção congelada pelo operador: o conteúdo do telão não
                muda até ele descongelar.
              </Alert>
            )}
            {state?.operatorMode === "preview" && role === "avancar" && (
              <Alert tone="info">
                Operador em modo prévia: avançar prepara a próxima frase e o
                telão muda quando ele enviar ao vivo.
              </Alert>
            )}
            {error && <Alert tone="perigo">{error}</Alert>}

            <Card className="text-center">
              <div aria-live="polite" aria-atomic="true">
              <p className="text-xs font-bold tracking-wider text-texto-suave uppercase">
                {state?.title || "LouvorPro"}
                {state?.section ? ` · ${state.section}` : ""}
              </p>
              {state?.emergency ? (
                <p className="mt-4 text-3xl font-black text-perigo-texto">
                  Tela de emergência no telão
                </p>
              ) : state?.displayMode === "black" ? (
                <p className="mt-4 text-3xl font-black">Tela preta no telão</p>
              ) : state?.displayMode === "logo" ? (
                <p className="mt-4 text-3xl font-black">Logo no telão</p>
              ) : state?.displayMode === "hidden" ? (
                <p className="mt-4 text-3xl font-black">Letras ocultas</p>
              ) : (
                <p className="mt-4 text-3xl leading-snug font-black sm:text-4xl">
                  {state?.phrase || "Aguardando o operador…"}
                </p>
              )}
              {state?.nextPhrase && (
                <p className="mt-5 text-lg text-texto-suave">
                  <span className="font-bold tracking-wider uppercase">
                    Próxima:{" "}
                  </span>
                  {state.nextPhrase}
                </p>
              )}
              </div>
              {feedback && (
                <p className="mt-4 text-sm font-bold text-dourado-luminoso" role="status">
                  {feedback}
                </p>
              )}
            </Card>

            {(can("next") || can("prev")) && (
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={!can("prev")}
                  onClick={() => void sendCommand("prev")}
                  className="min-h-28 touch-manipulation rounded-cartao border border-linha-forte bg-superficie-alta text-2xl font-black text-texto transition active:scale-[0.98] disabled:opacity-40"
                >
                  ← Voltar
                </button>
                <button
                  type="button"
                  disabled={!can("next")}
                  onClick={() => void sendCommand("next")}
                  className="min-h-28 touch-manipulation rounded-cartao bg-dourado text-2xl font-black text-sobre-dourado transition active:scale-[0.98] disabled:opacity-40"
                >
                  Avançar →
                </button>
              </div>
            )}

            {can("sendLive") && state?.operatorMode === "preview" && (
              <Button
                variant={state.pendingPreview ? "primary" : "secondary"}
                size="lg"
                className="w-full text-lg"
                onClick={() => void sendCommand("sendLive")}
              >
                {state.pendingPreview
                  ? "Enviar prévia ao vivo"
                  : "Prévia já está ao vivo"}
              </Button>
            )}

            {state && state.planItems.length > 0 && (
              <Card>
                <h2 className="font-display text-lg font-black">
                  Plano do culto
                </h2>
                <ol className="mt-3 space-y-2">
                  {state.planItems.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        disabled={!can("planItem")}
                        onClick={() =>
                          void sendCommand("planItem", { itemId: item.id })
                        }
                        aria-current={item.current ? "true" : undefined}
                        className={`flex min-h-11 w-full touch-manipulation items-center justify-between gap-3 rounded-cartao border px-4 py-3 text-left transition active:scale-[0.99] disabled:cursor-default ${
                          item.current
                            ? "border-dourado/60 bg-dourado/15 font-black text-dourado-luminoso"
                            : "border-linha bg-superficie-fundo text-texto-secundario"
                        }`}
                      >
                        <span>{item.title}</span>
                        <span className="text-xs font-bold tracking-wide uppercase">
                          {item.current ? "ao vivo" : item.kind}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
                {!can("planItem") && (
                  <p className="mt-2 text-xs text-texto-suave">
                    Seu papel acompanha o plano, mas só o operador completo
                    troca de item pelo remoto.
                  </p>
                )}
              </Card>
            )}

            {(can("stageMessage") || can("clearStageMessage")) && (
              <Card>
                <h2 className="font-display text-lg font-black">
                  Mensagem para o palco
                </h2>
                <p className="mt-1 text-sm text-texto-suave">
                  Aviso exclusivo do retorno da banda — a congregação não vê.
                </p>
                {state?.stageMessageText && (
                  <Alert tone="info" className="mt-3">
                    No palco agora: “{state.stageMessageText}”
                  </Alert>
                )}
                <div className="mt-3 space-y-3">
                  <Input
                    label="Texto do aviso"
                    value={stageText}
                    onChange={(event) => setStageText(event.target.value)}
                    placeholder="Ex.: Repete o refrão"
                    maxLength={240}
                  />
                  <div className="flex gap-3">
                    <Button
                      variant="primary"
                      className="flex-1"
                      disabled={!stageText.trim()}
                      onClick={() => {
                        void sendCommand("stageMessage", {
                          text: stageText.trim(),
                        });
                        setStageText("");
                      }}
                    >
                      Enviar ao palco
                    </Button>
                    <Button
                      onClick={() => void sendCommand("clearStageMessage")}
                    >
                      Limpar
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {(can("emergency") || can("black") || can("logo") || can("hidden")) && (
              <div className="grid grid-cols-2 gap-3">
                {can("emergency") && (
                  <button
                    type="button"
                    aria-pressed={state?.emergency === true}
                    onClick={() => void sendCommand("emergency")}
                    className={`min-h-20 touch-manipulation rounded-cartao border text-lg font-black transition active:scale-[0.98] ${
                      state?.emergency
                        ? "border-perigo bg-perigo text-white"
                        : "border-perigo/50 bg-perigo/10 text-perigo-texto"
                    }`}
                  >
                    Emergência
                  </button>
                )}
                {can("black") && (
                  <button
                    type="button"
                    aria-pressed={state?.displayMode === "black"}
                    onClick={() => void sendCommand("black")}
                    className={`min-h-20 touch-manipulation rounded-cartao border text-lg font-black transition active:scale-[0.98] ${
                      state?.displayMode === "black"
                        ? "border-dourado bg-dourado text-sobre-dourado"
                        : "border-linha-forte bg-superficie-alta text-texto"
                    }`}
                  >
                    Tela preta
                  </button>
                )}
                {can("logo") && (
                  <button
                    type="button"
                    aria-pressed={state?.displayMode === "logo"}
                    onClick={() => void sendCommand("logo")}
                    className={`min-h-20 touch-manipulation rounded-cartao border text-lg font-black transition active:scale-[0.98] ${
                      state?.displayMode === "logo"
                        ? "border-dourado bg-dourado text-sobre-dourado"
                        : "border-linha-forte bg-superficie-alta text-texto"
                    }`}
                  >
                    Logo
                  </button>
                )}
                {can("hidden") && (
                  <button
                    type="button"
                    aria-pressed={state?.displayMode === "hidden"}
                    onClick={() => void sendCommand("hidden")}
                    className={`min-h-20 touch-manipulation rounded-cartao border text-lg font-black transition active:scale-[0.98] ${
                      state?.displayMode === "hidden"
                        ? "border-dourado bg-dourado text-sobre-dourado"
                        : "border-linha-forte bg-superficie-alta text-texto"
                    }`}
                  >
                    Ocultar letras
                  </button>
                )}
              </div>
            )}

            {role === "leitura" && (
              <p className="text-center text-sm text-texto-suave">
                Papel somente leitura: acompanhe a frase atual e a próxima.
                Para comandar, peça ao operador um papel com comandos.
              </p>
            )}

            <Button className="w-full" onClick={() => void disconnect()}>
              Desconectar este aparelho
            </Button>
          </div>
        )}
      </div>
    </main>
  );
}
