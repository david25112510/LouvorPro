"use client";

/**
 * Biblioteca de mídia local (D33 + movimento): mídia do computador
 * do operador para o item de imagem/vídeo do plano — imagem fixa
 * (PNG/JPG/WebP), imagem em movimento (GIF/WebP animado) e vídeo
 * local (MP4/WebM) em loop. Enviar (botão ou arrastar-e-soltar),
 * buscar, renomear, excluir com aviso de uso, medidor de espaço.
 *
 * O arquivo fica só neste navegador/conta (IndexedDB isolado por
 * namespace); não sincroniza, não entra no backup e nunca vai para a
 * página pública/remoto. As regras (magic bytes/container, tetos,
 * busca) vivem em lib/media-library.ts; guardar é lib/repository.ts
 * via LouvorApp. Poster/miniatura é capturado aqui sem travar a
 * interface (timeout e falha viram mídia sem poster, nunca erro).
 */

import { useMemo, useRef, useState } from "react";
import { Alert, Button, Card, CardTitle, EmptyState, Input } from "@/components/ui";
import { newId } from "@/lib/lyrics";
import {
  addMediaAsset,
  formatMediaBytes,
  isValidMediaPosterDataUrl,
  MAX_ANIMATED_MEDIA_BYTES,
  MAX_MEDIA_ASSETS,
  MAX_MEDIA_FILE_BYTES,
  MAX_MEDIA_LIBRARY_BYTES,
  MAX_VIDEO_MEDIA_BYTES,
  mediaAssetSummary,
  mediaKindOf,
  mediaLibraryUsage,
  mediaNameFromFileName,
  mediaUsageInServices,
  removeMediaAsset,
  renameMediaAsset,
  searchMediaAssets,
  validateMediaDimensions,
  validateMediaUpload,
  validateVideoDuration,
  type MediaAsset,
} from "@/lib/media-library";
import type { ServicePlan } from "@/lib/types";

