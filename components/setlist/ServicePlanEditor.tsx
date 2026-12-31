"use client";

import { checkImportFileSize } from "@/lib/file-import";

/**
 * Editor do plano do culto (Fase 6): cultos nomeados/datados, modelos,
 * histórico de realizados e itens além de música (versículo, aviso,
 * mídia por referência, contagem, relógio, tela preta, logo,
 * personalizado), com blocos, duração total, arrastar-e-soltar (com
 * botões ↑/↓ como alternativa acessível) e exportação/impressão.
 *
 * Só apresentação: as regras vivem em lib/service-plan.ts.
 */

import { useMemo, useRef, useState } from "react";
import { downloadTextFile } from "@/components/library/download";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Textarea,
} from "@/components/ui";
import { isActiveSong } from "@/lib/library";
import {
  PLAN_GROUPS,
  PLAN_ITEM_TYPE_LABELS,
  SERVICE_TYPE_LABELS,
  completedServices,
  createPlanItem,
  createServicePlan,
  duplicatePlanItem,
  duplicateServicePlan,
  formatPlanDuration,
  groupPlanItems,
  isPlanItemAvailable,
  markServiceCompleted,
  movePlanItemById,
  parseServicePlanExport,
  planItemDurationSec,
  planItemTitle,
  removePlanItem,
  reorderPlanItems,
  serializeServicePlan,
  serviceAsTemplate,
  serviceFromTemplate,
  servicePlanToText,
  songPlanItem,
  templateServices,
  totalDurationSec,
  upcomingServices,
  validateMediaRef,
} from "@/lib/service-plan";
import { ThemePicker } from "@/components/themes/ThemePicker";
import {
  encodeLocalMediaRef,
  mediaAssetSummary,
  mediaKindOf,
  MEDIA_FIT_LABELS,
  parseLocalMediaRef,
  withLocalMediaOptions,
  type MediaAsset,
} from "@/lib/media-library";
import { builtinThemeIndex, isBuiltinThemeId } from "@/lib/theme-studio";
import {
  checkServiceReadiness,
  readinessSummary,
  type ReadinessIssue,
} from "@/lib/readiness";
import { validatePixKey } from "@/lib/pix-event";
import type {
  CustomTheme,
  MediaFit,
  PlanItem,
  PlanItemType,
  ServicePlan,
  ServiceType,
  Song,
  TransitionType,
} from "@/lib/types";

type Filter = "proximos" | "modelos" | "historico" | "todos";

const FILTER_LABELS: Record<Filter, string> = {
  proximos: "Próximos",
  modelos: "Modelos",
  historico: "Histórico",
  todos: "Todos",
};

function serviceWhen(service: ServicePlan): string {
  if (service.isTemplate) return "Modelo";
  if (!service.date) return "Sem data";
  const [year, month, day] = service.date.split("-");
  const date = `${day}/${month}/${year}`;
  return service.time ? `${date} · ${service.time}` : date;
}

