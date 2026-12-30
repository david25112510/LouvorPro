"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Stage } from "@/components/Stage";
import {
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Select,
  StatusBadge,
  Textarea,
} from "@/components/ui";
import {
  OUTPUT_CONNECTION_LABELS,
  type OutputConnection,
} from "@/lib/outputs";
import {
  formatElapsed,
  formatEstimate,
  isOvertime,
  itemElapsedMs,
  serviceElapsedMs,
  STAGE_LAYOUT_DESCRIPTIONS,
  STAGE_LAYOUT_LABELS,
  STAGE_LAYOUTS,
  stageMessageRemainingSec,
  withStageMonitorSettings,
} from "@/lib/stage-monitor";
import type {
  ProjectionState,
  ServiceTimerState,
  Settings,
  StageLayout,
  StageMessage,
} from "@/lib/types";

/**
 * Retorno do palco no painel do operador (Fase 11, decisão D20):
 * enviar aviso rápido para a banda (texto livre ou mensagem pronta de
 * um toque, com expiração configurável e botão de limpar), escolher
 * o layout salvo da saída palco, editar as mensagens prontas e
 * comandar o cronômetro do culto/item.
 *
 * A mensagem NUNCA aparece no telão, na transmissão ou no celular —
 * só na janela /projecao/palco (isolamento em lib/stage-monitor.ts).
 * A prévia compacta abaixo é a própria saída palco em miniatura.
 */

const TOGGLES: {
  key:
    | "showClock"
    | "showTimer"
    | "showNextItem"
    | "showKeyBpm"
    | "showSection"
    | "overtimeAlert"
    | "showChords";
  label: string;
}[] = [
  { key: "showClock", label: "Relógio" },
  { key: "showTimer", label: "Cronômetro do culto/item" },
  { key: "showNextItem", label: "Próximo item do plano" },
  { key: "showKeyBpm", label: "Tom e BPM" },
  { key: "showSection", label: "Seção atual/próxima" },
  { key: "overtimeAlert", label: "Alerta ao estourar o tempo" },
  { key: "showChords", label: "Cifras para os músicos" },
];