export interface MediaLibraryPanelProps {
  assets: readonly MediaAsset[];
  /** Biblioteca já lida do armazenamento (false = ainda carregando). */
  loaded: boolean;
  services: readonly ServicePlan[];
  /** Guarda a nova lista; devolve erro honesto ou null. */
  onChange: (assets: MediaAsset[]) => Promise<string | null>;
  /** Adiciona a mídia como item do plano do culto ativo. */
  onAddToPlan: (asset: MediaAsset) => void;
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = "";
  const chunk = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

async function decodeDimensions(
  file: File,
): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const image = new Image();
      image.onload = () =>
        resolve({ width: image.naturalWidth, height: image.naturalHeight });
      image.onerror = () => resolve(null);
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Quadro parado pequeno (poster) a partir de imagem/vídeo já lido. */
function capturePoster(
  source: CanvasImageSource,
  width: number,
  height: number,
): string | undefined {
  try {
    for (const maxWidth of [640, 320]) {
      const scale = Math.min(1, maxWidth / Math.max(1, width));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const context = canvas.getContext("2d");
      if (!context) return undefined;
      context.drawImage(source, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
      if (isValidMediaPosterDataUrl(dataUrl)) return dataUrl;
    }
  } catch {
    // Poster é conforto (pausa/congelar/miniatura): falhar não
    // impede guardar a mídia.
  }
  return undefined;
}

async function decodeAnimatedPoster(
  file: File,
): Promise<string | undefined> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const image = new Image();
      const timer = window.setTimeout(() => resolve(undefined), 5000);
      image.onload = () => {
        window.clearTimeout(timer);
        resolve(
          capturePoster(image, image.naturalWidth, image.naturalHeight),
        );
      };
      image.onerror = () => {
        window.clearTimeout(timer);
        resolve(undefined);
      };
      image.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Vídeo: dimensões, duração e poster sem travar a interface —
 * timeout de 8s e qualquer falha devolve null (recusa honesta de
 * codec/corrupção) ou mídia sem poster.
 */
async function probeVideo(file: File): Promise<{
  width: number;
  height: number;
  durationSec: number;
  posterDataUrl?: string;
} | null> {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve) => {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      let settled = false;
      const finish = (
        value: {
          width: number;
          height: number;
          durationSec: number;
          posterDataUrl?: string;
        } | null,
      ) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        video.removeAttribute("src");
        resolve(value);
      };
      const timer = window.setTimeout(() => finish(null), 8000);
      video.onerror = () => finish(null);
      video.onloadedmetadata = () => {
        const base = {
          width: video.videoWidth,
          height: video.videoHeight,
          durationSec: video.duration,
        };
        if (!base.width || !base.height || !Number.isFinite(base.durationSec)) {
          finish(null);
          return;
        }
        video.onseeked = () =>
          finish({
            ...base,
            posterDataUrl: capturePoster(video, base.width, base.height),
          });
        try {
          video.currentTime = Math.min(0.1, base.durationSec / 2);
        } catch {
          finish(base);
        }
        // Alguns navegadores não disparam seeked p/ quadro inicial.
        window.setTimeout(() => finish(base), 2500);
      };
      video.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function MediaLibraryPanel({
  assets,
  loaded,
  services,
  onChange,
  onAddToPlan,
}: MediaLibraryPanelProps) {
  const [query, setQuery] = useState("");
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "erro";
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const usage = mediaLibraryUsage(assets);
  const visible = useMemo(
    () => searchMediaAssets(assets, query),
    [assets, query],
  );

  const applyChange = async (
    next: MediaAsset[],
    okMessage: string,
  ): Promise<boolean> => {
    setSaving(true);
    try {
      const error = await onChange(next);
      if (error) {
        setFeedback({ kind: "erro", message: error });
        return false;
      }
      setFeedback({ kind: "ok", message: okMessage });
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleFiles = async (files: FileList | File[]) => {
    const list = [...files];
    if (list.length === 0) return;
    setSaving(true);
    setFeedback(null);
    try {
      let next: MediaAsset[] = [...assets];
      const errors: string[] = [];
      let added = 0;
      for (const file of list) {
        // O maior formato aceito é vídeo, o tamanho específico continua
        // sendo conferido pelo conteúdo (não pela extensão).
        if (file.size > MAX_VIDEO_MEDIA_BYTES) {
          errors.push(`${file.name}: arquivo acima do limite de ${formatMediaBytes(MAX_VIDEO_MEDIA_BYTES)}.`);
          continue;
        }
        const bytes = new Uint8Array(await file.arrayBuffer());
        const current = mediaLibraryUsage(next);
        const check = validateMediaUpload({
          size: file.size,
          bytes,
          currentBytes: current.bytes,
          currentCount: current.count,
        });
        if (!check.ok) {
          errors.push(`${file.name}: ${check.error}`);
          continue;
        }
        let width: number;
        let height: number;
        let durationSec = check.durationSec;
        let posterDataUrl: string | undefined;
        if (check.kind === "video") {
          const probe = await probeVideo(file);
          if (!probe) {
            errors.push(
              `${file.name}: não consegui ler este vídeo (arquivo corrompido ou codec que o navegador não reproduz). Converta para MP4 (H.264) ou WebM — nada foi guardado dele.`,
            );
            continue;
          }
          const durationCheck = validateVideoDuration(probe.durationSec);
          if (!durationCheck.ok) {
            errors.push(`${file.name}: ${durationCheck.error}`);
            continue;
          }
          width = probe.width;
          height = probe.height;
          durationSec = probe.durationSec;
          posterDataUrl = probe.posterDataUrl;
        } else {
          const dimensions = await decodeDimensions(file);
          if (!dimensions) {
            errors.push(
              `${file.name}: não consegui ler esta imagem (arquivo corrompido). Nada foi guardado dela.`,
            );
            continue;
          }
          width = dimensions.width;
          height = dimensions.height;
          if (check.kind === "animated") {
            posterDataUrl = await decodeAnimatedPoster(file);
          }
        }
        const dimensionCheck = validateMediaDimensions(
          width,
          height,
          check.kind,
        );
        if (!dimensionCheck.ok) {
          errors.push(`${file.name}: ${dimensionCheck.error}`);
          continue;
        }
        const now = new Date().toISOString();
        const asset: MediaAsset = {
          id: newId("midia"),
          name: mediaNameFromFileName(file.name),
          mime: check.mime,
          size: file.size,
          width,
          height,
          ...(check.kind === "still" ? {} : { animated: true }),
          ...(durationSec ? { durationSec } : {}),
          ...(posterDataUrl ? { posterDataUrl } : {}),
          createdAt: now,
          updatedAt: now,
          dataUrl: bytesToDataUrl(bytes, check.mime),
        };
        const addedResult = addMediaAsset(next, asset);
        if (!addedResult.ok) {
          errors.push(`${file.name}: ${addedResult.error}`);
          continue;
        }
        next = addedResult.assets;
        added += 1;
      }
      if (added > 0) {
        const error = await onChange(next);
        if (error) {
          setFeedback({ kind: "erro", message: error });
          return;
        }
      }
      if (errors.length > 0) {
        setFeedback({
          kind: "erro",
          message:
            (added > 0 ? `${added} mídia(s) guardada(s). ` : "") +
            errors.join(" "),
        });
      } else {
        setFeedback({
          kind: "ok",
          message: `${added} mídia(s) guardada(s) neste computador. Use “Adicionar ao plano” ou escolha a mídia no item de imagem/vídeo do plano — em movimento, repete em loop e muda por padrão.`,
        });
      }
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRename = async (asset: MediaAsset) => {
    const result = renameMediaAsset(assets, asset.id, renameValue);
    if (!result.ok) {
      setFeedback({ kind: "erro", message: result.error });
      return;
    }
    if (await applyChange(result.assets, `Mídia renomeada para “${renameValue.trim()}”.`)) {
      setRenamingId(null);
    }
  };

  const handleDelete = async (asset: MediaAsset) => {
    const inUse = mediaUsageInServices(services, asset.id).length;
    const ok = await applyChange(
      removeMediaAsset(assets, asset.id),
      inUse > 0
        ? `“${asset.name}” excluída deste computador. O(s) item(ns) do plano continuam lá e mostram “mídia não está neste computador” até você escolher outra mídia — o culto não quebra.`
        : `“${asset.name}” excluída deste computador.`,
    );
    if (ok) setConfirmDeleteId(null);
  };

  return (
    <Card as="section" aria-label="Biblioteca de mídia deste computador">
      <CardTitle>Biblioteca de mídia deste computador</CardTitle>
      <p className="mt-2 text-sm text-texto-suave">
        Envie mídia do computador para projetar em tela cheia no item de
        imagem/vídeo do plano: imagem fixa PNG/JPG/WebP (até{" "}
        {formatMediaBytes(MAX_MEDIA_FILE_BYTES)}), imagem em movimento
        GIF/WebP animado (até {formatMediaBytes(MAX_ANIMATED_MEDIA_BYTES)}) e
        vídeo MP4/WebM (até {formatMediaBytes(MAX_VIDEO_MEDIA_BYTES)}, fundo
        em loop curto funciona melhor). Em movimento,{" "}
        <strong>repete em loop e mudo por padrão</strong> — loop e som são
        ajustáveis no item do plano; <strong>Congelar (F)</strong> trava no
        quadro e <strong>Pausar animações (A)</strong> mostra o quadro
        parado. A mídia fica <strong>só neste computador e nesta conta</strong>:
        não sincroniza, não entra no backup e nunca vai para o celular da
        congregação. Em outro computador, envie de novo. MOV/MKV/AVI precisam
        converter para MP4 (H.264) ou WebM; áudio local segue por URL.
      </p>

      <div
        className={`mt-4 rounded-cartao border-2 border-dashed p-5 text-center transition ${
          dragging ? "border-dourado bg-dourado/10" : "border-linha-forte"
        }`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void handleFiles(event.dataTransfer.files);
        }}
      >
        <p className="text-base font-semibold text-texto">
          Arraste mídia para cá
        </p>
        <p className="mt-1 text-sm text-texto-suave">
          ou escolha do computador — pode selecionar várias de uma vez.
        </p>
        <Button
          variant="primary"
          className="mt-3"
          loading={saving}
          onClick={() => fileInputRef.current?.click()}
        >
          Enviar mídia do computador
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm"
          multiple
          className="sr-only"
          aria-label="Enviar mídia do computador (PNG, JPG, WebP, GIF, MP4 ou WebM)"
          onChange={(event) => {
            if (event.target.files) void handleFiles(event.target.files);
          }}
        />
      </div>

      <div className="mt-4" aria-label="Espaço usado pela biblioteca">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="font-semibold text-texto">
            {usage.count} de {MAX_MEDIA_ASSETS} itens
          </span>
          <span className="text-texto-suave">
            {formatMediaBytes(usage.bytes)} de{" "}
            {formatMediaBytes(MAX_MEDIA_LIBRARY_BYTES)} neste computador
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Espaço da biblioteca de mídia usado"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={usage.percent}
          aria-valuetext={`${formatMediaBytes(usage.bytes)} de ${formatMediaBytes(MAX_MEDIA_LIBRARY_BYTES)}`}
          className="mt-1.5 h-3 overflow-hidden rounded-pilula bg-superficie-fundo"
        >
          <div
            className={`h-full rounded-pilula ${usage.percent >= 90 ? "bg-perigo" : "bg-dourado"}`}
            style={{ width: `${usage.percent}%` }}
          />
        </div>
      </div>

      {feedback && (
        <Alert
          tone={feedback.kind === "ok" ? "sucesso" : "perigo"}
          className="mt-4"
          onDismiss={() => setFeedback(null)}
          dismissLabel="Entendi"
        >
          {feedback.message}
        </Alert>
      )}

      <div className="mt-4 max-w-md">
        <Input
          label="Buscar na biblioteca"
          type="search"
          value={query}
          placeholder="Nome da mídia…"
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>

      {!loaded ? (
        <p className="mt-4 text-sm text-texto-suave" role="status">
          Carregando a biblioteca deste computador…
        </p>
      ) : visible.length === 0 ? (
        <EmptyState
          title={
            assets.length === 0
              ? "Nenhuma mídia ainda"
              : "Nenhuma mídia com esse nome"
          }
          description={
            assets.length === 0
              ? "Envie a primeira mídia acima — a arte do culto, um fundo em movimento em loop ou um vídeo curto — e depois adicione ao plano."
              : "Confira a busca ou limpe o campo para ver a biblioteca inteira."
          }
        />
      ) : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visible.map((asset) => {
            const inUse = mediaUsageInServices(services, asset.id);
            return (
              <li
                key={asset.id}
                className="overflow-hidden rounded-cartao border border-linha bg-superficie-fundo"
              >
                {mediaKindOf(asset.mime, asset.animated) === "video" &&
                !asset.posterDataUrl ? (
                  <video
                    src={asset.dataUrl}
                    muted
                    playsInline
                    preload="metadata"
                    aria-label={`Miniatura de ${asset.name}`}
                    className="h-36 w-full bg-black object-contain"
                  />
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element -- miniatura/poster da biblioteca local, sem otimização do Next */
                  <img
                    src={asset.posterDataUrl ?? asset.dataUrl}
                    alt={`Miniatura de ${asset.name}`}
                    className="h-36 w-full bg-black object-contain"
                    loading="lazy"
                  />
                )}
                <div className="p-3">
                  {renamingId === asset.id ? (
                    <div className="flex flex-wrap items-end gap-2">
                      <Input
                        label="Novo nome"
                        value={renameValue}
                        autoFocus
                        wrapperClassName="min-w-40 flex-1"
                        onChange={(event) => setRenameValue(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") void handleRename(asset);
                          if (event.key === "Escape") setRenamingId(null);
                        }}
                      />
                      <Button
                        size="sm"
                        variant="primary"
                        loading={saving}
                        onClick={() => void handleRename(asset)}
                      >
                        Salvar nome
                      </Button>
                      <Button size="sm" onClick={() => setRenamingId(null)}>
                        Cancelar
                      </Button>
                    </div>
                  ) : (
                    <>
                      <p className="font-semibold break-words text-texto">
                        {asset.name}
                      </p>
                      <p className="mt-0.5 text-sm text-texto-suave">
                        {mediaAssetSummary(asset)}
                        {inUse.length > 0
                          ? ` · em uso em ${inUse.length} item(ns) do plano`
                          : ""}
                      </p>
                    </>
                  )}

                  {confirmDeleteId === asset.id ? (
                    <div
                      className="mt-3 rounded-campo border border-perigo/50 bg-perigo/10 p-3"
                      role="alert"
                    >
                      <p className="text-sm text-texto">
                        Excluir “{asset.name}” deste computador?
                        {inUse.length > 0
                          ? ` Ela está em uso em ${inUse
                              .map(
                                (use) =>
                                  `“${use.itemTitle}” (${use.serviceName})`,
                              )
                              .join(", ")}. O item continua no plano e o telão mostra “mídia não está neste computador” até escolher outra mídia.`
                          : " Não dá para desfazer."}
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="danger"
                          loading={saving}
                          onClick={() => void handleDelete(asset)}
                        >
                          Excluir mesmo assim
                        </Button>
                        <Button
                          size="sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Manter mídia
                        </Button>
                      </div>
                    </div>
                  ) : (
                    renamingId !== asset.id && (
                      <div className="mt-3 flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => onAddToPlan(asset)}
                        >
                          Adicionar ao plano
                        </Button>
                        <Button
                          size="sm"
                          aria-label={`Renomear ${asset.name}`}
                          onClick={() => {
                            setRenamingId(asset.id);
                            setRenameValue(asset.name);
                          }}
                        >
                          Renomear
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          aria-label={`Excluir ${asset.name}`}
                          onClick={() => setConfirmDeleteId(asset.id)}
                        >
                          Excluir
                        </Button>
                      </div>
                    )
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