export function ServicePlanEditor({
  songs,
  services,
  activeServiceId,
  onChange,
  onStart,
  customThemes,
  onBeforeDestructive,
  mediaAssets = [],
  mediaLoaded = true,
  onOpenMediaLibrary,
  themeContrastRatio,
  churchPixKey,
}: {
  songs: Song[];
  services: ServicePlan[];
  activeServiceId: string | null;
  onChange: (services: ServicePlan[], activeServiceId: string | null) => void;
  onStart: (serviceId: string, itemId: string | null) => void;
  /** Fase 8: temas da igreja para culto/item. */
  customThemes: readonly CustomTheme[];
  /**
   * Fase 19: cria ponto de restauração antes de excluir o culto;
   * false = operador desistiu sem rede local.
   */
  onBeforeDestructive?: () => boolean;
  /** D33: mídia da biblioteca deste computador para o item de imagem/vídeo. */
  mediaAssets?: readonly MediaAsset[];
  mediaLoaded?: boolean;
  onOpenMediaLibrary?: () => void;
  /** D40: contraste do tema padrão, para a checagem pré-culto. */
  themeContrastRatio?: number;
  churchPixKey?: string;
}) {
  const [filter, setFilter] = useState<Filter>("proximos");
  const [selectedId, setSelectedId] = useState<string | null>(activeServiceId);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [newItemType, setNewItemType] = useState<PlanItemType>("song");
  const [newSongId, setNewSongId] = useState("");
  const [dragItemId, setDragItemId] = useState<string | null>(null);
  const [readiness, setReadiness] = useState<ReadinessIssue[] | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const selected =
    services.find((service) => service.id === selectedId) ??
    services.find((service) => service.id === activeServiceId) ??
    services[0] ??
    null;

  const listed = useMemo(() => {
    switch (filter) {
      case "proximos":
        return upcomingServices(services);
      case "modelos":
        return templateServices(services);
      case "historico":
        return completedServices(services);
      case "todos":
        return services;
    }
  }, [filter, services]);

  const activeSongs = songs.filter(isActiveSong);

  const replace = (next: ServicePlan, nextActive = activeServiceId) => {
    onChange(
      services.map((service) => (service.id === next.id ? next : service)),
      nextActive,
    );
  };

  const updateSelected = (patch: Partial<ServicePlan>) => {
    if (!selected) return;
    replace({
      ...selected,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  };

  const updateItem = (itemId: string, patch: Partial<PlanItem>) => {
    if (!selected) return;
    replace({
      ...selected,
      items: selected.items.map((item) =>
        item.id === itemId ? { ...item, ...patch } : item,
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const addService = (service: ServicePlan, activate = false) => {
    onChange(
      [...services, service],
      activate ? service.id : activeServiceId,
    );
    setSelectedId(service.id);
    setFilter(service.isTemplate ? "modelos" : "proximos");
  };

  const newService = () => {
    addService(
      createServicePlan({ name: "Novo culto", type: "domingo-noite" }),
      services.length === 0,
    );
  };

  const deleteSelected = () => {
    if (!selected) return;
    const confirmed = window.confirm(
      `Excluir o culto “${selected.name}” e seus ${selected.items.length} item(ns)?\n\nUm ponto de restauração local guarda o estado atual antes; para uma cópia fora daqui, exporte o plano em JSON ou salve como modelo.`,
    );
    if (!confirmed) return;
    if (!(onBeforeDestructive?.() ?? true)) return;
    const remaining = services.filter((service) => service.id !== selected.id);
    const nextActive =
      activeServiceId === selected.id
        ? (remaining.find((service) => !service.isTemplate)?.id ?? null)
        : activeServiceId;
    onChange(remaining, nextActive);
    setSelectedId(nextActive ?? remaining[0]?.id ?? null);
    setFeedback({ kind: "ok", message: `Culto “${selected.name}” excluído.` });
  };

  const addItem = () => {
    if (!selected) return;
    let item: PlanItem;
    if (newItemType === "song") {
      const song =
        activeSongs.find((candidate) => candidate.id === newSongId) ??
        activeSongs[0];
      if (!song) {
        setFeedback({
          kind: "erro",
          message: "Cadastre uma música ativa na biblioteca primeiro.",
        });
        return;
      }
      item = songPlanItem(song);
    } else {
      item = createPlanItem({
        type: newItemType,
        title: PLAN_ITEM_TYPE_LABELS[newItemType],
        countdownSec: newItemType === "countdown" ? 300 : undefined,
        durationSec: newItemType === "countdown" ? 300 : undefined,
      });
    }
    replace({
      ...selected,
      items: [...selected.items, item],
      updatedAt: new Date().toISOString(),
    });
    setEditingItemId(item.id);
  };

  const importPlan = async (file: File) => {
    const sizeError = checkImportFileSize(file, 25 * 1024 * 1024);
    if (sizeError) {
      setFeedback({ kind: "erro", message: sizeError });
      return;
    }
    const parsed = parseServicePlanExport(await file.text());
    if (!parsed.ok) {
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    addService(parsed.service);
    setFeedback({
      kind: "ok",
      message: `Plano “${parsed.service.name}” importado como culto novo.`,
    });
  };

  const copyText = async () => {
    if (!selected) return;
    try {
      await navigator.clipboard.writeText(servicePlanToText(selected, songs));
      setFeedback({ kind: "ok", message: "Plano copiado em texto." });
    } catch {
      setFeedback({
        kind: "erro",
        message: "Não consegui copiar neste navegador — baixe o texto.",
      });
    }
  };

  return (
    <section className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
      {/* Lista de cultos */}
      <Card as="section" aria-label="Cultos salvos">
        <CardTitle className="mb-3">Cultos</CardTitle>
        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar cultos">
          {(Object.keys(FILTER_LABELS) as Filter[]).map((value) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "primary" : "secondary"}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {FILTER_LABELS[value]}
            </Button>
          ))}
        </div>
        <ul className="max-h-96 space-y-1.5 overflow-y-auto pr-1">
          {listed.map((service) => (
            <li key={service.id}>
              <button
                type="button"
                onClick={() => setSelectedId(service.id)}
                aria-current={service.id === selected?.id || undefined}
                className={`w-full rounded-campo px-3 py-2 text-left transition duration-200 ease-suave ${
                  service.id === selected?.id
                    ? "bg-dourado font-bold text-sobre-dourado"
                    : "bg-superficie-fundo text-texto-secundario hover:bg-superficie-alta hover:text-texto"
                }`}
              >
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate">{service.name}</span>
                  {service.id === activeServiceId && (
                    <Badge tone="sucesso">no operador</Badge>
                  )}
                  {service.isTemplate && <Badge tone="info">modelo</Badge>}
                  {service.completedAt && <Badge tone="neutro">realizado</Badge>}
                </span>
                <span className="text-xs opacity-75">
                  {SERVICE_TYPE_LABELS[service.type]} · {serviceWhen(service)} ·{" "}
                  {service.items.length} item(ns)
                  {totalDurationSec(service, songs) > 0
                    ? ` · ${formatPlanDuration(totalDurationSec(service, songs))}`
                    : ""}
                </span>
              </button>
            </li>
          ))}
          {listed.length === 0 && (
            <li className="px-1 py-2 text-sm text-texto-suave">
              {filter === "modelos"
                ? "Nenhum modelo ainda — salve um culto como modelo."
                : filter === "historico"
                  ? "Nenhum culto marcado como realizado ainda."
                  : "Nenhum culto aqui ainda."}
            </li>
          )}
        </ul>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button variant="primary" onClick={newService}>
            + Novo culto
          </Button>
          <Button onClick={() => importRef.current?.click()}>
            Importar plano (JSON)
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Arquivo de plano do culto"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importPlan(file);
            }}
          />
        </div>
        {feedback && (
          <Alert
            tone={feedback.kind === "erro" ? "perigo" : "sucesso"}
            className="mt-4"
            onDismiss={() => setFeedback(null)}
          >
            {feedback.message}
          </Alert>
        )}
      </Card>

      {/* Culto selecionado */}
      {!selected ? (
        <Card>
          <EmptyState
            title="Nenhum culto montado"
            description="Crie um culto, monte a ordem (músicas, versículo, avisos, contagem…) e inicie a apresentação. Sem culto, o operador usa a biblioteca inteira."
          />
          <Button variant="primary" size="lg" className="mt-4" onClick={newService}>
            Criar o primeiro culto
          </Button>
        </Card>
      ) : (
        <div className="space-y-6">
          <Card as="section" aria-label="Dados do culto">
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <CardTitle className="mr-auto">
                {selected.isTemplate ? "Modelo de culto" : "Plano do culto"}
              </CardTitle>
              {selected.id === activeServiceId ? (
                <Badge tone="sucesso">Culto no operador</Badge>
              ) : (
                !selected.isTemplate && (
                  <Button
                    size="sm"
                    onClick={() => onChange(services, selected.id)}
                  >
                    Usar no operador
                  </Button>
                )
              )}
              {!selected.isTemplate && (
                <Button
                  variant="primary"
                  onClick={() => onStart(selected.id, null)}
                >
                  Iniciar apresentação
                </Button>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Input
                key={`nome-${selected.id}`}
                label="Nome do culto"
                defaultValue={selected.name}
                onBlur={(event) => {
                  const name = event.target.value.trim();
                  if (name) updateSelected({ name });
                  else event.target.value = selected.name;
                }}
              />
              <Select
                label="Tipo"
                value={selected.type}
                onChange={(event) =>
                  updateSelected({ type: event.target.value as ServiceType })
                }
              >
                {(Object.keys(SERVICE_TYPE_LABELS) as ServiceType[]).map(
                  (type) => (
                    <option key={type} value={type}>
                      {SERVICE_TYPE_LABELS[type]}
                    </option>
                  ),
                )}
              </Select>
              <Input
                label="Data"
                type="date"
                value={selected.date ?? ""}
                onChange={(event) =>
                  updateSelected({ date: event.target.value || undefined })
                }
              />
              <Input
                label="Horário"
                type="time"
                value={selected.time ?? ""}
                onChange={(event) =>
                  updateSelected({ time: event.target.value || undefined })
                }
              />
              <Input
                label="Responsável / ministro"
                value={selected.leader ?? ""}
                onChange={(event) =>
                  updateSelected({ leader: event.target.value || undefined })
                }
              />
              <div className="flex items-end pb-1 text-sm text-texto-suave">
                Duração total estimada:{" "}
                <strong className="ml-1 text-texto">
                  {formatPlanDuration(totalDurationSec(selected, songs))}
                </strong>
                <span className="ml-2">
                  ({selected.items.length} item(ns))
                </span>
              </div>
              <ThemePicker
                label="Tema padrão do culto"
                value={selected.themeId}
                customThemes={customThemes}
                inheritLabel="Tema padrão global"
                hint="Item e música com tema próprio mandam sobre o tema do culto."
                onChange={(themeId) => updateSelected({ themeId })}
              />
              <Textarea
                label="Observações do culto"
                rows={2}
                wrapperClassName="sm:col-span-2"
                value={selected.notes ?? ""}
                onChange={(event) =>
                  updateSelected({ notes: event.target.value || undefined })
                }
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => addService(duplicateServicePlan(selected))}>
                Duplicar culto
              </Button>
              {selected.isTemplate ? (
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => addService(serviceFromTemplate(selected), true)}
                >
                  Criar culto deste modelo
                </Button>
              ) : (
                <Button
                  size="sm"
                  onClick={() => {
                    addService(serviceAsTemplate(selected));
                    setFeedback({
                      kind: "ok",
                      message: `Modelo “${selected.name}” salvo.`,
                    });
                  }}
                >
                  Salvar como modelo
                </Button>
              )}
              {!selected.isTemplate && (
                <Button
                  size="sm"
                  aria-pressed={Boolean(selected.completedAt)}
                  onClick={() =>
                    replace(
                      markServiceCompleted(selected, !selected.completedAt),
                    )
                  }
                >
                  {selected.completedAt
                    ? "Desmarcar realizado"
                    : "Marcar como realizado"}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() =>
                  downloadTextFile(
                    `louvorpro-plano-${selected.date ?? "sem-data"}.json`,
                    serializeServicePlan(selected),
                    "application/json",
                  )
                }
              >
                Exportar JSON
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  downloadTextFile(
                    `louvorpro-plano-${selected.date ?? "sem-data"}.txt`,
                    servicePlanToText(selected, songs),
                    "text/plain",
                  )
                }
              >
                Baixar texto
              </Button>
              <Button size="sm" onClick={() => void copyText()}>
                Copiar texto
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  window.open(
                    `/plano/imprimir?id=${encodeURIComponent(selected.id)}`,
                    "_blank",
                    "noopener",
                  )
                }
              >
                Imprimir plano
              </Button>
              <Button size="sm" variant="ghost" onClick={deleteSelected}>
                Excluir culto
              </Button>
            </div>
          </Card>

          <Card as="section" aria-label="Itens do plano">
            <CardTitle className="mb-1">Ordem do culto</CardTitle>
            <p className="mb-4 text-sm text-texto-suave">
              Arraste para reordenar ou use ↑/↓ (teclado). Clique em um item
              para editar título, bloco, responsável, duração, tema e
              transição.
            </p>
            <div className="mb-4">
              <Button
                size="sm"
                onClick={() =>
                  setReadiness(
                    checkServiceReadiness({
                      plan: selected,
                      songs,
                      themeContrastRatio,
                      churchPixKey,
                      mediaAvailable: (mediaRef) => {
                        const local = parseLocalMediaRef(mediaRef);
                        if (!local) return undefined;
                        if (!mediaLoaded) return undefined;
                        return mediaAssets.some(
                          (asset) => asset.id === local.mediaId,
                        );
                      },
                    }),
                  )
                }
              >
                Verificar culto
              </Button>
              {readiness !== null &&
                (() => {
                  const summary = readinessSummary(readiness);
                  return (
                    <div className="mt-3 space-y-2" role="status">
                      <Alert tone={summary.pronto ? "sucesso" : "alerta"}>
                        {summary.pronto
                          ? "Nenhum problema que impeça o culto. "
                          : `${summary.erros} problema(s) para resolver antes do culto. `}
                        {summary.avisos} aviso(s), {summary.infos}{" "}
                        observação(ões). A verificação não bloqueia nada —
                        é só um roteiro de conferência.
                      </Alert>
                      {readiness.length > 0 && (
                        <ul className="space-y-1.5 text-sm">
                          {readiness.map((issue, index) => (
                            <li
                              key={`${issue.code}-${issue.itemId ?? "geral"}-${index}`}
                              className="flex flex-wrap items-center gap-2 text-texto-secundario"
                            >
                              <Badge
                                tone={
                                  issue.severity === "erro"
                                    ? "perigo"
                                    : issue.severity === "aviso"
                                      ? "alerta"
                                      : "info"
                                }
                              >
                                {issue.severity === "erro"
                                  ? "Resolver"
                                  : issue.severity === "aviso"
                                    ? "Confira"
                                    : "Obs."}
                              </Badge>
                              <span>{issue.message}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })()}
            </div>

            {selected.items.length === 0 && (
              <EmptyState
                title="Plano vazio"
                description="Adicione o primeiro item abaixo — música, versículo, aviso, contagem regressiva…"
              />
            )}

            <ol className="space-y-2">
              {groupPlanItems(selected.items).map(({ group, entries }) => (
                <li key={`${group}-${entries[0].index}`} className="space-y-2">
                  {selected.items.some((item) => item.group?.trim()) && (
                    <p className="pt-2 text-xs font-black tracking-[0.24em] text-dourado uppercase">
                      {group}
                    </p>
                  )}
                  <ol className="space-y-2">
                    {entries.map(({ item, index }) => {
                      const available = isPlanItemAvailable(item, songs);
                      const duration = planItemDurationSec(item, songs);
                      return (
                        <li
                          key={item.id}
                          draggable
                          onDragStart={() => setDragItemId(item.id)}
                          onDragEnd={() => setDragItemId(null)}
                          onDragOver={(event) => event.preventDefault()}
                          onDrop={(event) => {
                            event.preventDefault();
                            if (dragItemId && dragItemId !== item.id) {
                              replace(
                                movePlanItemById(selected, dragItemId, index),
                              );
                            }
                            setDragItemId(null);
                          }}
                          className={`rounded-campo border border-linha/70 bg-superficie-fundo p-3 transition duration-200 ease-suave hover:border-linha-forte ${
                            dragItemId === item.id ? "opacity-50" : ""
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="cursor-grab px-1 text-texto-suave"
                              aria-hidden
                              title="Arraste para reordenar"
                            >
                              ⠿
                            </span>
                            <span className="font-display w-8 shrink-0 text-center text-lg font-black text-dourado">
                              {index + 1}
                            </span>
                            <button
                              type="button"
                              className="min-w-0 flex-1 text-left"
                              onClick={() =>
                                setEditingItemId(
                                  editingItemId === item.id ? null : item.id,
                                )
                              }
                              aria-expanded={editingItemId === item.id}
                            >
                              <span className="block truncate font-bold text-texto">
                                {planItemTitle(item, songs)}
                              </span>
                              <span className="text-sm text-texto-suave">
                                {PLAN_ITEM_TYPE_LABELS[item.type]}
                                {duration > 0
                                  ? ` · ${formatPlanDuration(duration)}`
                                  : ""}
                                {item.responsible
                                  ? ` · ${item.responsible}`
                                  : ""}
                                {!available
                                  ? " · música indisponível (arquivada/lixeira)"
                                  : ""}
                              </span>
                            </button>
                            <Button
                              size="sm"
                              disabled={index === 0}
                              aria-label={`Subir ${planItemTitle(item, songs)}`}
                              onClick={() =>
                                replace(reorderPlanItems(selected, index, index - 1))
                              }
                            >
                              ↑
                            </Button>
                            <Button
                              size="sm"
                              disabled={index === selected.items.length - 1}
                              aria-label={`Descer ${planItemTitle(item, songs)}`}
                              onClick={() =>
                                replace(reorderPlanItems(selected, index, index + 1))
                              }
                            >
                              ↓
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                replace(duplicatePlanItem(selected, item.id))
                              }
                            >
                              Duplicar
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                replace(removePlanItem(selected, item.id))
                              }
                            >
                              Remover
                            </Button>
                          </div>

                          {editingItemId === item.id && (
                            <ItemForm
                              item={item}
                              songs={songs}
                              customThemes={customThemes}
                              mediaAssets={mediaAssets}
                              mediaLoaded={mediaLoaded}
                              onOpenMediaLibrary={onOpenMediaLibrary}
                              onPatch={(patch) => updateItem(item.id, patch)}
                            />
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </li>
              ))}
            </ol>

            <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-linha pt-4">
              <Select
                label="Novo item"
                value={newItemType}
                onChange={(event) =>
                  setNewItemType(event.target.value as PlanItemType)
                }
              >
                {(Object.keys(PLAN_ITEM_TYPE_LABELS) as PlanItemType[]).map(
                  (type) => (
                    <option key={type} value={type}>
                      {PLAN_ITEM_TYPE_LABELS[type]}
                    </option>
                  ),
                )}
              </Select>
              {newItemType === "song" && (
                <Select
                  label="Música"
                  value={newSongId || activeSongs[0]?.id || ""}
                  onChange={(event) => setNewSongId(event.target.value)}
                >
                  {activeSongs.map((song) => (
                    <option key={song.id} value={song.id}>
                      {song.title}
                      {song.musicalKey ? ` · Tom ${song.musicalKey}` : ""}
                    </option>
                  ))}
                </Select>
              )}
              <Button variant="primary" onClick={addItem}>
                + Adicionar item
              </Button>
            </div>
          </Card>
        </div>
      )}
    </section>
  );
}

function ItemForm({
  item,
  songs,
  customThemes,
  mediaAssets,
  mediaLoaded,
  onOpenMediaLibrary,
  onPatch,
}: {
  item: PlanItem;
  songs: Song[];
  customThemes: readonly CustomTheme[];
  mediaAssets: readonly MediaAsset[];
  mediaLoaded: boolean;
  onOpenMediaLibrary?: () => void;
  onPatch: (patch: Partial<PlanItem>) => void;
}) {
  const activeSongs = songs.filter(isActiveSong);
  const mediaCheck =
    item.type === "image" || item.type === "video" || item.type === "audio"
      ? validateMediaRef(item.mediaRef)
      : null;

  return (
    <div className="mt-4 grid gap-4 border-t border-linha pt-4 sm:grid-cols-2">
      <Input
        key={`titulo-${item.id}`}
        label="Título do item"
        defaultValue={item.title}
        onBlur={(event) => {
          const title = event.target.value.trim();
          if (title) onPatch({ title });
          else event.target.value = item.title;
        }}
      />
      <div>
        <Input
          label="Bloco do culto"
          value={item.group ?? ""}
          placeholder="Abertura, Louvor, Palavra…"
          list={`blocos-${item.id}`}
          onChange={(event) =>
            onPatch({ group: event.target.value || undefined })
          }
        />
        <datalist id={`blocos-${item.id}`}>
          {PLAN_GROUPS.map((group) => (
            <option key={group} value={group} />
          ))}
        </datalist>
      </div>
      <Input
        label="Responsável"
        value={item.responsible ?? ""}
        onChange={(event) =>
          onPatch({ responsible: event.target.value || undefined })
        }
      />
      <Input
        label="Duração estimada (min)"
        type="number"
        min={0}
        max={1440}
        value={
          item.durationSec ? Math.round(item.durationSec / 60) : ""
        }
        onChange={(event) => {
          const minutes = Number(event.target.value);
          onPatch({
            durationSec:
              Number.isFinite(minutes) && minutes > 0
                ? Math.round(minutes * 60)
                : undefined,
          });
        }}
      />
      <ThemePicker
        label="Tema/fundo do item"
        value={item.themeId}
        customThemes={customThemes}
        inheritLabel="Herdar (música/culto/padrão)"
        hint="Tema do item manda sobre música, culto e padrão."
        onChange={(themeId) =>
          onPatch({
            themeId,
            // Espelho legado para cliente/projeção antigos.
            themeIndex:
              themeId && isBuiltinThemeId(themeId)
                ? builtinThemeIndex(themeId)
                : undefined,
          })
        }
      />
      <Select
        label="Transição do item"
        value={item.transition?.type ?? ""}
        onChange={(event) =>
          onPatch({
            transition:
              event.target.value === ""
                ? undefined
                : {
                    type: event.target.value as TransitionType,
                    durationMs: item.transition?.durationMs ?? 500,
                  },
          })
        }
      >
        <option value="">Transição geral</option>
        <option value="none">Sem transição</option>
        <option value="fade">Fade</option>
        <option value="slide">Subir (slide)</option>
        <option value="zoom">Zoom suave</option>
      </Select>

      {item.type === "song" && (
        <Select
          label="Música"
          value={item.songId ?? ""}
          onChange={(event) => {
            const song = activeSongs.find(
              (candidate) => candidate.id === event.target.value,
            );
            if (song) {
              onPatch({
                songId: song.id,
                title: song.title,
                durationSec: item.durationSec ?? song.durationSec,
              });
            }
          }}
        >
          {activeSongs.map((song) => (
            <option key={song.id} value={song.id}>
              {song.title}
            </option>
          ))}
        </Select>
      )}

      {item.type === "bible" && (
        <>
          <Input
            label="Referência bíblica"
            placeholder="João 3:16"
            value={item.bibleReference ?? ""}
            hint="Sem texto abaixo, o versículo vem da Bíblia Livre embutida."
            onChange={(event) =>
              onPatch({ bibleReference: event.target.value || undefined })
            }
          />
          <Textarea
            label="Texto do versículo (opcional)"
            rows={3}
            value={item.body ?? ""}
            hint="Preencha só se quiser um texto próprio em vez da Bíblia embutida."
            onChange={(event) =>
              onPatch({ body: event.target.value || undefined })
            }
          />
        </>
      )}

      {(item.type === "text" || item.type === "custom") && (
        <Textarea
          label={item.type === "text" ? "Texto do aviso" : "Texto do item"}
          rows={3}
          wrapperClassName="sm:col-span-2"
          value={item.body ?? ""}
          placeholder="Ex.: Culto de ceia no próximo domingo, às 18h"
          onChange={(event) =>
            onPatch({ body: event.target.value || undefined })
          }
        />
      )}

      {(item.type === "image" || item.type === "video") && (
        <MediaFields
          item={item}
          mediaAssets={mediaAssets}
          mediaLoaded={mediaLoaded}
          onOpenMediaLibrary={onOpenMediaLibrary}
          onPatch={onPatch}
        />
      )}

      {item.type === "audio" && mediaCheck && (
        <Input
          label="URL da mídia (http/https)"
          wrapperClassName="sm:col-span-2"
          value={item.mediaRef ?? ""}
          placeholder="https://…"
          hint={
            mediaCheck.ok && mediaCheck.loadable
              ? "A projeção carrega esta URL. Áudio local ainda não entra na biblioteca."
              : "Áudio local ainda não entra na biblioteca: informe uma URL http(s) acessível neste computador."
          }
          error={item.mediaRef && !mediaCheck.ok ? mediaCheck.error : null}
          onChange={(event) =>
            onPatch({ mediaRef: event.target.value || undefined })
          }
        />
      )}

      {item.type === "countdown" && (
        <Input
          label="Contagem (minutos)"
          type="number"
          min={1}
          max={1440}
          value={item.countdownSec ? Math.round(item.countdownSec / 60) : 5}
          onChange={(event) => {
            const minutes = Number(event.target.value);
            if (Number.isFinite(minutes) && minutes > 0) {
              onPatch({
                countdownSec: Math.round(minutes * 60),
                durationSec: Math.round(minutes * 60),
              });
            }
          }}
        />
      )}

      {(item.type === "countdown" || item.type === "clock") && (
        <Input
          label="Legenda no telão"
          value={item.body ?? ""}
          placeholder={
            item.type === "countdown"
              ? "O culto começa em"
              : "Horário atual"
          }
          onChange={(event) =>
            onPatch({ body: event.target.value || undefined })
          }
        />
      )}

      {item.type === "offering" && (
        <>
          <Input
            label="Chave Pix deste item (opcional)"
            value={item.pixKey ?? ""}
            placeholder="Vazio = usa a chave da igreja das configurações"
            hint={
              item.pixKey
                ? validatePixKey(item.pixKey).ok
                  ? `Chave reconhecida (${validatePixKey(item.pixKey).kind}). O QR é gerado neste computador.`
                  : (validatePixKey(item.pixKey).error ??
                    "Confira a chave Pix.")
                : "Cadastre a chave da igreja em Configurações ou informe uma só para este item."
            }
            error={
              item.pixKey && !validatePixKey(item.pixKey).ok
                ? validatePixKey(item.pixKey).error
                : null
            }
            onChange={(event) =>
              onPatch({ pixKey: event.target.value || undefined })
            }
          />
          <Input
            label="Valor sugerido (R$, opcional)"
            type="number"
            min={0}
            step="0.01"
            value={
              item.pixAmountCents ? item.pixAmountCents / 100 : ""
            }
            onChange={(event) => {
              const value = Number(event.target.value);
              onPatch({
                pixAmountCents:
                  Number.isFinite(value) && value > 0
                    ? Math.round(value * 100)
                    : undefined,
              });
            }}
          />
          <Input
            label="Meta da campanha (R$, opcional)"
            type="number"
            min={0}
            step="0.01"
            value={item.goalCents ? item.goalCents / 100 : ""}
            hint="Com meta e arrecadado, o telão mostra o termômetro."
            onChange={(event) => {
              const value = Number(event.target.value);
              onPatch({
                goalCents:
                  Number.isFinite(value) && value > 0
                    ? Math.round(value * 100)
                    : undefined,
              });
            }}
          />
          <Input
            label="Já arrecadado (R$)"
            type="number"
            min={0}
            step="0.01"
            value={
              item.goalRaisedCents ? item.goalRaisedCents / 100 : ""
            }
            onChange={(event) => {
              const value = Number(event.target.value);
              onPatch({
                goalRaisedCents:
                  Number.isFinite(value) && value > 0
                    ? Math.round(value * 100)
                    : undefined,
              });
            }}
          />
          <Textarea
            label="Texto no telão (opcional)"
            rows={2}
            wrapperClassName="sm:col-span-2"
            value={item.body ?? ""}
            placeholder="Ex.: Oferte com alegria — aponte a câmera para o QR"
            onChange={(event) =>
              onPatch({ body: event.target.value || undefined })
            }
          />
        </>
      )}

      {item.type === "event" && (
        <>
          <Input
            label="Início do evento"
            type="datetime-local"
            value={item.eventStartsAt?.slice(0, 16) ?? ""}
            hint="O QR adiciona o evento à agenda do celular (iCalendar, gerado localmente)."
            onChange={(event) =>
              onPatch({
                eventStartsAt: event.target.value
                  ? new Date(event.target.value).toISOString()
                  : undefined,
              })
            }
          />
          <Input
            label="Fim do evento (opcional)"
            type="datetime-local"
            value={item.eventEndsAt?.slice(0, 16) ?? ""}
            onChange={(event) =>
              onPatch({
                eventEndsAt: event.target.value
                  ? new Date(event.target.value).toISOString()
                  : undefined,
              })
            }
          />
          <Input
            label="Local"
            value={item.eventLocation ?? ""}
            placeholder="Ex.: Templo da Glória — Ipê Amarelo"
            onChange={(event) =>
              onPatch({ eventLocation: event.target.value || undefined })
            }
          />
          <Input
            label="Link (opcional)"
            value={item.eventUrl ?? ""}
            placeholder="https://…"
            onChange={(event) =>
              onPatch({ eventUrl: event.target.value || undefined })
            }
          />
          <Textarea
            label="Texto no telão (opcional)"
            rows={2}
            wrapperClassName="sm:col-span-2"
            value={item.body ?? ""}
            placeholder="Ex.: Aponte a câmera e salve na agenda"
            onChange={(event) =>
              onPatch({ body: event.target.value || undefined })
            }
          />
        </>
      )}

      <Textarea
        label="Observações do item"
        rows={2}
        wrapperClassName="sm:col-span-2"
        value={item.notes ?? ""}
        onChange={(event) =>
          onPatch({ notes: event.target.value || undefined })
        }
      />
    </div>
  );
}

/**
 * Item de imagem/vídeo (D33 + movimento): escolher da biblioteca
 * deste computador (imagem fixa/em movimento no item de imagem;
 * vídeo no item de vídeo) ou informar URL http(s) como antes.
 * Enquadramento, fundo, repetir em loop (ligado por padrão em
 * movimento) e som (mudo por padrão, só vídeo) valem para a
 * biblioteca; URL projeta em tela cheia cabendo inteira, em loop e
 * muda. Legenda opcional por cima.
 */
function MediaFields({
  item,
  mediaAssets,
  mediaLoaded,
  onOpenMediaLibrary,
  onPatch,
}: {
  item: PlanItem;
  mediaAssets: readonly MediaAsset[];
  mediaLoaded: boolean;
  onOpenMediaLibrary?: () => void;
  onPatch: (patch: Partial<PlanItem>) => void;
}) {
  const local = parseLocalMediaRef(item.mediaRef);
  const source = local ? "biblioteca" : "url";
  const compatible = mediaAssets.filter((asset) => {
    const kind = mediaKindOf(asset.mime, asset.animated);
    return item.type === "video" ? kind === "video" : kind !== "video";
  });
  const selectedAsset = local
    ? mediaAssets.find((asset) => asset.id === local.mediaId)
    : undefined;
  const selectedKind = selectedAsset
    ? mediaKindOf(selectedAsset.mime, selectedAsset.animated)
    : local?.kind;
  const moving = selectedKind === "animated" || selectedKind === "video";
  const missing = Boolean(local && mediaLoaded && !selectedAsset);
  const urlCheck = source === "url" ? validateMediaRef(item.mediaRef) : null;
  const noun = item.type === "video" ? "vídeo" : "imagem";

  return (
    <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
      <Select
        label={`Fonte ${item.type === "video" ? "do vídeo" : "da imagem"}`}
        value={source}
        onChange={(event) => {
          if (event.target.value === "biblioteca") {
            const first = compatible[0];
            onPatch({
              mediaRef: first
                ? encodeLocalMediaRef({
                    mediaId: first.id,
                    fit:
                      mediaKindOf(first.mime, first.animated) === "still"
                        ? "contain"
                        : "cover",
                    background: "#000000",
                    loop: true,
                    sound: false,
                    kind: mediaKindOf(first.mime, first.animated),
                    name: first.name,
                  })
                : undefined,
            });
          } else {
            onPatch({ mediaRef: undefined });
          }
        }}
      >
        <option value="biblioteca">Biblioteca deste computador</option>
        <option value="url">URL http(s)</option>
      </Select>

      {source === "biblioteca" ? (
        <>
          <Select
            label={`${item.type === "video" ? "Vídeo" : "Imagem"} da biblioteca`}
            value={local?.mediaId ?? ""}
            hint={
              compatible.length === 0
                ? `Nenhum ${noun} enviado ainda — envie na aba Mídia.`
                : moving
                  ? "Projeta em tela cheia e repete em loop (mudo por padrão); Congelar (F) trava no quadro, Pausar animações (A) mostra o quadro parado."
                  : "Projeta em tela cheia e fica fixa até avançar; Congelar (F) trava."
            }
            onChange={(event) => {
              const asset = compatible.find(
                (candidate) => candidate.id === event.target.value,
              );
              if (!asset) return;
              onPatch({
                mediaRef: encodeLocalMediaRef({
                  mediaId: asset.id,
                  fit: local?.fit ?? "contain",
                  background: local?.background ?? "#000000",
                  loop: local?.loop ?? true,
                  sound: local?.sound ?? false,
                  kind: mediaKindOf(asset.mime, asset.animated),
                  name: asset.name,
                }),
              });
            }}
          >
            <option value="" disabled>
              Escolha {item.type === "video" ? "um vídeo" : "uma imagem"}…
            </option>
            {compatible.map((asset) => (
              <option key={asset.id} value={asset.id}>
                {asset.name} ({mediaAssetSummary(asset)})
              </option>
            ))}
          </Select>
          {selectedAsset && (
            <div className="flex items-center gap-3">
              {selectedKind === "video" && !selectedAsset.posterDataUrl ? (
                <video
                  src={selectedAsset.dataUrl}
                  muted
                  playsInline
                  preload="metadata"
                  aria-label={`Miniatura de ${selectedAsset.name}`}
                  className="h-16 w-24 rounded-campo bg-black object-contain"
                />
              ) : (
                /* eslint-disable-next-line @next/next/no-img-element -- miniatura/poster da biblioteca local */
                <img
                  src={selectedAsset.posterDataUrl ?? selectedAsset.dataUrl}
                  alt={`Miniatura de ${selectedAsset.name}`}
                  className="h-16 w-24 rounded-campo bg-black object-contain"
                />
              )}
              <p className="text-sm text-texto-suave">
                {selectedAsset.name} · {mediaAssetSummary(selectedAsset)}
              </p>
            </div>
          )}
          {missing && (
            <Alert tone="alerta" className="sm:col-span-2">
              A mídia{local?.name ? ` “${local.name}”` : ""} não está na
              biblioteca deste computador (foi excluída ou o plano veio de
              outro aparelho). O telão mostra “mídia não está neste
              computador” sem quebrar o culto — envie a mídia na aba Mídia
              e escolha ela aqui.
            </Alert>
          )}
          {compatible.length === 0 && onOpenMediaLibrary && (
            <div>
              <Button size="sm" variant="primary" onClick={onOpenMediaLibrary}>
                Enviar {noun} na aba Mídia
              </Button>
            </div>
          )}
          {local && (
            <>
              <Select
                label="Enquadramento no telão"
                value={local.fit}
                onChange={(event) =>
                  onPatch({
                    mediaRef: withLocalMediaOptions(item.mediaRef ?? "", {
                      fit: event.target.value as MediaFit,
                    }),
                  })
                }
              >
                {(Object.keys(MEDIA_FIT_LABELS) as MediaFit[]).map((fit) => (
                  <option key={fit} value={fit}>
                    {MEDIA_FIT_LABELS[fit]}
                  </option>
                ))}
              </Select>
              <div>
                <label
                  htmlFor={`fundo-midia-${item.id}`}
                  className="mb-1.5 block text-sm font-semibold text-texto"
                >
                  Fundo quando sobrar borda
                </label>
                <div className="flex items-center gap-3">
                  <input
                    id={`fundo-midia-${item.id}`}
                    type="color"
                    value={local.background}
                    aria-label="Cor de fundo quando sobrar borda"
                    className="h-11 w-16 cursor-pointer rounded-campo border border-linha bg-superficie-fundo p-1"
                    onChange={(event) =>
                      onPatch({
                        mediaRef: withLocalMediaOptions(item.mediaRef ?? "", {
                          background: event.target.value,
                        }),
                      })
                    }
                  />
                  <span className="text-sm text-texto-suave">
                    {local.background}
                  </span>
                </div>
              </div>
              {moving && (
                <div className="grid gap-3 sm:col-span-2">
                  <label
                    htmlFor={`loop-midia-${item.id}`}
                    className="flex min-h-11 items-center gap-2 font-semibold text-texto"
                  >
                    <input
                      id={`loop-midia-${item.id}`}
                      type="checkbox"
                      checked={local.loop}
                      onChange={(event) =>
                        onPatch({
                          mediaRef: withLocalMediaOptions(
                            item.mediaRef ?? "",
                            { loop: event.target.checked },
                          ),
                        })
                      }
                      className="h-5 w-5 accent-dourado"
                    />
                    Repetir em loop
                    <span className="text-sm font-normal text-texto-suave">
                      {local.loop
                        ? "(repete sozinho até avançar)"
                        : selectedKind === "video"
                          ? "(toca uma vez e fica no último quadro)"
                          : "(toca uma vez e volta ao quadro parado)"}
                    </span>
                  </label>
                  {selectedKind === "video" && (
                    <label
                      htmlFor={`som-midia-${item.id}`}
                      className="flex min-h-11 items-center gap-2 font-semibold text-texto"
                    >
                      <input
                        id={`som-midia-${item.id}`}
                        type="checkbox"
                        checked={local.sound}
                        onChange={(event) =>
                          onPatch({
                            mediaRef: withLocalMediaOptions(
                              item.mediaRef ?? "",
                              { sound: event.target.checked },
                            ),
                          })
                        }
                        className="h-5 w-5 accent-dourado"
                      />
                      Som do vídeo
                      <span className="text-sm font-normal text-texto-suave">
                        (desligado = mudo; se o navegador bloquear o som,
                        toca mudo)
                      </span>
                    </label>
                  )}
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <Input
          label={`URL ${item.type === "video" ? "do vídeo" : "da imagem"} (http/https)`}
          wrapperClassName="sm:col-span-2"
          value={item.mediaRef ?? ""}
          placeholder="https://…"
          hint={
            item.type === "video"
              ? "A projeção carrega esta URL em tela cheia, em loop e muda, sem controles. Precisa estar acessível neste computador na hora do culto."
              : "A projeção carrega esta URL em tela cheia (cabendo inteira). GIF/WebP animado por URL repete como o arquivo manda. Precisa estar acessível neste computador na hora do culto."
          }
          error={item.mediaRef && urlCheck && !urlCheck.ok ? urlCheck.error : null}
          onChange={(event) =>
            onPatch({ mediaRef: event.target.value || undefined })
          }
        />
      )}

      <Textarea
        label={`Legenda sobre ${item.type === "video" ? "o vídeo" : "a imagem"} (opcional)`}
        rows={2}
        wrapperClassName="sm:col-span-2"
        value={item.body ?? ""}
        placeholder="Ex.: Santa ceia — 19h"
        onChange={(event) =>
          onPatch({ body: event.target.value || undefined })
        }
      />
    </div>
  );
}
