"use client";

import { checkImportFileSize } from "@/lib/file-import";

import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  applyBackup,
  backupFileName,
  BACKUP_ORIGIN_LABELS,
  parseBackup,
  serializeBackup,
  summarizeBackup,
  type BackupApplyMode,
  type BackupData,
  type BackupParseResult,
} from "@/lib/backup";
import {
  backupReminderDecision,
  pruneRestorePoints,
  RESTORE_POINT_REASON_LABELS,
  type RestorePoint,
} from "@/lib/recovery";
import {
  createRestorePoint,
  deleteRestorePoint,
  loadBackupReminderState,
  loadRestorePoints,
  recordBackupExportNow,
  saveRestorePoints,
  snoozeBackupReminderNow,
} from "@/lib/repository";
import { serializeServicePlan } from "@/lib/service-plan";
import { localMediaBackupWarning } from "@/lib/media-library";
import { serializeSongFile } from "@/lib/song-io";
import { parseThemesPackage, serializeThemesPackage } from "@/lib/theme-studio";
import { pixKeyChangeMessage } from "@/lib/pix-event";
import type { Settings } from "@/lib/types";
import { Alert, Button, Card, CardTitle, Select } from "@/components/ui";
import { saveTextFile } from "./download";
import { openTextFileNative } from "@/lib/platform/desktop";

type ParsedBackup = Extract<BackupParseResult, { ok: true }>;

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}

/**
 * Backup, exportação e recuperação (Fase 19, decisão D28).
 *
 * Exportar é um clique e o arquivo fica onde o operador guardar —
 * nada é enviado a serviço nenhum. Importar/restaurar mostra a
 * pré-visualização (o que tem no arquivo, de quando, de qual versão,
 * soma confere?) e a escolha substituir × mesclar; antes de aplicar,
 * um ponto de restauração local guarda o estado atual. Pontos
 * automáticos também nascem antes de exclusão definitiva e de
 * atualização do app. Guia completo em docs/BACKUP.md.
 */