export function StageMonitorPanel({
  settings,
  setSettings,
  liveState,
  stageMessage,
  onSendStageMessage,
  onClearStageMessage,
  serviceTimer,
  onTimerCommand,
  stageConnection,
  onOpenStage,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  liveState: ProjectionState;
  stageMessage: StageMessage | null;
  onSendStageMessage: (text: string) => void;
  onClearStageMessage: () => void;
  serviceTimer: ServiceTimerState;
  onTimerCommand: (command: "start" | "pause" | "reset") => void;
  stageConnection: OutputConnection;
  onOpenStage: () => void;
}) {
  const config = settings.stageMonitor;
  const [freeText, setFreeText] = useState("");
  const [editingQuick, setEditingQuick] = useState(false);
  const [quickDraft, setQuickDraft] = useState("");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const patch = (changes: Parameters<typeof withStageMonitorSettings>[1]) =>
    setSettings((current) => ({
      ...current,
      stageMonitor: withStageMonitorSettings(current.stageMonitor, changes),
    }));

  const sendFree = () => {
    if (!freeText.trim()) return;
    onSendStageMessage(freeText);
    setFreeText("");
  };

  const remainingSec = stageMessageRemainingSec(stageMessage, now);
  const serviceMs = serviceElapsedMs(serviceTimer, now);
  const itemMs = itemElapsedMs(serviceTimer, now);
  const estimatedTotalSec = liveState.stage?.estimatedTotalSec;
  const estimatedItemSec = liveState.stage?.estimatedItemSec;
  const serviceOver =
    config.overtimeAlert && isOvertime(serviceMs, estimatedTotalSec);
  const itemOver = config.overtimeAlert && isOvertime(itemMs, estimatedItemSec);

  return (
    <Card as="section" aria-label="Retorno do palco" className="mt-6">
      <div className="flex flex-wrap items-center gap-3">
        <CardTitle>Retorno do palco</CardTitle>
        <StatusBadge
          tone={
            stageConnection === "conectada"
              ? "sucesso"
              : stageConnection === "reconectando"
                ? "alerta"
                : "neutro"
          }
          pulsing={stageConnection === "conectada"}
          label={`Palco: ${OUTPUT_CONNECTION_LABELS[stageConnection]}`}
        />
        <span className="ml-auto">
          <Button size="sm" onClick={onOpenStage}>
            Abrir retorno do palco
          </Button>
        </span>
      </div>
      <p className="mt-2 text-sm text-texto-suave">
        A janela <strong>/projecao/palco</strong> é o monitor da banda:
        frase atual e próxima, seção, tom/BPM, relógio e cronômetro em
        fonte enorme. Os avisos abaixo aparecem <strong>só nela</strong>{" "}
        — nunca no telão, na transmissão ou no celular.
      </p>

      <div className="mt-4 grid items-start gap-6 lg:grid-cols-2">
        <div>
          <h3 className="font-bold text-texto">Aviso rápido para a banda</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {config.quickMessages.map((message) => (
              <Button
                key={message}
                size="sm"
                onClick={() => onSendStageMessage(message)}
              >
                {message}
              </Button>
            ))}
            {config.quickMessages.length === 0 && (
              <p className="text-sm text-texto-suave">
                Nenhuma mensagem pronta — edite abaixo ou digite o aviso.
              </p>
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Input
              label="Aviso livre"
              placeholder="Ex.: repete a ponte mais uma vez"
              value={freeText}
              maxLength={240}
              wrapperClassName="min-w-56 flex-1"
              onChange={(event) => setFreeText(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") sendFree();
              }}
            />
            <Button variant="primary" onClick={sendFree} disabled={!freeText.trim()}>
              Enviar ao palco
            </Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label
              htmlFor="duracao-aviso-palco"
              className="flex items-center gap-2 text-sm font-semibold"
            >
              Fica em destaque por
              <input
                id="duracao-aviso-palco"
                type="range"
                min={5}
                max={300}
                step={5}
                value={config.messageDurationSec}
                onChange={(event) =>
                  patch({ messageDurationSec: Number(event.target.value) })
                }
                className="w-32 accent-dourado"
              />
              <span className="text-texto-suave">
                {config.messageDurationSec}s
              </span>
            </label>
            {stageMessage && remainingSec > 0 ? (
              <span className="flex items-center gap-2">
                <Badge tone="alerta">
                  No palco: “{stageMessage.text}” · sai em {remainingSec}s
                </Badge>
                <Button size="sm" variant="danger" onClick={onClearStageMessage}>
                  Limpar aviso
                </Button>
              </span>
            ) : (
              <span className="text-sm text-texto-suave">
                Nenhum aviso no palco agora.
              </span>
            )}
          </div>

          <div className="mt-4">
            {editingQuick ? (
              <div>
                <Textarea
                  label="Mensagens prontas (uma por linha)"
                  hint="Até 24 mensagens de 120 caracteres. Ficam salvas e viajam no backup."
                  value={quickDraft}
                  rows={6}
                  onChange={(event) => setQuickDraft(event.target.value)}
                />
                <div className="mt-2 flex gap-2">
                  <Button
                    size="sm"
                    variant="primary"
                    onClick={() => {
                      patch({
                        quickMessages: quickDraft
                          .split("\n")
                          .map((line) => line.trim())
                          .filter(Boolean),
                      });
                      setEditingQuick(false);
                    }}
                  >
                    Salvar mensagens
                  </Button>
                  <Button size="sm" onClick={() => setEditingQuick(false)}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  setQuickDraft(config.quickMessages.join("\n"));
                  setEditingQuick(true);
                }}
              >
                Editar mensagens prontas
              </Button>
            )}
          </div>

          <h3 className="mt-6 font-bold text-texto">Cronômetro do culto</h3>
          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
            <span
              className={`text-2xl font-black tabular-nums ${
                serviceOver ? "text-perigo-texto" : "text-texto"
              }`}
            >
              Culto {formatElapsed(serviceMs)}
              {estimatedTotalSec ? (
                <span className="text-base font-semibold text-texto-suave">
                  {" "}
                  {formatEstimate(estimatedTotalSec)}
                </span>
              ) : null}
            </span>
            <span
              className={`text-2xl font-black tabular-nums ${
                itemOver ? "text-perigo-texto" : "text-texto"
              }`}
            >
              Item {formatElapsed(itemMs)}
              {estimatedItemSec ? (
                <span className="text-base font-semibold text-texto-suave">
                  {" "}
                  {formatEstimate(estimatedItemSec)}
                </span>
              ) : null}
            </span>
            {(serviceOver || itemOver) && (
              <Badge tone="perigo">Tempo estimado estourado</Badge>
            )}
            {serviceTimer.status === "paused" && (
              <Badge tone="neutro">Pausado</Badge>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={serviceTimer.status === "running"}
              onClick={() => onTimerCommand("start")}
            >
              {serviceTimer.status === "paused"
                ? "Retomar"
                : "Iniciar cronômetro"}
            </Button>
            <Button
              size="sm"
              disabled={serviceTimer.status !== "running"}
              onClick={() => onTimerCommand("pause")}
            >
              Pausar
            </Button>
            <Button size="sm" onClick={() => onTimerCommand("reset")}>
              Zerar
            </Button>
          </div>
          <p className="mt-2 text-sm text-texto-suave">
            O tempo do item recomeça quando o item ao vivo muda; as
            estimativas vêm das durações do plano do culto. O alerta de
            estouro aparece só aqui e no retorno — nunca no telão.
          </p>
        </div>

        <div>
          <h3 className="font-bold text-texto">Layout do retorno</h3>
          <Select
            label="Layout salvo da saída palco"
            value={config.layout}
            wrapperClassName="mt-2"
            onChange={(event) =>
              patch({ layout: event.target.value as StageLayout })
            }
          >
            {STAGE_LAYOUTS.map((layout) => (
              <option key={layout} value={layout}>
                {STAGE_LAYOUT_LABELS[layout]}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-sm text-texto-suave">
            {STAGE_LAYOUT_DESCRIPTIONS[config.layout]} Proporção, área
            segura, espelhamento e escala de fonte da saída palco ficam
            em “Saídas de projeção”, abaixo.
          </p>
          <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {TOGGLES.map((toggle) => (
              <label
                key={toggle.key}
                className="flex items-center gap-2 text-sm font-semibold text-texto-secundario"
              >
                <input
                  type="checkbox"
                  checked={config[toggle.key] ?? toggle.key === "showChords"}
                  onChange={(event) =>
                    patch({ [toggle.key]: event.target.checked })
                  }
                  className="h-4 w-4 accent-dourado"
                />
                {toggle.label}
              </label>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-texto-secundario">
              Transpor cifra (só exibição):
            </span>
            <Button
              size="sm"
              aria-label="Transpor cifra meio tom abaixo"
              onClick={() =>
                patch({
                  chordTranspose: (config.chordTranspose ?? 0) - 1,
                })
              }
            >
              − meio tom
            </Button>
            <span className="min-w-16 text-center font-bold text-texto tabular-nums">
              {(config.chordTranspose ?? 0) > 0 ? "+" : ""}
              {config.chordTranspose ?? 0} semitons
            </span>
            <Button
              size="sm"
              aria-label="Transpor cifra meio tom acima"
              onClick={() =>
                patch({
                  chordTranspose: (config.chordTranspose ?? 0) + 1,
                })
              }
            >
              + meio tom
            </Button>
            {(config.chordTranspose ?? 0) !== 0 && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => patch({ chordTranspose: 0 })}
              >
                Voltar ao tom original
              </Button>
            )}
          </div>
          <p className="mt-1 text-sm text-texto-suave">
            A transposição vale para o retorno de palco e para a cifra
            no celular do músico. A música salva não muda.
          </p>
          <div
            className="relative mt-4 aspect-video overflow-hidden rounded-cartao border border-linha-forte shadow-elevado"
            aria-label="Prévia do retorno do palco"
          >
            <Stage
              state={liveState}
              pulse={{ strength: 0, seq: 0 }}
              compact
              role="stage"
              output={settings.outputs.stage}
            />
            <span className="absolute top-3 left-3 z-10">
              <Badge tone="dourado">Retorno do palco</Badge>
            </span>
          </div>
        </div>
      </div>
    </Card>
  );
}
