"use client";

/**
 * Plano do culto imprimível (Fase 6): lê o culto salvo neste navegador
 * (mesma fonte do operador) e monta a ordem em papel — blocos, itens,
 * responsáveis e durações. Sem rede: funciona offline como o resto.
 */

import { useState } from "react";
import { loadInitialLocalState } from "@/lib/repository";
import {
  PLAN_ITEM_TYPE_LABELS,
  SERVICE_TYPE_LABELS,
  formatPlanDuration,
  groupPlanItems,
  planItemDurationSec,
  planItemTitle,
  totalDurationSec,
} from "@/lib/service-plan";
import type { ServicePlan, Song } from "@/lib/types";

export function PrintablePlan() {
  // Só roda no navegador (a página usa ssr:false, como a home): lê o
  // culto salvo neste computador já na primeira renderização.
  const [data] = useState<{ service: ServicePlan | null; songs: Song[] }>(
    () => {
      const id = new URLSearchParams(window.location.search).get("id");
      const local = loadInitialLocalState();
      const service =
        local.services.find((candidate) => candidate.id === id) ??
        local.services.find(
          (candidate) => candidate.id === local.activeServiceId,
        ) ??
        null;
      return { service, songs: local.songs };
    },
  );

  const { service, songs } = data;
  if (!service) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-10 text-texto">
        <h1 className="text-2xl font-black">Plano não encontrado</h1>
        <p className="mt-2 text-texto-suave">
          Este culto não está salvo neste navegador. Abra o LouvorPro, monte
          o plano na aba Plano do culto e tente imprimir de novo.
        </p>
      </main>
    );
  }

  const total = totalDurationSec(service, songs);
  const when = service.date
    ? `${service.date.split("-").reverse().join("/")}${service.time ? ` às ${service.time}` : ""}`
    : "Sem data";
  const groups = groupPlanItems(service.items);
  const groupStarts = groups.map((_, groupIndex) =>
    groups
      .slice(0, groupIndex)
      .reduce((sum, group) => sum + group.entries.length, 0),
  );

  return (
    <main className="mx-auto max-w-3xl bg-white px-6 py-10 text-neutral-900 print:px-0 print:py-0">
      <div className="mb-6 flex items-start justify-between gap-4 print:hidden">
        <p className="text-sm text-neutral-500">
          Prévia de impressão do plano do culto.
        </p>
        <button
          type="button"
          onClick={() => window.print()}
          className="rounded-full bg-neutral-900 px-5 py-2 font-bold text-white"
        >
          Imprimir
        </button>
      </div>

      <header className="border-b-2 border-neutral-900 pb-4">
        <h1 className="text-3xl font-black">{service.name}</h1>
        <p className="mt-1 text-neutral-600">
          {SERVICE_TYPE_LABELS[service.type]} · {when}
          {service.leader ? ` · Responsável: ${service.leader}` : ""}
          {total > 0 ? ` · Duração estimada: ${formatPlanDuration(total)}` : ""}
        </p>
        {service.notes && (
          <p className="mt-2 text-neutral-600">{service.notes}</p>
        )}
      </header>

      {groups.map(({ group, entries }, groupIndex) => (
        <section key={`${group}-${entries[0].index}`} className="mt-6">
          {service.items.some((item) => item.group?.trim()) && (
            <h2 className="mb-2 text-sm font-black tracking-[0.24em] uppercase">
              {group}
            </h2>
          )}
          <ol className="space-y-2">
            {entries.map(({ item }, entryIndex) => {
              const position = groupStarts[groupIndex] + entryIndex + 1;
              const duration = planItemDurationSec(item, songs);
              return (
                <li
                  key={item.id}
                  className="flex items-baseline gap-3 border-b border-neutral-200 pb-2"
                >
                  <span className="w-8 shrink-0 text-right text-lg font-black">
                    {position}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="font-bold">
                      {planItemTitle(item, songs)}
                    </span>
                    <span className="text-neutral-500">
                      {" "}
                      · {PLAN_ITEM_TYPE_LABELS[item.type]}
                      {item.type === "bible" && item.bibleReference
                        ? ` · ${item.bibleReference}`
                        : ""}
                      {item.responsible ? ` · ${item.responsible}` : ""}
                    </span>
                    {item.body && item.type !== "bible" && (
                      <span className="block text-neutral-600">{item.body}</span>
                    )}
                    {item.notes && (
                      <span className="block text-sm text-neutral-500">
                        Obs.: {item.notes}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 font-semibold text-neutral-600">
                    {duration > 0 ? formatPlanDuration(duration) : ""}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}

      {service.items.length === 0 && (
        <p className="mt-6 text-neutral-500">Plano vazio.</p>
      )}

      <footer className="mt-10 border-t border-neutral-200 pt-3 text-sm text-neutral-400">
        LouvorPro — plano do culto
      </footer>
    </main>
  );
}