export function BackupPanel({
  data,
  onApply,
  setSettings,
}: {
  data: BackupData;
  /** Aplica o resultado já calculado (substituir ou mesclar). */
  onApply: (data: BackupData) => void;
  setSettings: Dispatch<SetStateAction<Settings>>;
}) {
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const [pending, setPending] = useState<{
    parsed: ParsedBackup;
    sourceLabel: string;
  } | null>(null);
  const [mode, setMode] = useState<BackupApplyMode>("mesclar");
  const [points, setPoints] = useState<RestorePoint[]>(loadRestorePoints);
  const [reminderState, setReminderState] = useState(loadBackupReminderState);
  const [exportServiceId, setExportServiceId] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const themesInputRef = useRef<HTMLInputElement>(null);

  const [mountedAtMs] = useState(() => Date.now());
  const settings = data.settings;
  const hasData = data.songs.length > 0 || data.services.length > 0;
  const reminder = backupReminderDecision({
    settings: settings.backup,
    state: reminderState,
    hasData,
    nowMs: mountedAtMs,
  });
  const summary = useMemo(
    () => (pending ? summarizeBackup(pending.parsed) : null),
    [pending],
  );
  const mergeSimulation = useMemo(
    () => pending ? applyBackup(data, pending.parsed.data, "mesclar") : null,
    [data, pending],
  );
  const mergePreview = mergeSimulation?.report ?? null;
  const pendingApplication = useMemo(
    () => mode === "mesclar" ? mergeSimulation
      : pending ? applyBackup(data, pending.parsed.data, mode) : null,
    [data, pending, mode, mergeSimulation],
  );
  const pixChange = pendingApplication
    ? pixKeyChangeMessage(settings.church?.pixKey, pendingApplication.data.settings.church?.pixKey)
    : null;
  const selectedService =
    data.services.find((service) => service.id === exportServiceId) ??
    data.services.find((service) => service.id === data.activeServiceId) ??
    data.services[0];

  const refreshPoints = () => setPoints(loadRestorePoints());

  /** Ponto de segurança antes do destrutivo; false = operador desistiu. */
  const ensureRestorePoint = (
    reason: "antes-de-restaurar" | "antes-de-importar",
  ): boolean => {
    const result = createRestorePoint(
      data,
      reason,
      settings.backup.restorePointLimit,
    );
    refreshPoints();
    if (result.ok) return true;
    return window.confirm(
      "Não consegui guardar o ponto de restauração do estado atual (armazenamento cheio neste navegador).\n\nContinuar mesmo assim? Sem o ponto, voltar atrás depende de um backup exportado.",
    );
  };

  const exportComplete = async () => {
    // Desktop (Fase 20): diálogo nativo "Salvar como"; web: download.
    const ok = await saveTextFile(
      backupFileName(),
      serializeBackup(data),
      "application/json",
    );
    if (ok === "cancelado") return;
    if (!ok) {
      setFeedback({
        kind: "erro",
        message: "Não consegui gerar o arquivo de backup neste navegador.",
      });
      return;
    }
    setReminderState(recordBackupExportNow());
    setFeedback({
      kind: "ok",
      message: `Backup completo exportado com ${data.songs.length} música(s), ${data.services.length} culto(s), ${settings.customThemes.length} tema(s) personalizado(s) e os dados da Bíblia (favoritos, notas e listas). Arquivo de fundo local, mídia da biblioteca de mídia (imagem/vídeo) e texto de tradução importada não vão no backup.${localMediaBackupWarning(data.services) ? ` ${localMediaBackupWarning(data.services)}` : ""} Guarde o arquivo fora deste computador (pendrive ou sua nuvem pessoal).`,
    });
  };

  const exportPartial = async (kind: "biblioteca" | "culto" | "temas") => {
    let fileName: string;
    let content: string;
    let message: string;
    if (kind === "biblioteca") {
      const exportable = data.songs.filter((song) => !song.deletedAt);
      fileName = "louvorpro-biblioteca.json";
      content = serializeSongFile(exportable, "biblioteca");
      message = `Biblioteca exportada com ${exportable.length} música(s) (sem a lixeira). Volta pela importação de músicas, sem sobrescrever nada.`;
    } else if (kind === "culto") {
      if (!selectedService) {
        setFeedback({ kind: "erro", message: "Não há culto para exportar." });
        return;
      }
      fileName = "louvorpro-culto.json";
      content = serializeServicePlan(selectedService);
      message = `Culto “${selectedService.name}” exportado. Volta pela importação na aba Plano do culto, como culto novo.${localMediaBackupWarning([selectedService]) ? ` ${localMediaBackupWarning([selectedService])}` : ""}`;
    } else {
      fileName = "louvorpro-temas.json";
      content = serializeThemesPackage(settings.customThemes);
      message = `${settings.customThemes.length} tema(s) personalizado(s) exportado(s) (arquivo de fundo local não vai). Volta pelo botão “Importar temas” aqui embaixo.`;
    }
    const saved = await saveTextFile(fileName, content, "application/json");
    if (saved === "cancelado") return;
    if (!saved) {
      setFeedback({
        kind: "erro",
        message: "Não consegui gerar o arquivo neste navegador.",
      });
      return;
    }
    setFeedback({ kind: "ok", message });
  };

  const previewBackupText = (text: string, sourceLabel: string) => {
    const parsed = parseBackup(text);
    if (!parsed.ok) {
      setPending(null);
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    setMode("mesclar");
    setPending({ parsed, sourceLabel });
    setFeedback(null);
  };

  /** Desktop: diálogo nativo; web/indisponível: input de arquivo. */
  const chooseBackupFile = async () => {
    const native = await openTextFileNative({
      filterName: "Backup do LouvorPro (JSON)",
      extensions: ["json"],
      maxBytes: 25_000_000 * 4,
    });
    if (native.status === "erro") {
      setFeedback({ kind: "erro", message: native.message });
      return;
    }
    if (native.status === "lido") {
      previewBackupText(native.text, `arquivo “${native.name}”`);
      return;
    }
    if (native.status === "cancelado") return;
    fileInputRef.current?.click();
  };

  const importBackupFile = async (file: File) => {
    const sizeError = checkImportFileSize(file, 25_000_000 * 4);
    if (sizeError) {
      setFeedback({ kind: "erro", message: sizeError });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFeedback({ kind: "erro", message: "Não consegui ler este arquivo." });
      return;
    }
    previewBackupText(text, `arquivo “${file.name}”`);
  };

  const confirmPending = () => {
    if (!pendingApplication) return;
    // Tanto arquivo quanto ponto local chegam por este caminho.
    // A comparação é com o resultado do modo escolhido, não com a
    // chave bruta do arquivo (mesclar/backup antigo preservam a atual).
    if (pixChange && !window.confirm(pixChange + "\n\nConfirma esta alteração ao aplicar o backup?")) return;
    const reason =
      mode === "substituir" ? "antes-de-restaurar" : "antes-de-importar";
    if (!ensureRestorePoint(reason)) {
      setFeedback({
        kind: "ok",
        message: "Importação cancelada. Nada foi alterado.",
      });
      return;
    }
    const { data: applied, report } = pendingApplication;
    onApply(applied);
    setPending(null);
    refreshPoints();
    setFeedback({
      kind: "ok",
      message:
        mode === "substituir"
          ? `Backup restaurado: ${applied.songs.length} música(s), ${applied.services.length} culto(s) e ${applied.settings.customThemes.length} tema(s). O estado anterior ficou guardado num ponto de restauração aqui embaixo.`
          : `Backup mesclado sem duplicar: ${report.songsAdded} música(s) nova(s), ${report.songsUpdated} atualizada(s), ${report.servicesAdded} culto(s) novo(s), ${report.themesAdded} tema(s) novo(s) e ${report.bibleItemsAdded} item(ns) da Bíblia. O estado anterior ficou guardado num ponto de restauração aqui embaixo.`,
    });
  };

  const createManualPoint = () => {
    const result = createRestorePoint(
      data,
      "manual",
      settings.backup.restorePointLimit,
    );
    refreshPoints();
    setFeedback(
      result.ok
        ? {
            kind: "ok",
            message: result.added
              ? "Ponto de restauração criado com o estado atual."
              : "O estado atual já é igual ao ponto mais recente — nada foi duplicado.",
          }
        : {
            kind: "erro",
            message:
              "Não consegui guardar o ponto de restauração (armazenamento cheio neste navegador). Exporte um backup completo para guardar fora daqui.",
          },
    );
  };

  const restorePoint = (point: RestorePoint) => {
    previewBackupText(
      point.backupText,
      `ponto de restauração de ${formatDateTime(point.createdAt)}`,
    );
  };

  const removePoint = (point: RestorePoint) => {
    if (
      !window.confirm(
        `Excluir o ponto de restauração de ${formatDateTime(point.createdAt)}? Os dados atuais não mudam; só some essa cópia local.`,
      )
    ) {
      return;
    }
    setPoints(deleteRestorePoint(point.id));
    setFeedback({ kind: "ok", message: "Ponto de restauração excluído." });
  };

  const importThemesFile = async (file: File) => {
    const sizeError = checkImportFileSize(file, 25 * 1024 * 1024);
    if (sizeError) {
      setFeedback({ kind: "erro", message: sizeError });
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      setFeedback({ kind: "erro", message: "Não consegui ler este arquivo." });
      return;
    }
    const parsed = parseThemesPackage(text, settings.customThemes);
    if (!parsed.ok) {
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    if (parsed.themes.length === 0) {
      setFeedback({
        kind: "erro",
        message:
          "Nenhum tema novo coube (teto de temas personalizados). Nada foi alterado.",
      });
      return;
    }
    const warnings = parsed.warnings.length
      ? `\n\n${parsed.warnings.join("\n")}`
      : "";
    if (
      !window.confirm(
        `Importar ${parsed.themes.length} tema(s) deste pacote? Tema com mesmo nome/id entra como cópia — nada é sobrescrito.${warnings}`,
      )
    ) {
      setFeedback({ kind: "ok", message: "Importação cancelada. Nada foi alterado." });
      return;
    }
    if (!ensureRestorePoint("antes-de-importar")) {
      setFeedback({ kind: "ok", message: "Importação cancelada. Nada foi alterado." });
      return;
    }
    setSettings((current) => ({
      ...current,
      customThemes: [...current.customThemes, ...parsed.themes],
    }));
    setFeedback({
      kind: "ok",
      message: `${parsed.themes.length} tema(s) importado(s). ${parsed.warnings.join(" ")}`.trim(),
    });
  };

  const updateBackupSettings = (patch: Partial<Settings["backup"]>) => {
    setSettings((current) => ({
      ...current,
      backup: { ...current.backup, ...patch },
    }));
    if (patch.restorePointLimit !== undefined) {
      const pruned = pruneRestorePoints(points, patch.restorePointLimit);
      saveRestorePoints(pruned);
      setPoints(pruned);
    }
  };

  return (
    <Card as="section" className="mt-6">
      <CardTitle>Backup e recuperação</CardTitle>
      <p className="mt-1 mb-4 text-sm leading-relaxed text-texto-suave">
        Exporte um arquivo com músicas, cultos, temas, preferências e dados da
        Bíblia para guardar fora do navegador, ou restaure um backup exportado
        antes. Importar mostra o conteúdo antes e você escolhe{" "}
        <strong>mesclar</strong> (une sem duplicar) ou{" "}
        <strong>substituir</strong> tudo — nos dois casos, o estado atual fica
        guardado num ponto de restauração local antes da troca. Nada é enviado
        a serviço nenhum: o arquivo fica onde você guardar.
      </p>

      {reminder.due && (
        <Alert
          tone="alerta"
          className="mb-4"
          actions={
            <>
              <Button size="sm" variant="primary" onClick={() => void exportComplete()}>
                Exportar backup agora
              </Button>
              <Button
                size="sm"
                onClick={() => setReminderState(snoozeBackupReminderNow())}
              >
                Lembrar depois
              </Button>
            </>
          }
        >
          {reminder.daysSinceExport === null
            ? "Você ainda não exportou um backup neste computador. Se este navegador limpar os dados ou o disco falhar, a biblioteca vai junto."
            : `Faz ${reminder.daysSinceExport} dia(s) desde o último backup exportado neste computador.`}
        </Alert>
      )}

      {localMediaBackupWarning(data.services) && (
        <Alert tone="alerta" className="mb-4">
          {localMediaBackupWarning(data.services)}
        </Alert>
      )}

      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={() => void exportComplete()}>
          Exportar backup completo
        </Button>
        <Button onClick={() => void chooseBackupFile()}>
          Importar backup…
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Arquivo de backup do LouvorPro"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importBackupFile(file);
          }}
        />
      </div>
      <p className="mt-2 text-sm text-texto-suave" aria-live="polite">
        {reminderState.lastExportAt
          ? `Último backup completo exportado neste computador: ${formatDateTime(reminderState.lastExportAt)}.`
          : "Nenhum backup completo exportado ainda neste computador."}
      </p>

      {pending && summary && mergePreview && (
        <div className="mt-5 rounded-cartao border border-linha bg-superficie-fundo p-4">
          <h3 className="font-display font-bold text-texto">
            Pré-visualização — {pending.sourceLabel}
          </h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-relaxed text-texto-suave">
            <li>
              Exportado em {formatDateTime(summary.exportedAt)} · versão{" "}
              {summary.version} do formato
              {summary.origin
                ? ` · ${BACKUP_ORIGIN_LABELS[summary.origin]}`
                : ""}
              {summary.checksumValid === true
                ? " · soma de verificação confere"
                : " · sem soma de verificação (versão antiga)"}
              .
            </li>
            <li>
              {summary.songs} música(s)
              {summary.archivedSongs > 0
                ? ` (${summary.archivedSongs} arquivada(s))`
                : ""}
              {summary.trashedSongs > 0
                ? ` (${summary.trashedSongs} na lixeira)`
                : ""}
              , {summary.services} culto(s)
              {summary.templates > 0 ? ` (${summary.templates} modelo(s))` : ""}
              {summary.completedServices > 0
                ? ` (${summary.completedServices} realizado(s))`
                : ""}
              , {summary.customThemes} tema(s) personalizado(s).
            </li>
            <li>
              Bíblia: {summary.bibleFavorites} favorito(s), {summary.bibleNotes}{" "}
              nota(s), {summary.bibleLists} lista(s)/plano(s) de leitura.
            </li>
            <li>
              Hoje neste computador: {data.songs.length} música(s),{" "}
              {data.services.length} culto(s), {settings.customThemes.length}{" "}
              tema(s).
            </li>
            {summary.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>

          <fieldset className="mt-4">
            <legend className="font-semibold text-texto">
              Como aplicar este backup?
            </legend>
            <label className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-texto-suave">
              <input
                type="radio"
                name="backup-modo"
                className="mt-1"
                checked={mode === "mesclar"}
                onChange={() => setMode("mesclar")}
              />
              <span>
                <strong className="text-texto">Mesclar sem duplicar</strong>{" "}
                (recomendado): entram {mergePreview.songsAdded} música(s)
                nova(s), {mergePreview.songsUpdated} atualizada(s) pela versão
                mais nova, {mergePreview.servicesAdded} culto(s) novo(s),{" "}
                {mergePreview.themesAdded} tema(s) novo(s) e{" "}
                {mergePreview.bibleItemsAdded} item(ns) da Bíblia. Nada que
                existe aqui é apagado e as preferências deste computador
                continuam valendo.
              </span>
            </label>
            <label className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-texto-suave">
              <input
                type="radio"
                name="backup-modo"
                className="mt-1"
                checked={mode === "substituir"}
                onChange={() => setMode("substituir")}
              />
              <span>
                <strong className="text-texto">Substituir tudo</strong>: músicas,
                cultos, temas e preferências atuais são trocados pelos do
                backup. O estado atual fica guardado num ponto de restauração
                antes, para voltar atrás se precisar.
              </span>
            </label>
          </fieldset>

          {pixChange && (
            <Alert tone="alerta" className="mt-4">{pixChange}</Alert>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button variant="primary" onClick={confirmPending}>
              {mode === "mesclar" ? "Mesclar backup" : "Substituir pelo backup"}
            </Button>
            <Button
              onClick={() => {
                setPending(null);
                setFeedback({
                  kind: "ok",
                  message: "Importação cancelada. Nada foi alterado.",
                });
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}

      <h3 className="font-display mt-6 font-bold text-texto">
        Exportações parciais
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-texto-suave">
        Para levar só uma parte a outro computador ou compartilhar com a
        equipe. Cada arquivo volta pela importação da própria área, sem
        sobrescrever o que já existe.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Button onClick={() => void exportPartial("biblioteca")}>
          Só a biblioteca
        </Button>
        <Button
          onClick={() => void exportPartial("temas")}
          disabled={settings.customThemes.length === 0}
        >
          Só os temas
        </Button>
        <Button onClick={() => themesInputRef.current?.click()}>
          Importar temas…
        </Button>
        <input
          ref={themesInputRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-label="Pacote de temas do LouvorPro"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importThemesFile(file);
          }}
        />
      </div>
      {data.services.length > 0 && (
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Select
            label="Culto para exportar sozinho"
            value={selectedService?.id ?? ""}
            onChange={(event) => setExportServiceId(event.target.value)}
            wrapperClassName="min-w-56"
          >
            {data.services.map((service) => (
              <option key={service.id} value={service.id}>
                {service.name}
                {service.isTemplate ? " (modelo)" : ""}
              </option>
            ))}
          </Select>
          <Button onClick={() => void exportPartial("culto")}>Só este culto</Button>
        </div>
      )}

      <h3 className="font-display mt-6 font-bold text-texto">
        Pontos de restauração locais
      </h3>
      <p className="mt-1 text-sm leading-relaxed text-texto-suave">
        Cópias do estado guardadas só neste navegador, criadas automaticamente
        antes de importar/restaurar, de uma exclusão definitiva e de atualizar
        o app. Guardamos até {settings.backup.restorePointLimit} (os mais
        recentes, com teto de tamanho para não encher o navegador). Ponto
        local não substitui o backup exportado: se o disco falhar, os dois vão
        juntos.
      </p>
      <div className="mt-3">
        <Button onClick={createManualPoint}>Criar ponto agora</Button>
      </div>
      {points.length === 0 ? (
        <p className="mt-3 text-sm text-texto-suave">
          Nenhum ponto de restauração ainda neste navegador.
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {points.map((point) => (
            <li
              key={point.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-campo border border-linha/70 bg-superficie-fundo px-4 py-3"
            >
              <span className="text-sm leading-relaxed text-texto-suave">
                <strong className="text-texto">
                  {formatDateTime(point.createdAt)}
                </strong>{" "}
                · {RESTORE_POINT_REASON_LABELS[point.reason]} ·{" "}
                {point.summary.songs} música(s), {point.summary.services}{" "}
                culto(s), {point.summary.customThemes} tema(s) ·{" "}
                {formatBytes(point.bytes)}
              </span>
              <span className="flex gap-2">
                <Button size="sm" onClick={() => restorePoint(point)}>
                  Restaurar…
                </Button>
                <Button size="sm" onClick={() => removePoint(point)}>
                  Excluir
                </Button>
              </span>
            </li>
          ))}
        </ul>
      )}

      <h3 className="font-display mt-6 font-bold text-texto">Lembrete</h3>
      <label className="mt-2 flex items-start gap-2 text-sm leading-relaxed text-texto-suave">
        <input
          type="checkbox"
          className="mt-1"
          checked={settings.backup.reminderEnabled}
          onChange={(event) =>
            updateBackupSettings({ reminderEnabled: event.target.checked })
          }
        />
        <span>
          Lembrar de exportar backup quando vencer o intervalo (nunca durante
          o modo culto, e nada é enviado a lugar nenhum — exportar continua
          sendo sua ação).
        </span>
      </label>
      <div className="mt-3 flex flex-wrap gap-3">
        <Select
          label="Intervalo do lembrete"
          value={String(settings.backup.reminderIntervalDays)}
          onChange={(event) =>
            updateBackupSettings({
              reminderIntervalDays: Number(event.target.value),
            })
          }
          wrapperClassName="min-w-44"
        >
          <option value="7">A cada 7 dias</option>
          <option value="14">A cada 14 dias</option>
          <option value="30">A cada 30 dias</option>
          <option value="60">A cada 60 dias</option>
          <option value="90">A cada 90 dias</option>
        </Select>
        <Select
          label="Pontos de restauração guardados"
          value={String(settings.backup.restorePointLimit)}
          onChange={(event) =>
            updateBackupSettings({
              restorePointLimit: Number(event.target.value),
            })
          }
          wrapperClassName="min-w-44"
        >
          <option value="3">Até 3</option>
          <option value="5">Até 5</option>
          <option value="10">Até 10</option>
        </Select>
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
  );
}
