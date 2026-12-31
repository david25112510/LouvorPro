"use client";

import { checkImportFileSize } from "@/lib/file-import";

/**
 * Estúdio de temas e fundos (Fase 8 da evolução, decisão D17).
 *
 * Editor visual com prévia ao vivo de verdade (o mesmo Stage do
 * telão, com frase de exemplo): cores, fundo gradiente/cor/imagem/
 * vídeo local ou por URL, névoa, feixes, partículas, halo, grão,
 * vinheta, fonte, brilho, pulso e transição opcional da frase inteira.
 * A prévia é só do estúdio — nada muda no telão até salvar/aplicar, e
 * aplicar tema não reinicia a projeção. Animações respeitam
 * prefers-reduced-motion (Stage) e o botão de pausar a prévia.
 *
 * Todos os temas são editáveis; os de fábrica preservam id e vínculos,
 * e podem voltar ao original. Mídia local fica só neste navegador,
 * fora de backup/nuvem/pacote — o editor avisa onde isso importa.
 * Regras puras em lib/theme-studio.ts; aqui só apresentação.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { Stage } from "@/components/Stage";
import { downloadTextFile } from "@/components/library/download";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  Select,
} from "@/components/ui";
import {
  removeThemeMedia,
  saveThemeMedia,
  type ThemeMediaMap,
} from "@/lib/repository";
import {
  THEME_FONT_LABELS,
  THEME_LIMITS,
  allThemes,
  backgroundCss,
  builtinTheme,
  builtinThemeIndex,
  countCustomThemes,
  createBuiltinThemeDraft,
  createCustomThemeFrom,
  effectiveWordMs,
  findTheme,
  isBuiltinThemeId,
  normalizeHexColor,
  parseThemePackage,
  prepareImportedTheme,
  removeCustomTheme,
  serializeThemePackage,
  themeContrast,
  themeHasLocalMedia,
  themePackageFileName,
  upsertCustomTheme,
  validateThemeMediaFile,
  validateThemeMediaRef,
  type ThemePackageParseResult,
} from "@/lib/theme-studio";
import type {
  CustomTheme,
  ProjectionState,
  ResolvedTheme,
  Settings,
  ThemeBackgroundKind,
  ThemeFontFamily,
  TransitionType,
} from "@/lib/types";

interface PendingMedia {
  kind: "image" | "video";
  dataUrl: string;
  name: string;
}

type Feedback = { kind: "ok" | "erro" | "aviso"; message: string } | null;

function cloneTheme(theme: CustomTheme): CustomTheme {
  return {
    ...theme,
    background: { ...theme.background, stops: [...theme.background.stops] },
    reaction: theme.reaction ? { ...theme.reaction } : undefined,
    transition: theme.transition ? { ...theme.transition } : undefined,
  };
}

function draftForTheme(id: string, themes: readonly CustomTheme[]): CustomTheme | null {
  const saved = themes.find((theme) => theme.id === id);
  if (saved) return cloneTheme(saved);
  const factory = builtinTheme(id);
  return factory ? createBuiltinThemeDraft(factory) : null;
}

export function ThemeStudio({
  settings,
  setSettings,
  themeMedia,
  onThemeMediaChange,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  /** Mídia local guardada neste navegador, por id de tema. */
  themeMedia: ThemeMediaMap;
  /** Recarrega o mapa de mídia depois de guardar/remover arquivo. */
  onThemeMediaChange: () => void;
}) {
  const customThemes = settings.customThemes;
  const [selectedId, setSelectedId] = useState(
    () => findTheme(settings.defaultThemeId, customThemes)?.id ?? allThemes(customThemes)[0].id,
  );
  const [draft, setDraft] = useState<CustomTheme | null>(
    () => draftForTheme(selectedId, customThemes),
  );
  const [original, setOriginal] = useState<CustomTheme | null>(draft);
  const [undoStack, setUndoStack] = useState<CustomTheme[]>([]);
  const lastUndoPushRef = useRef(0);
  const [pendingMedia, setPendingMedia] = useState<PendingMedia | null>(null);
  const [mediaRemoved, setMediaRemoved] = useState(false);
  const [mediaUrl, setMediaUrl] = useState("");
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [samplePhrase, setSamplePhrase] = useState(
    "Levanta, minha alma, e canta",
  );
  const [replay, setReplay] = useState(0);
  const [previewPaused, setPreviewPaused] = useState(false);
  const [previewPulseOn, setPreviewPulseOn] = useState(false);
  const [previewPulse, setPreviewPulse] = useState({ strength: 0, seq: 0 });
  const [pendingImport, setPendingImport] =
    useState<Extract<ThemePackageParseResult, { ok: true }> | null>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const mediaFileRef = useRef<HTMLInputElement>(null);

  const selectedTheme =
    findTheme(selectedId, customThemes) ??
    findTheme(settings.defaultThemeId, customThemes) ??
    allThemes(customThemes)[0];
  const editing = draft !== null && draft.id === selectedId;
  const dirty =
    editing &&
    (JSON.stringify(draft) !== JSON.stringify(original) ||
      pendingMedia !== null ||
      mediaRemoved);
  const previewTheme: ResolvedTheme = useMemo(() => {
    const base = editing && draft ? draft : selectedTheme;
    const kind = base.background.kind;
    const dataUrl =
      pendingMedia?.dataUrl ??
      (!mediaRemoved && !base.background.mediaRef && (kind === "image" || kind === "video")
        ? themeMedia[base.id]
        : undefined);
    return dataUrl
      ? { ...base, background: { ...base.background, mediaDataUrl: dataUrl } }
      : base;
  }, [draft, editing, mediaRemoved, pendingMedia, selectedTheme, themeMedia]);
  const contrast = themeContrast(previewTheme);
  const isDefault = settings.defaultThemeId === selectedId;

  // Pulso de demonstração da prévia (96 BPM), com limpeza do timer.
  useEffect(() => {
    if (!previewPulseOn || previewPaused) return;
    const timer = window.setInterval(() => {
      setPreviewPulse((current) => ({
        strength: 0.9,
        seq: current.seq + 1,
      }));
    }, 625);
    return () => window.clearInterval(timer);
  }, [previewPulseOn, previewPaused]);

  const previewState: ProjectionState = {
    version: 8,
    phrase: samplePhrase || "Frase de exemplo",
    nextPhrase: "Que a manhã já vem raiando",
    songTitle: "Prévia do tema",
    themeIndex: isBuiltinThemeId(previewTheme.id)
      ? builtinThemeIndex(previewTheme.id)
      : settings.themeIndex,
    themeId: previewTheme.id,
    theme: previewTheme,
    wordMs: effectiveWordMs(settings.wordMs, previewTheme),
    emergency: false,
    phraseKey: `previa-tema-${previewTheme.id}-${replay}`,
    updatedAt: 0,
    displayMode: "content",
    frozen: false,
    animationsPaused: previewPaused,
    transition: previewTheme.transition ?? {
      type: settings.transitionType,
      durationMs: settings.transitionMs,
    },
    outputs: settings.outputs,
  };

  const selectTheme = (id: string) => {
    setSelectedId(id);
    const selected = draftForTheme(id, customThemes);
    setDraft(selected);
    setOriginal(selected ? cloneTheme(selected) : null);
    setUndoStack([]);
    setPendingMedia(null);
    setMediaRemoved(false);
    setMediaUrl(selected?.background.mediaRef ?? "");
    setReplay((current) => current + 1);
  };

  /** Edita o rascunho registrando desfazer (coalescido em arrastos). */
  const updateDraft = (patch: Partial<CustomTheme>) => {
    if (!draft) return;
    const now = Date.now();
    if (now - lastUndoPushRef.current > 700) {
      lastUndoPushRef.current = now;
      setUndoStack((stack) => [...stack.slice(-49), cloneTheme(draft)]);
    }
    setDraft({ ...draft, ...patch });
  };

  const updateBackground = (patch: Partial<CustomTheme["background"]>) => {
    if (!draft) return;
    updateDraft({ background: { ...draft.background, ...patch } });
  };

  const undo = () => {
    const previous = undoStack[undoStack.length - 1];
    if (!previous) return;
    setUndoStack(undoStack.slice(0, -1));
    setDraft(previous);
    lastUndoPushRef.current = 0;
  };

  const restoreOriginal = () => {
    if (!original || !draft) return;
    setUndoStack((stack) => [...stack.slice(-49), cloneTheme(draft)]);
    setDraft(cloneTheme(original));
    setPendingMedia(null);
    setMediaRemoved(false);
    setMediaUrl(original.background.mediaRef ?? "");
    setFeedback({
      kind: "ok",
      message: "Rascunho restaurado para o tema salvo. Salve para valer.",
    });
  };

  const saveDraft = () => {
    if (!draft) return;
    if (!draft.name.trim()) {
      setFeedback({ kind: "erro", message: "Dê um nome ao tema antes de salvar." });
      return;
    }
    const theme: CustomTheme = {
      ...draft,
      name: draft.name.trim().slice(0, THEME_LIMITS.name.max),
      // Versões anteriores também recebem a opção compatível sem revelar palavras.
      wordAnimation: "nenhuma",
      updatedAt: new Date().toISOString(),
    };
    setSettings((current) => ({
      ...current,
      customThemes: upsertCustomTheme(current.customThemes, theme),
    }));
    let mediaNote = "";
    if (pendingMedia) {
      const saved = saveThemeMedia(theme.id, pendingMedia.kind, pendingMedia.dataUrl);
      onThemeMediaChange();
      if (!saved) {
        mediaNote =
          " O arquivo de fundo não coube no armazenamento do navegador — o tema salvou com a cor de reserva; reduza o arquivo e envie de novo.";
      }
    } else if (mediaRemoved) {
      removeThemeMedia(theme.id);
      onThemeMediaChange();
    }
    setDraft(cloneTheme(theme));
    setOriginal(cloneTheme(theme));
    setPendingMedia(null);
    setMediaRemoved(false);
    setFeedback({
      kind: mediaNote ? "aviso" : "ok",
      message: `Tema “${theme.name}” salvo.${mediaNote}${
        settings.defaultThemeId === theme.id
          ? " Ele já é o padrão — o telão atualiza sem reiniciar."
          : ""
      }`,
    });
  };

  const createFromSelected = () => {
    if (countCustomThemes(customThemes) >= THEME_LIMITS.customThemes.max) {
      setFeedback({
        kind: "erro",
        message: `Limite de ${THEME_LIMITS.customThemes.max} temas personalizados atingido. Exclua um tema para criar outro.`,
      });
      return;
    }
    const source = editing && draft ? draft : selectedTheme;
    const copy = createCustomThemeFrom(source);
    setSettings((current) => ({
      ...current,
      customThemes: upsertCustomTheme(current.customThemes, copy),
    }));
    setSelectedId(copy.id);
    setDraft(cloneTheme(copy));
    setOriginal(cloneTheme(copy));
    setUndoStack([]);
    setPendingMedia(null);
    setMediaRemoved(false);
    setFeedback({
      kind: "ok",
      message: `Cópia criada: “${copy.name}”. Edite e salve; aplique como padrão quando quiser.`,
    });
  };

  const resetFactoryTheme = () => {
    const factory = builtinTheme(selectedId);
    if (!factory) return;
    if (!window.confirm(
      `Restaurar “${factory.name}” ao visual de fábrica? A personalização e a mídia local deste tema serão removidas, mas suas músicas e cultos continuarão vinculados ao mesmo tema.`,
    )) return;
    removeThemeMedia(selectedId);
    onThemeMediaChange();
    setSettings((current) => ({
      ...current,
      customThemes: removeCustomTheme(current.customThemes, selectedId),
    }));
    const restored = createBuiltinThemeDraft(factory);
    setDraft(restored);
    setOriginal(cloneTheme(restored));
    setUndoStack([]);
    setPendingMedia(null);
    setMediaRemoved(false);
    setMediaUrl("");
    setReplay((current) => current + 1);
    setFeedback({ kind: "ok", message: `“${factory.name}” restaurado ao original de fábrica.` });
  };

  const deleteSelected = () => {
    if (isBuiltinThemeId(selectedId)) return;
    const confirmed = window.confirm(
      `Excluir o tema “${selectedTheme.name}”?${dirty ? "\n\nHá alterações não salvas neste tema." : ""}\n\nMúsicas, cultos e itens que usam este tema voltam a herdar o próximo nível. Não tem volta.`,
    );
    if (!confirmed) return;
    removeThemeMedia(selectedId);
    onThemeMediaChange();
    setSettings((current) => ({
      ...current,
      customThemes: removeCustomTheme(current.customThemes, selectedId),
      defaultThemeId:
        current.defaultThemeId === selectedId
          ? "verde-azulado"
          : current.defaultThemeId,
      themeIndex:
        current.defaultThemeId === selectedId ? 0 : current.themeIndex,
    }));
    selectTheme("verde-azulado");
    setFeedback({ kind: "ok", message: `Tema “${selectedTheme.name}” excluído.` });
  };

  const applyAsDefault = () => {
    if (dirty) {
      setFeedback({
        kind: "aviso",
        message: "Salve as alterações do tema antes de aplicar como padrão.",
      });
      return;
    }
    setSettings((current) => ({
      ...current,
      defaultThemeId: selectedId,
      themeIndex: isBuiltinThemeId(selectedId)
        ? builtinThemeIndex(selectedId)
        : current.themeIndex,
    }));
    setFeedback({
      kind: "ok",
      message: `“${selectedTheme.name}” agora é o tema padrão. O telão troca sem reiniciar a projeção.`,
    });
  };

  const exportTheme = () => {
    const theme = editing && draft ? draft : selectedTheme;
    const ok = downloadTextFile(
      themePackageFileName(theme),
      serializeThemePackage(theme),
      "application/json",
    );
    setFeedback(
      ok
        ? {
            kind: themeHasLocalMedia(theme) ? "aviso" : "ok",
            message: themeHasLocalMedia(theme)
              ? `Tema exportado sem o arquivo local “${theme.background.mediaName}” (mídia não viaja no pacote). Quem importar envia o arquivo de novo no estúdio.`
              : `Tema “${theme.name}” exportado. Importe o arquivo em outro computador pelo estúdio.`,
          }
        : { kind: "erro", message: "Não consegui gerar o arquivo neste navegador." },
    );
  };

  const importThemeFile = async (file: File) => {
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
    const parsed = parseThemePackage(text, customThemes);
    if (!parsed.ok) {
      setFeedback({ kind: "erro", message: parsed.error });
      return;
    }
    setPendingImport(parsed);
    setFeedback(null);
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    if (countCustomThemes(customThemes) >= THEME_LIMITS.customThemes.max) {
      setFeedback({
        kind: "erro",
        message: `Limite de ${THEME_LIMITS.customThemes.max} temas personalizados atingido. Exclua um tema para importar outro.`,
      });
      return;
    }
    const theme = prepareImportedTheme(pendingImport.theme, customThemes);
    setSettings((current) => ({
      ...current,
      customThemes: upsertCustomTheme(current.customThemes, theme),
    }));
    setPendingImport(null);
    setSelectedId(theme.id);
    setDraft(cloneTheme(theme));
    setOriginal(cloneTheme(theme));
    setUndoStack([]);
    setPendingMedia(null);
    setMediaRemoved(false);
    setMediaUrl(theme.background.mediaRef ?? "");
    setFeedback({
      kind: "ok",
      message: `Tema “${theme.name}” importado como cópia nova — nada foi sobrescrito.`,
    });
  };

  const handleMediaFile = (file: File | undefined) => {
    if (!file || !draft) return;
    const kind = draft.background.kind === "video" ? "video" : "image";
    const validation = validateThemeMediaFile(file, kind);
    if (!validation.ok) {
      setFeedback({ kind: "erro", message: validation.error });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!dataUrl) {
        setFeedback({ kind: "erro", message: "Não consegui ler o arquivo." });
        return;
      }
      setPendingMedia({ kind, dataUrl, name: file.name });
      setMediaRemoved(false);
      updateBackground({ mediaName: file.name, mediaRef: undefined });
      setFeedback({
        kind: "aviso",
        message:
          "Arquivo carregado na prévia. Salve o tema para guardar neste navegador — ele não vai para backup, nuvem nem pacote exportado.",
      });
    };
    reader.onerror = () =>
      setFeedback({ kind: "erro", message: "Não consegui ler o arquivo." });
    reader.readAsDataURL(file);
  };

  const applyMediaUrl = () => {
    const validation = validateThemeMediaRef(mediaUrl);
    if (!validation.ok) {
      setFeedback({ kind: "erro", message: validation.error ?? "URL inválida." });
      return;
    }
    setPendingMedia(null);
    setMediaRemoved(true);
    updateBackground({ mediaRef: mediaUrl.trim(), mediaName: undefined });
    setFeedback({
      kind: "ok",
      message: "URL de mídia aplicada na prévia. Salve o tema para valer.",
    });
  };

  const removeMedia = () => {
    setPendingMedia(null);
    setMediaRemoved(true);
    updateBackground({
      kind: "gradient",
      mediaName: undefined,
      mediaRef: undefined,
    });
  };

  return (
    <div className="space-y-5">
      <div>
        <CardTitle className="mb-1">Estúdio de temas e fundos</CardTitle>
        <p className="text-sm leading-relaxed text-texto-suave">
          Edite qualquer tema diretamente, inclusive os de fábrica, ou
          duplique-o para criar uma versão da igreja. A prioridade é: item
          do plano, música, culto, padrão global. A prévia só altera o telão
          quando você salva/aplica o tema.
        </p>
      </div>

      {feedback && (
        <Alert
          tone={
            feedback.kind === "erro"
              ? "perigo"
              : feedback.kind === "aviso"
                ? "alerta"
                : "sucesso"
          }
          onDismiss={() => setFeedback(null)}
        >
          {feedback.message}
        </Alert>
      )}

      {/* Lista de temas */}
      <div>
        <p className="mb-2 text-sm font-bold text-texto">
          Temas ({allThemes(customThemes).length})
        </p>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {allThemes(customThemes).map((theme) => (
            <li key={theme.id}>
              <button
                type="button"
                onClick={() => {
                  if (theme.id === selectedId) return;
                  if (dirty && !window.confirm("Descartar alterações não salvas deste tema?")) return;
                  selectTheme(theme.id);
                }}
                aria-pressed={theme.id === selectedId}
                className={`flex h-20 w-full flex-col items-start justify-end gap-1 rounded-campo border p-2.5 text-left transition duration-200 ease-suave ${
                  theme.id === selectedId
                    ? "border-dourado ring-2 ring-dourado/40"
                    : "border-linha hover:border-linha-forte"
                }`}
                style={{ background: backgroundCss(theme) }}
              >
                <span
                  className="text-sm leading-tight font-bold"
                  style={{ color: theme.highlightColor }}
                >
                  {theme.name}
                </span>
                <span className="flex flex-wrap gap-1">
                  {settings.defaultThemeId === theme.id && (
                    <Badge tone="dourado">padrão</Badge>
                  )}
                  <Badge tone="neutro">
                    {theme.builtin
                      ? customThemes.some((item) => item.id === theme.id && item.builtinOverride)
                        ? "fábrica • editado"
                        : "fábrica"
                      : "da igreja"}
                  </Badge>
                  {themeHasLocalMedia(theme) && (
                    <Badge tone="info">mídia local</Badge>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button size="sm" onClick={createFromSelected}>
            Duplicar tema
          </Button>
          {selectedTheme.builtin && (
            <Button
              size="sm"
              variant="ghost"
              onClick={resetFactoryTheme}
              disabled={!dirty && !customThemes.some((theme) => theme.id === selectedId && theme.builtinOverride)}
            >
              Restaurar original de fábrica
            </Button>
          )}
          <Button
            size="sm"
            onClick={applyAsDefault}
            disabled={isDefault}
            aria-pressed={isDefault}
          >
            {isDefault ? "É o tema padrão" : "Aplicar como padrão"}
          </Button>
          <Button size="sm" onClick={exportTheme}>
            Exportar tema (JSON)
          </Button>
          <Button size="sm" onClick={() => importRef.current?.click()}>
            Importar tema
          </Button>
          <input
            ref={importRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Arquivo de tema do LouvorPro"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importThemeFile(file);
            }}
          />
          {!selectedTheme.builtin && (
            <Button size="sm" variant="danger" onClick={deleteSelected}>
              Excluir tema
            </Button>
          )}
        </div>
      </div>

      {/* Prévia de importação: valida, mostra e só então importa */}
      {pendingImport && (
        <Card className="border-dourado/50">
          <CardTitle className="mb-2">
            Importar “{pendingImport.theme.name}”?
          </CardTitle>
          <div className="relative aspect-video max-w-md overflow-hidden rounded-cartao border border-linha-forte">
            <Stage
              state={{
                ...previewState,
                theme: pendingImport.theme,
                themeId: pendingImport.theme.id,
                phraseKey: `previa-importacao-${pendingImport.theme.id}`,
              }}
              pulse={{ strength: 0, seq: 0 }}
              compact
              role="main"
              output={settings.outputs.main}
            />
          </div>
          {pendingImport.warnings.map((warning) => (
            <Alert key={warning} tone="alerta" className="mt-3 text-sm">
              {warning}
            </Alert>
          ))}
          <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="primary" onClick={confirmImport}>
              Importar como cópia nova
            </Button>
            <Button variant="ghost" onClick={() => setPendingImport(null)}>
              Cancelar
            </Button>
          </div>
        </Card>
      )}

      {/* Prévia ao vivo do tema selecionado/rascunho */}
      <div>
        <div className="relative aspect-video overflow-hidden rounded-cartao border border-linha-forte shadow-elevado">
          <Stage
            state={previewState}
            pulse={previewPulse}
            compact
            role="main"
            output={settings.outputs.main}
          />
          <span className="absolute top-3 left-3 z-10 flex gap-2">
            <Badge tone="dourado">Prévia do tema</Badge>
            {dirty && <Badge tone="alerta">Alterações não salvas</Badge>}
          </span>
        </div>
        <div className="mt-3 flex flex-wrap items-end gap-3">
          <Input
            label="Frase de exemplo"
            wrapperClassName="min-w-56 flex-1"
            value={samplePhrase}
            maxLength={200}
            onChange={(event) => setSamplePhrase(event.target.value)}
          />
          <Button size="sm" onClick={() => setReplay((current) => current + 1)}>
            Repetir animação
          </Button>
          <Button
            size="sm"
            aria-pressed={previewPaused}
            onClick={() => setPreviewPaused((current) => !current)}
          >
            {previewPaused ? "Retomar prévia" : "Pausar prévia"}
          </Button>
          <Button
            size="sm"
            aria-pressed={previewPulseOn}
            onClick={() => setPreviewPulseOn((current) => !current)}
          >
            {previewPulseOn ? "Parar pulso demo" : "Pulso demo"}
          </Button>
        </div>
        <p
          className={`mt-2 text-sm font-semibold ${
            contrast.level === "insuficiente"
              ? "text-perigo-texto"
              : contrast.level === "atencao"
                ? "text-alerta-texto"
                : "text-texto-suave"
          }`}
          role={contrast.level === "insuficiente" ? "alert" : undefined}
        >
          Contraste texto/fundo:{" "}
          {contrast.textRatio.toFixed(1).replace(".", ",")}:1
          {contrast.level === "insuficiente"
            ? " — insuficiente para o telão. Clareie o texto ou escureça o fundo (escurecimento do fundo ajuda)."
            : contrast.level === "atencao"
              ? " — atenção: legível em letra grande, confira de longe na prévia."
              : " — bom para o telão."}
          {contrast.estimated
            ? " Com imagem/vídeo é uma estimativa pela cor de reserva."
            : ""}
        </p>
      </div>

      {!editing || !draft ? (
        <Alert tone="info">
          Não foi possível abrir o editor do tema selecionado. Escolha outro
          tema da lista.
        </Alert>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-end gap-3">
            <Input
              label="Nome do tema"
              wrapperClassName="min-w-56 flex-1"
              value={draft.name}
              maxLength={THEME_LIMITS.name.max}
              onChange={(event) => updateDraft({ name: event.target.value })}
            />
            <Button variant="primary" onClick={saveDraft} disabled={!dirty}>
              Salvar tema
            </Button>
            <Button onClick={undo} disabled={undoStack.length === 0}>
              Desfazer
            </Button>
            <Button variant="ghost" onClick={restoreOriginal} disabled={!dirty}>
              Restaurar tema salvo
            </Button>
          </div>

          {/* Fundo */}
          <fieldset className="space-y-4">
            <legend className="font-bold text-texto">Fundo</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Tipo de fundo"
                value={draft.background.kind}
                onChange={(event) =>
                  updateBackground({
                    kind: event.target.value as ThemeBackgroundKind,
                  })
                }
              >
                <option value="gradient">Gradiente</option>
                <option value="solid">Cor sólida</option>
                <option value="image">Imagem (local ou URL)</option>
                <option value="video">Vídeo em loop (local ou URL)</option>
              </Select>
              <SliderField
                label="Escurecimento do fundo (legibilidade)"
                value={draft.background.overlay}
                min={0}
                max={0.9}
                step={0.05}
                format={(value) => `${Math.round(value * 100)}%`}
                onChange={(overlay) => updateBackground({ overlay })}
              />
            </div>

            {draft.background.kind === "gradient" && (
              <div className="space-y-4">
                {draft.background.css && (
                  <Alert tone="info" className="text-sm">
                    Este tema usa as camadas luminosas originais. Editar as
                    paradas ou o ângulo troca para um gradiente simples com
                    as cores abaixo.
                  </Alert>
                )}
                <div className="grid gap-4 sm:grid-cols-3">
                  {draft.background.stops.map((stop, index) => (
                    <ColorField
                      key={index}
                      label={`Parada ${index + 1} do gradiente`}
                      value={stop}
                      onChange={(color) => {
                        const stops = [...draft.background.stops];
                        stops[index] = color;
                        updateBackground({ stops, css: undefined });
                      }}
                    />
                  ))}
                </div>
                <div className="flex flex-wrap items-end gap-4">
                  <SliderField
                    label="Ângulo do gradiente"
                    value={draft.background.angle}
                    min={0}
                    max={360}
                    step={5}
                    format={(value) => `${Math.round(value)}°`}
                    onChange={(angle) =>
                      updateBackground({ angle, css: undefined })
                    }
                  />
                  {draft.background.stops.length < 3 ? (
                    <Button
                      size="sm"
                      onClick={() =>
                        updateBackground({
                          stops: [
                            draft.background.stops[0],
                            draft.background.color,
                            draft.background.stops[1],
                          ],
                          css: undefined,
                        })
                      }
                    >
                      Adicionar parada do meio
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        updateBackground({
                          stops: [
                            draft.background.stops[0],
                            draft.background.stops[2],
                          ],
                          css: undefined,
                        })
                      }
                    >
                      Usar só 2 paradas
                    </Button>
                  )}
                </div>
              </div>
            )}

            {draft.background.kind === "solid" && (
              <ColorField
                label="Cor do fundo"
                value={draft.background.color}
                onChange={(color) => updateBackground({ color })}
              />
            )}

            {(draft.background.kind === "image" ||
              draft.background.kind === "video") && (
              <div className="space-y-4">
                <p className="text-sm leading-relaxed text-texto-suave">
                  {draft.background.kind === "image"
                    ? "Imagem PNG, JPG, WebP ou GIF de até 1,5 MB."
                    : "Vídeo MP4 ou WebM de até 6 MB, mudo e em loop."}{" "}
                  Arquivo enviado fica <strong>só neste navegador</strong> —
                  fora de backup, nuvem e pacote exportado. Em outro
                  computador, envie de novo. Se não carregar, o telão usa a
                  cor de reserva sem quebrar o culto.
                </p>
                <p className="text-sm font-semibold text-texto-secundario">
                  {pendingMedia
                    ? `Arquivo na prévia: ${pendingMedia.name} (salve para guardar)`
                    : draft.background.mediaRef
                      ? `URL: ${draft.background.mediaRef}`
                      : draft.background.mediaName
                        ? themeMedia[draft.id]
                          ? `Arquivo guardado neste navegador: ${draft.background.mediaName}`
                          : `Arquivo “${draft.background.mediaName}” não está neste navegador — envie de novo.`
                        : "Nenhuma mídia ainda."}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => mediaFileRef.current?.click()}>
                    Enviar arquivo
                  </Button>
                  <input
                    ref={mediaFileRef}
                    type="file"
                    accept={
                      draft.background.kind === "video"
                        ? "video/mp4,video/webm"
                        : "image/png,image/jpeg,image/webp,image/gif"
                    }
                    className="hidden"
                    aria-label="Arquivo de fundo do tema"
                    onChange={(event) => {
                      handleMediaFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <Button size="sm" variant="ghost" onClick={removeMedia}>
                    Remover mídia
                  </Button>
                </div>
                <div className="flex flex-wrap items-end gap-3">
                  <Input
                    label="Ou URL https da mídia"
                    wrapperClassName="min-w-64 flex-1"
                    placeholder="https://…"
                    value={mediaUrl}
                    onChange={(event) => setMediaUrl(event.target.value)}
                  />
                  <Button size="sm" onClick={applyMediaUrl}>
                    Usar URL
                  </Button>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Select
                    label="Preenchimento da mídia"
                    value={draft.background.fit}
                    onChange={(event) =>
                      updateBackground({
                        fit: event.target.value as "cover" | "contain",
                      })
                    }
                  >
                    <option value="cover">Preencher cortando (cover)</option>
                    <option value="contain">Mostrar inteira (contain)</option>
                  </Select>
                  <ColorField
                    label="Cor de reserva (se a mídia falhar)"
                    value={draft.background.color}
                    onChange={(color) => updateBackground({ color })}
                  />
                </div>
              </div>
            )}
          </fieldset>

          {/* Cores e efeitos */}
          <fieldset className="space-y-4">
            <legend className="font-bold text-texto">Cores e efeitos</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <ColorField
                label="Cor do texto"
                value={draft.textColor}
                onChange={(textColor) => updateDraft({ textColor })}
              />
              <ColorField
                label="Cor de destaque"
                value={draft.highlightColor}
                onChange={(highlightColor) => updateDraft({ highlightColor })}
              />
              <ColorField
                label="Cor da névoa"
                value={draft.mistColor}
                onChange={(mistColor) => updateDraft({ mistColor })}
              />
              <ColorField
                label="Cor dos feixes de luz"
                value={draft.beamColor}
                onChange={(beamColor) => updateDraft({ beamColor })}
              />
              <ColorField
                label="Cor do halo"
                value={draft.haloColor}
                onChange={(haloColor) => updateDraft({ haloColor })}
              />
              <ColorField
                label="Cor do brilho no chão"
                value={draft.floorColor}
                onChange={(floorColor) => updateDraft({ floorColor })}
              />
              <ColorField
                label="Cor das partículas"
                value={draft.particleColor}
                onChange={(particleColor) => updateDraft({ particleColor })}
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SliderField label="Névoa" value={draft.mistIntensity} min={0} max={2} step={0.1} format={percent} onChange={(mistIntensity) => updateDraft({ mistIntensity })} />
              <SliderField label="Feixes de luz" value={draft.beamIntensity} min={0} max={2} step={0.1} format={percent} onChange={(beamIntensity) => updateDraft({ beamIntensity })} />
              <SliderField label="Halo" value={draft.haloIntensity} min={0} max={2} step={0.1} format={percent} onChange={(haloIntensity) => updateDraft({ haloIntensity })} />
              <SliderField label="Brilho no chão" value={draft.floorIntensity} min={0} max={2} step={0.1} format={percent} onChange={(floorIntensity) => updateDraft({ floorIntensity })} />
              <SliderField label="Quantidade de partículas" value={draft.particleCount} min={0} max={120} step={5} format={(value) => `${Math.round(value)}`} onChange={(particleCount) => updateDraft({ particleCount: Math.round(particleCount) })} />
              <SliderField label="Velocidade das partículas" value={draft.particleSpeed} min={0.2} max={3} step={0.1} format={times} onChange={(particleSpeed) => updateDraft({ particleSpeed })} />
              <SliderField label="Brilho das partículas" value={draft.particleGlow} min={0} max={1} step={0.05} format={percent} onChange={(particleGlow) => updateDraft({ particleGlow })} />
              <SliderField label="Grão cinematográfico" value={draft.grain} min={0} max={0.2} step={0.01} format={(value) => value.toFixed(2).replace(".", ",")} onChange={(grain) => updateDraft({ grain })} />
              <SliderField label="Vinheta" value={draft.vignette} min={0} max={1} step={0.05} format={percent} onChange={(vignette) => updateDraft({ vignette })} />
            </div>
          </fieldset>

          {/* Letra */}
          <fieldset className="space-y-4">
            <legend className="font-bold text-texto">Letra</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Select
                label="Fonte"
                value={draft.fontFamily}
                onChange={(event) =>
                  updateDraft({
                    fontFamily: event.target.value as ThemeFontFamily,
                  })
                }
              >
                {(Object.keys(THEME_FONT_LABELS) as ThemeFontFamily[]).map(
                  (family) => (
                    <option key={family} value={family}>
                      {THEME_FONT_LABELS[family]}
                    </option>
                  ),
                )}
              </Select>
              <Select
                label="Peso da fonte"
                value={draft.fontWeight}
                onChange={(event) =>
                  updateDraft({ fontWeight: Number(event.target.value) })
                }
              >
                {[400, 500, 600, 700, 800, 900].map((weight) => (
                  <option key={weight} value={weight}>
                    {weight}
                    {weight === 900 ? " (aprovado)" : ""}
                  </option>
                ))}
              </Select>
              <Select
                label="Caixa da letra"
                value={draft.uppercase ? "maiusculas" : "normal"}
                onChange={(event) =>
                  updateDraft({ uppercase: event.target.value === "maiusculas" })
                }
              >
                <option value="maiusculas">MAIÚSCULAS (aprovado)</option>
                <option value="normal">Como foi escrita</option>
              </Select>
              <Select
                label="Alinhamento"
                value={draft.align}
                onChange={(event) =>
                  updateDraft({
                    align: event.target.value as CustomTheme["align"],
                  })
                }
              >
                <option value="left">Esquerda</option>
                <option value="center">Centro</option>
                <option value="right">Direita</option>
              </Select>
              <Select
                label="Posição vertical"
                value={draft.verticalAlign}
                onChange={(event) =>
                  updateDraft({
                    verticalAlign: event.target
                      .value as CustomTheme["verticalAlign"],
                  })
                }
              >
                <option value="top">Topo</option>
                <option value="center">Centro</option>
                <option value="bottom">Base</option>
              </Select>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <SliderField label="Tamanho da letra" value={draft.fontScale} min={0.6} max={1.6} step={0.05} format={times} onChange={(fontScale) => updateDraft({ fontScale })} />
              <SliderField label="Espaçamento entre letras" value={draft.letterSpacing} min={-0.02} max={0.3} step={0.005} format={(value) => `${value.toFixed(3).replace(".", ",")} em`} onChange={(letterSpacing) => updateDraft({ letterSpacing })} />
              <SliderField label="Altura da linha" value={draft.lineHeight} min={1} max={1.6} step={0.02} format={(value) => value.toFixed(2).replace(".", ",")} onChange={(lineHeight) => updateDraft({ lineHeight })} />
              <SliderField label="Sombra do texto" value={draft.textShadow} min={0} max={1} step={0.05} format={percent} onChange={(textShadow) => updateDraft({ textShadow })} />
              <SliderField label="Brilho da frase inteira" value={draft.textGlow} min={0} max={1} step={0.05} format={percent} onChange={(textGlow) => updateDraft({ textGlow })} />
            </div>
          </fieldset>

          {/* Animação, pulso e transição */}
          <fieldset className="space-y-4">
            <legend className="font-bold text-texto">
              Animação, pulso e transição
            </legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Select
                label="Animação de entrada do slide"
                value={draft.transition?.type ?? "herdar"}
                onChange={(event) =>
                  updateDraft({
                    transition:
                      event.target.value === "herdar"
                        ? undefined
                        : {
                            type: event.target.value as TransitionType,
                            durationMs: draft.transition?.durationMs ?? 500,
                          },
                  })
                }
              >
                <option value="herdar">Herdar do operador</option>
                <option value="none">Nenhuma (texto imediato)</option>
                <option value="fade">Fade</option>
                <option value="slide">Subir (slide)</option>
                <option value="zoom">Zoom suave</option>
              </Select>
              <SliderField
                label="Duração da entrada do slide"
                value={draft.transition?.durationMs ?? settings.transitionMs}
                min={0}
                max={2000}
                step={50}
                format={(value) => `${Math.round(value)} ms`}
                disabled={!draft.transition || draft.transition.type === "none"}
                onChange={(durationMs) =>
                  draft.transition &&
                  updateDraft({
                    transition: { ...draft.transition, durationMs },
                  })
                }
              />
              <SliderField label="Intensidade do pulso na batida" value={draft.pulseIntensity} min={0} max={1.5} step={0.1} format={percent} onChange={(pulseIntensity) => updateDraft({ pulseIntensity })} />
            </div>
            <p className="mt-4 font-bold text-texto">Reação à batida por modo (Fase 9)</p>
            <p className="text-sm text-texto-suave">
              Multiplica a reação escolhida pelo operador no painel de
              áudio. 100% em tudo é o visual aprovado.
            </p>
            <div className="mt-2 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ["light", "Pulso de luz"],
                  ["halo", "Expansão do halo"],
                  ["particles", "Partículas"],
                  ["beams", "Feixes de luz"],
                  ["wordGlow", "Brilho da frase inteira"],
                ] as const
              ).map(([key, label]) => (
                <SliderField
                  key={key}
                  label={label}
                  value={draft.reaction?.[key] ?? 1}
                  min={0}
                  max={1.5}
                  step={0.1}
                  format={percent}
                  onChange={(value) =>
                    updateDraft({
                      reaction: {
                        light: draft.reaction?.light ?? 1,
                        halo: draft.reaction?.halo ?? 1,
                        particles: draft.reaction?.particles ?? 1,
                        beams: draft.reaction?.beams ?? 1,
                        wordGlow: draft.reaction?.wordGlow ?? 1,
                        [key]: value,
                      },
                    })
                  }
                />
              ))}
            </div>
            <p className="text-sm text-texto-suave">
              A frase aparece inteira, sem acompanhar o tempo da música.
              A entrada opcional só acontece ao trocar de slide, com a
              duração escolhida; o responsável avança no momento certo.
              A transição do item do plano ainda tem prioridade. Pulso em 0%
              desliga a reação à batida neste tema.
            </p>
          </fieldset>
        </div>
      )}
    </div>
  );
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function times(value: number): string {
  return `${value.toFixed(2).replace(/0$/, "").replace(".", ",")}×`;
}

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (color: string) => void;
}) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }
  return (
    <div>
      <span className="mb-1.5 block text-sm font-semibold text-texto-secundario">
        {label}
      </span>
      <span className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={normalizeHexColor(value) ?? "#000000"}
          onChange={(event) => onChange(event.target.value)}
          className="h-10 w-14 shrink-0 cursor-pointer rounded-campo border border-linha bg-superficie-fundo p-1"
        />
        <input
          aria-label={`${label} (hexadecimal)`}
          value={text}
          maxLength={7}
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value);
            const color = normalizeHexColor(event.target.value);
            if (color) onChange(color);
          }}
          onBlur={() => setText(value)}
          className="min-w-0 flex-1 rounded-campo border border-linha bg-superficie-fundo px-3 py-2 font-mono text-sm text-texto uppercase transition duration-200 ease-suave outline-none hover:border-linha-forte focus:border-dourado focus:ring-2 focus:ring-dourado/30"
        />
      </span>
    </div>
  );
}

function SliderField({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold text-texto-secundario">
        {label}
        <span className="font-bold text-texto">{format(value)}</span>
      </span>
      <input
        type="range"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="w-full accent-dourado disabled:opacity-50"
      />
    </label>
  );
}
