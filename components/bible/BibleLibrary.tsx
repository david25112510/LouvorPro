"use client";

import { useRef, useState } from "react";
import {
  availableTranslations,
  clearHistory,
  createBibleList,
  planProgress,
  removeBibleList,
  removeBookmark,
  removeFavorite,
  removeFromBibleList,
  togglePlanItemDone,
} from "@/lib/bible-library";
import type { UseBible } from "@/hooks/useBible";
import type { BibleSavedReference } from "@/lib/types";
import {
  Alert,
  Badge,
  Button,
  Input,
  Select,
} from "@/components/ui";

/**
 * Biblioteca pessoal da Bíblia (Fase 10): favoritos, histórico de
 * projetadas/lidas, marcadores, anotações, listas/planos de leitura,
 * traduções (seleção, comparação e importação com aviso de direitos)
 * e versículo do dia. Tudo em Settings.bible (backup/nuvem), exceto o
 * texto importado, que fica neste navegador.
 */
export function BibleLibrary({
  bible,
  onOpen,
  onProjectLabel,
  onAddToPlan,
}: {
  bible: Omit<UseBible, "inputRef">;
  onOpen: (label: string) => void;
  onProjectLabel: (label: string) => void;
  onAddToPlan: (referenceLabel: string) => void;
}) {
  const { settings } = bible;
  const [historyFilter, setHistoryFilter] = useState<
    "todas" | "projetada" | "lida"
  >("todas");
  const [newListName, setNewListName] = useState("");
  const [newListKind, setNewListKind] = useState<"lista" | "plano">("lista");
  const [importError, setImportError] = useState<string | null>(null);
  const [importWarnings, setImportWarnings] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [licensed, setLicensed] = useState(false);
  const [importedName, setImportedName] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const translations = availableTranslations(settings);
  const history = settings.history.filter(
    (entry) => historyFilter === "todas" || entry.kind === historyFilter,
  );

  const referenceActions = (item: BibleSavedReference) => (
    <span className="flex flex-wrap gap-1">
      <Button size="sm" onClick={() => onOpen(item.reference)}>
        Abrir
      </Button>
      <Button size="sm" onClick={() => onProjectLabel(item.reference)}>
        Projetar
      </Button>
      <Button size="sm" onClick={() => onAddToPlan(item.reference)}>
        + Plano
      </Button>
    </span>
  );

  const importFile = async (file: File) => {
    setImportError(null); setImportWarnings([]); setImportedName(false);
    if (!licensed) { setImportError("Confirme que tem direito de usar o texto antes de importar."); return; }
    if (file.size > 32_000_000) { setImportError("Arquivo acima de 32 MB; confira o limite do formato JSON."); return; }
    setImporting(true);
    try {
      const result = await bible.importTranslation(await file.text());
      setImportError(result.error); setImportWarnings(result.warnings); setImportedName(result.savedText);
    } catch { setImportError("Não consegui ler este arquivo. Tente de novo."); }
    finally { setImporting(false); }

  };

  return (
    <div className="mt-4 space-y-3">
      <details className="rounded-campo border border-linha/70 p-4" open={settings.favorites.length > 0}>
        <summary className="cursor-pointer font-bold text-texto">
          Favoritos, histórico e marcadores
        </summary>

        <h4 className="mt-4 font-semibold text-texto-secundario">
          Favoritos ({settings.favorites.length})
        </h4>
        {settings.favorites.length === 0 ? (
          <p className="mt-1 text-sm text-texto-suave">
            Nenhum favorito ainda — abra um trecho e toque em “Favoritar”.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {settings.favorites.map((favorite) => (
              <li
                key={favorite.id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold text-texto">
                  ★ {favorite.reference}
                  {favorite.note && (
                    <span className="block text-sm font-normal text-texto-suave">
                      {favorite.note}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-1">
                  {referenceActions(favorite)}
                  <Button
                    size="sm"
                    onClick={() =>
                      bible.updateSettings((current) =>
                        removeFavorite(current, favorite.id),
                      )
                    }
                  >
                    Remover
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2">
          <h4 className="font-semibold text-texto-secundario">
            Histórico ({settings.history.length})
          </h4>
          <Select
            label="Filtrar histórico"
            labelHidden
            wrapperClassName="min-w-40"
            value={historyFilter}
            onChange={(event) =>
              setHistoryFilter(event.target.value as typeof historyFilter)
            }
          >
            <option value="todas">Projetadas e lidas</option>
            <option value="projetada">Só projetadas</option>
            <option value="lida">Só lidas</option>
          </Select>
          {settings.history.length > 0 && (
            <Button
              size="sm"
              onClick={() =>
                bible.updateSettings((current) => clearHistory(current))
              }
            >
              Limpar histórico
            </Button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="mt-1 text-sm text-texto-suave">
            Nada por aqui ainda.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {history.slice(0, 40).map((entry) => (
              <li key={entry.id}>
                <Button
                  size="sm"
                  onClick={() => onOpen(entry.reference)}
                  title={entry.kind === "projetada" ? "Projetada" : "Lida"}
                >
                  {entry.reference}
                  <span className="ml-1 text-xs opacity-70">
                    {entry.kind === "projetada" ? "telão" : "leitura"}
                  </span>
                </Button>
              </li>
            ))}
          </ul>
        )}

        <h4 className="mt-5 font-semibold text-texto-secundario">
          Marcadores ({settings.bookmarks.length})
        </h4>
        {settings.bookmarks.length === 0 ? (
          <p className="mt-1 text-sm text-texto-suave">
            Use “Marcar onde parei” num trecho para retomar a leitura depois.
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {settings.bookmarks.map((bookmark) => (
              <li
                key={bookmark.id}
                className="flex flex-wrap items-center justify-between gap-2"
              >
                <span className="font-semibold text-texto">
                  {bookmark.label ? `${bookmark.label} — ` : ""}
                  {bookmark.reference}
                </span>
                <span className="flex flex-wrap gap-1">
                  {referenceActions(bookmark)}
                  <Button
                    size="sm"
                    onClick={() =>
                      bible.updateSettings((current) =>
                        removeBookmark(current, bookmark.id),
                      )
                    }
                  >
                    Remover
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        )}

        <h4 className="mt-5 font-semibold text-texto-secundario">
          Anotações ({settings.notes.length})
        </h4>
        {settings.notes.length === 0 ? (
          <p className="mt-1 text-sm text-texto-suave">
            Anotações por passagem aparecem aqui (nunca vão ao telão).
          </p>
        ) : (
          <ul className="mt-2 space-y-2">
            {settings.notes.map((note) => (
              <li key={note.id}>
                <span className="font-semibold text-texto">
                  {note.reference}
                </span>{" "}
                <span className="text-sm text-texto-suave">{note.text}</span>{" "}
                <Button size="sm" onClick={() => onOpen(note.reference)}>
                  Abrir
                </Button>
              </li>
            ))}
          </ul>
        )}
      </details>

      <details className="rounded-campo border border-linha/70 p-4">
        <summary className="cursor-pointer font-bold text-texto">
          Listas e planos de leitura
        </summary>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Input
            label="Nome da lista ou plano"
            wrapperClassName="min-w-52 flex-1"
            placeholder="Ex.: Versículos da ceia"
            value={newListName}
            onChange={(event) => setNewListName(event.target.value)}
          />
          <Select
            label="Tipo"
            wrapperClassName="min-w-40"
            value={newListKind}
            onChange={(event) =>
              setNewListKind(event.target.value as typeof newListKind)
            }
          >
            <option value="lista">Lista</option>
            <option value="plano">Plano de leitura</option>
          </Select>
          <Button
            disabled={!newListName.trim()}
            onClick={() => {
              bible.updateSettings(
                (current) =>
                  createBibleList(current, newListName, newListKind).settings,
              );
              setNewListName("");
            }}
          >
            Criar
          </Button>
        </div>
        {settings.lists.length === 0 ? (
          <p className="mt-3 text-sm text-texto-suave">
            Crie uma lista (ex.: textos do culto) ou um plano de leitura e
            adicione trechos pelo botão “Adicionar à lista” na prévia.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {settings.lists.map((list) => {
              const progress = planProgress(list);
              return (
                <div key={list.id}>
                  <p className="flex flex-wrap items-center gap-2 font-semibold text-texto">
                    {list.name}
                    <Badge>
                      {list.kind === "plano" ? "Plano de leitura" : "Lista"}
                    </Badge>
                    {list.kind === "plano" && progress.total > 0 && (
                      <span className="text-sm font-normal text-texto-suave">
                        {progress.done}/{progress.total} lidos
                      </span>
                    )}
                    <Button
                      size="sm"
                      onClick={() =>
                        bible.updateSettings((current) =>
                          removeBibleList(current, list.id),
                        )
                      }
                    >
                      Excluir
                    </Button>
                  </p>
                  {list.items.length === 0 ? (
                    <p className="mt-1 text-sm text-texto-suave">
                      Vazia — adicione trechos pela prévia do trecho.
                    </p>
                  ) : (
                    <ol className="mt-2 space-y-2">
                      {list.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2"
                        >
                          <span className="text-texto">
                            {list.kind === "plano" && (
                              <label className="mr-2 inline-flex items-center gap-1 text-sm text-texto-suave">
                                <input
                                  type="checkbox"
                                  checked={Boolean(item.doneAt)}
                                  onChange={() =>
                                    bible.updateSettings((current) =>
                                      togglePlanItemDone(
                                        current,
                                        list.id,
                                        item.id,
                                      ),
                                    )
                                  }
                                />
                                {item.day ? `Dia ${item.day}` : "Lido"}
                              </label>
                            )}
                            <span
                              className={
                                item.doneAt
                                  ? "font-semibold line-through opacity-60"
                                  : "font-semibold"
                              }
                            >
                              {item.reference}
                            </span>
                          </span>
                          <span className="flex flex-wrap gap-1">
                            {referenceActions(item)}
                            <Button
                              size="sm"
                              onClick={() =>
                                bible.updateSettings((current) =>
                                  removeFromBibleList(
                                    current,
                                    list.id,
                                    item.id,
                                  ),
                                )
                              }
                            >
                              Remover
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </details>

      <details className="rounded-campo border border-linha/70 p-4">
        <summary className="cursor-pointer font-bold text-texto">
          Traduções
        </summary>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select
            label="Tradução (leitura e telão)"
            wrapperClassName="min-w-56 flex-1"
            value={settings.translationId}
            onChange={(event) =>
              bible.updateSettings((current) => ({
                ...current,
                translationId: event.target.value,
                compareTranslationId:
                  current.compareTranslationId === event.target.value
                    ? undefined
                    : current.compareTranslationId,
              }))
            }
          >
            {translations.map((info) => (
              <option key={info.id} value={info.id}>
                {info.name}
                {info.source === "importada" &&
                !bible.hasImportedText(info.id)
                  ? " (texto não está neste computador)"
                  : ""}
              </option>
            ))}
          </Select>
          <Select
            label="Comparar na prévia"
            wrapperClassName="min-w-56 flex-1"
            value={settings.compareTranslationId ?? ""}
            onChange={(event) =>
              bible.updateSettings((current) => ({
                ...current,
                compareTranslationId: event.target.value || undefined,
              }))
            }
          >
            <option value="">Sem comparação</option>
            {translations
              .filter((info) => info.id !== settings.translationId)
              .map((info) => (
                <option key={info.id} value={info.id}>
                  {info.name}
                </option>
              ))}
          </Select>
        </div>
        <ul className="mt-3 space-y-2 text-sm text-texto-suave">
          {translations.map((info) => (
            <li key={info.id}>
              <strong className="text-texto">{info.name}</strong> —{" "}
              {info.license}. {info.credit}
              {info.source === "importada" && (
                <>
                  {" "}
                  <Badge>
                    {bible.hasImportedText(info.id)
                      ? "texto neste computador"
                      : "texto ausente aqui — importe de novo"}
                  </Badge>{" "}
                  <Button
                    size="sm"
                    onClick={async () => {
                      if (!window.confirm(`Remover “${info.name}” deste computador? Guarde o arquivo original para reimportar.`)) return;
                      setImportError(await bible.removeTranslation(info.id));
                    }}
                    disabled={importing}
                  >
                    Remover tradução
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
        <Alert tone="info" className="mt-4">
          <strong>Importar outra tradução:</strong> só importe texto que
          você tem direito de usar (licença livre ou autorização do
          detentor). O LouvorPro não baixa nem distribui traduções
          protegidas; o crédito e a licença informados no arquivo são
          exibidos junto ao texto, e a responsabilidade pelo uso é de
          quem importa. Formato do arquivo no guia do usuário
          (<em>louvorpro-biblia</em>). O texto fica só neste navegador —
          backup e nuvem guardam apenas o cadastro.
        </Alert>
        <label className="mt-3 flex items-center gap-2 text-sm text-texto">
          <input type="checkbox" checked={licensed} onChange={(event) => setLicensed(event.target.checked)} />
          Tenho licença ou autorização para usar este texto.
        </label>
        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Arquivo JSON da tradução"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
          <Button disabled={!licensed || importing || !bible.importedReady} onClick={() => fileRef.current?.click()}>
            {importing ? "Importando…" : "Importar tradução (JSON)"}
          </Button>
        </div>
        {importError && (
          <Alert tone="alerta" className="mt-3">
            {importError}
          </Alert>
        )}
        {importedName && <Alert tone="sucesso" className="mt-3">Tradução guardada neste computador e selecionada para leitura.</Alert>}
        {importWarnings.length > 0 && (
          <Alert tone="info" className="mt-3">
            Importada com avisos: {importWarnings.join(" ")}
          </Alert>
        )}
      </details>

      <details className="rounded-campo border border-linha/70 p-4">
        <summary className="cursor-pointer font-bold text-texto">
          Versículo do dia (tela de espera/logo)
        </summary>
        <label className="mt-3 flex items-center gap-2 text-sm text-texto">
          <input
            type="checkbox"
            checked={settings.verseOfDay.enabled}
            onChange={(event) =>
              bible.updateSettings((current) => ({
                ...current,
                verseOfDay: {
                  ...current.verseOfDay,
                  enabled: event.target.checked,
                },
              }))
            }
          />
          Mostrar na tela de logo/espera
        </label>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Select
            label="Modo"
            wrapperClassName="min-w-48"
            value={settings.verseOfDay.mode}
            onChange={(event) =>
              bible.updateSettings((current) => ({
                ...current,
                verseOfDay: {
                  ...current.verseOfDay,
                  mode: event.target.value as "fixa" | "lista",
                },
              }))
            }
          >
            <option value="fixa">Referência fixa</option>
            <option value="lista">Girar por uma lista (um por dia)</option>
          </Select>
          {settings.verseOfDay.mode === "fixa" ? (
            <Input
              label="Referência do versículo do dia"
              wrapperClassName="min-w-52 flex-1"
              placeholder="Ex.: Salmos 118:24"
              value={settings.verseOfDay.reference ?? ""}
              onChange={(event) =>
                bible.updateSettings((current) => ({
                  ...current,
                  verseOfDay: {
                    ...current.verseOfDay,
                    reference: event.target.value,
                  },
                }))
              }
            />
          ) : (
            <Select
              label="Lista do versículo do dia"
              wrapperClassName="min-w-52 flex-1"
              value={settings.verseOfDay.listId ?? ""}
              onChange={(event) =>
                bible.updateSettings((current) => ({
                  ...current,
                  verseOfDay: {
                    ...current.verseOfDay,
                    listId: event.target.value || undefined,
                  },
                }))
              }
            >
              <option value="">Escolha a lista…</option>
              {settings.lists.map((list) => (
                <option key={list.id} value={list.id}>
                  {list.name} ({list.items.length} itens)
                </option>
              ))}
            </Select>
          )}
        </div>
        {bible.verseOfDay ? (
          <p className="mt-3 text-sm leading-relaxed text-texto-suave">
            Hoje: <strong className="text-texto">{bible.verseOfDay.label}</strong>{" "}
            — {bible.verseOfDay.text}{" "}
            <span className="block text-xs">{bible.verseOfDay.credit}</span>
          </p>
        ) : (
          settings.verseOfDay.enabled && (
            <p className="mt-3 text-sm text-texto-suave">
              Configure uma referência válida (ou uma lista com itens) para
              o versículo aparecer na tela de logo.
            </p>
          )
        )}
      </details>
    </div>
  );
}
