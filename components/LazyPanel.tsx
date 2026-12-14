"use client";

/**
 * Carregamento sob demanda de painéis pesados (Fase 18).
 *
 * Bíblia, estúdio de temas, transmissão, conta/equipe, biblioteca e
 * plano saem do pacote inicial do operador: o culto abre com o
 * caminho crítico (prévia/ao vivo/comandos) e cada painel baixa o
 * seu pedaço (chunk) quando aparece na tela.
 *
 * Offline sem quebrar: chunk já baixado fica no cache do service
 * worker (cache-first em /_next/static); "Preparar para offline"
 * chama preloadAllLazyPanels() antes de preparar, então todos os
 * painéis entram no cache antes do culto. Se mesmo assim um painel
 * for aberto offline sem nunca ter baixado, ele mostra mensagem
 * clara com "tentar de novo" — o operador e o telão seguem vivos,
 * nada de tela de erro no meio do culto.
 */

import {
  useEffect,
  useRef,
  useState,
  type FunctionComponent,
} from "react";
import { Alert, Button } from "@/components/ui";

type Loader<C> = () => Promise<{ default: C }>;

const preloaders = new Set<() => Promise<unknown>>();

/** Baixa todos os painéis sob demanda (preparo offline). Falha de um não trava os outros. */
export async function preloadAllLazyPanels(): Promise<{
  loaded: number;
  failed: number;
}> {
  const results = await Promise.allSettled(
    [...preloaders].map((preload) => preload()),
  );
  return {
    loaded: results.filter((result) => result.status === "fulfilled").length,
    failed: results.filter((result) => result.status === "rejected").length,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- genérico sobre qualquer painel: as props concretas são inferidas do loader
export function lazyPanel<C extends FunctionComponent<any>>(
  load: Loader<C>,
  label: string,
): C {
  let cached: C | null = null;
  let pending: Promise<C> | null = null;

  const preload = (): Promise<C> => {
    if (cached) return Promise.resolve(cached);
    pending ??= load()
      .then((mod) => {
        cached = mod.default;
        return cached;
      })
      .catch((error: unknown) => {
        // Não guarda a falha: "tentar de novo" (ou voltar a rede)
        // precisa poder baixar de verdade.
        pending = null;
        throw error;
      });
    return pending;
  };
  preloaders.add(preload);

  function LazyPanel(props: Parameters<C>[0]) {
    const [Component, setComponent] = useState<C | null>(
      () => cached,
    );
    const [failed, setFailed] = useState(false);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
      if (Component) return;
      let cancelled = false;
      preload()
        .then((loaded) => {
          if (!cancelled) setComponent(() => loaded);
        })
        .catch(() => {
          if (!cancelled) setFailed(true);
        });
      return () => {
        cancelled = true;
      };
      // attempt religa a tentativa pelo botão.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [attempt]);

    if (Component) {
      const Loaded = Component as FunctionComponent<Parameters<C>[0]>;
      return <Loaded {...props} />;
    }
    if (failed) {
      return (
        <Alert
          tone="alerta"
          className="my-4"
          actions={
            <Button
              size="sm"
              onClick={() => {
                setFailed(false);
                setAttempt((current) => current + 1);
              }}
            >
              Tentar de novo
            </Button>
          }
        >
          Não consegui carregar {label}. Se você está sem internet e
          este painel nunca foi aberto neste computador, conecte uma
          vez e use “Preparar para offline” antes do culto. O telão e
          os comandos principais continuam funcionando.
        </Alert>
      );
    }
    return (
      <p className="my-4 text-sm text-texto-suave" role="status">
        Carregando {label}…
      </p>
    );
  }
  LazyPanel.displayName = `LazyPanel(${label})`;
  return LazyPanel as C;
}

/**
 * Monta o conteúdo só quando ele se aproxima da tela (Fase 18):
 * painéis abaixo da dobra do operador não renderizam (nem baixam o
 * chunk) na abertura do culto. Quem navega por teclado encontra um
 * botão "Abrir" no lugar — focar/clicar monta na hora, sem depender
 * de rolagem. O preparo offline pré-carrega os chunks mesmo assim.
 */
export function DeferredMount({
  label,
  forceMount = false,
  children,
}: {
  label: string;
  /** Monta já (ex.: pedido de pareamento esperando aprovação). */
  forceMount?: boolean;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (mounted) return;
    const element = ref.current;
    if (!element || typeof IntersectionObserver === "undefined") {
      setMounted(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setMounted(true);
          observer.disconnect();
        }
      },
      { rootMargin: "800px 0px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [mounted]);

  if (mounted || forceMount) return <>{children}</>;
  return (
    <div
      ref={ref}
      className="mt-6 flex min-h-32 flex-wrap items-center justify-between gap-3 rounded-cartao border border-linha bg-superficie/90 px-5 py-4"
    >
      <p className="font-bold text-texto">{label}</p>
      <Button size="sm" onClick={() => setMounted(true)}>
        Abrir painel
      </Button>
    </div>
  );
}
