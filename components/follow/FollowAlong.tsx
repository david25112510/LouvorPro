"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  clampFollowFontScale,
  followPollDelayMs,
  followSyncStatus,
  stepFollowFontScale,
  type FollowPublicState,
} from "@/lib/follow-along";
import { apiUrl } from "@/lib/platform/api";
import { chordLineForDisplay } from "@/lib/chords";

/**
 * Página pública da letra no celular (decisão D31): abre no
 * navegador do celular da congregação, sem instalar e sem conta.
 *
 * Leve de propósito (celular fraco, Wi-Fi da igreja): um polling
 * curto com ETag, sem tema/animação do telão, fonte ajustável pela
 * pessoa, tema escuro confortável e estado honesto — reconectando
 * esmaece a letra com aviso, sem conexão esconde a letra em vez de
 * mostrar letra velha como se fosse a atual. Somente leitura:
 * nenhum comando, nenhum dado de operador/equipe, nenhuma
 * mensagem do palco (o servidor só entrega o estado público).
 */

type ServerStatus =
  | "ok"
  | "desligado"
  | "codigo"
  | "aguardando"
  | "cheio"
  | "indisponivel"
  | "carregando";

interface EstadoResponse {
  status: ServerStatus;
  version: number;
  state?: FollowPublicState;
  error?: string;
}

const FONT_STORAGE_KEY = "louvorpro.acompanhar.fonte";
const READER_STORAGE_KEY = "louvorpro.acompanhar.leitor";

function readerId(): string {
  try {
    const saved = window.sessionStorage.getItem(READER_STORAGE_KEY);
    if (saved) return saved;
    const created = `leitor-${Math.random().toString(36).slice(2, 12)}`;
    window.sessionStorage.setItem(READER_STORAGE_KEY, created);
    return created;
  } catch {
    return "leitor-anonimo";
  }
}

function formatCountdown(endsAt: number, now: number): string {
  const remaining = Math.max(0, Math.ceil((endsAt - now) / 1000));
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function FollowAlong() {
  const [sala] = useState<string | null>(() =>
    typeof window === "undefined"
      ? null
      : new URLSearchParams(window.location.search).get("sala"),
  );
  const [serverStatus, setServerStatus] = useState<ServerStatus>("carregando");
  const [publicState, setPublicState] = useState<FollowPublicState | null>(
    null,
  );
  const [previousPhrase, setPreviousPhrase] = useState("");
  const [lastOkAt, setLastOkAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [fontScale, setFontScale] = useState(() => {
    try {
      const saved =
        typeof window === "undefined"
          ? null
          : window.localStorage.getItem(FONT_STORAGE_KEY);
      return saved ? clampFollowFontScale(Number(saved)) : 1;
    } catch {
      return 1;
    }
  });
  const [code, setCode] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [entering, setEntering] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  const etagRef = useRef<string | null>(null);
  const failuresRef = useRef(0);
  const currentRef = useRef<HTMLDivElement>(null);
  const lastUserScrollRef = useRef(0);
  const phraseRef = useRef("");
  const publicStateRef = useRef<FollowPublicState | null>(null);

  // Reduced-motion acompanha a preferência do sistema ao vivo.
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const changeFont = useCallback((direction: 1 | -1) => {
    setFontScale((current) => {
      const next = stepFollowFontScale(current, direction);
      try {
        window.localStorage.setItem(FONT_STORAGE_KEY, String(next));
      } catch {
        // Preferência não salva: vale nesta visita.
      }
      return next;
    });
  }, []);

  // Tela acesa enquanto acompanha (quando o navegador permite).
  useEffect(() => {
    let wakeLock: { release: () => Promise<void> } | null = null;
    let cancelled = false;
    const request = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: {
            request: (type: "screen") => Promise<{ release: () => Promise<void> }>;
          };
        };
        if (nav.wakeLock && document.visibilityState === "visible") {
          wakeLock = await nav.wakeLock.request("screen");
          if (cancelled) await wakeLock.release().catch(() => undefined);
        }
      } catch {
        // Sem wake lock: a pessoa toca na tela como sempre.
      }
    };
    void request();
    const onVisible = () => {
      if (document.visibilityState === "visible") void request();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      void wakeLock?.release().catch(() => undefined);
    };
  }, []);

  // Rolagem da pessoa manda: a rolagem automática não arranca a
  // página de quem está lendo com o dedo na tela.
  useEffect(() => {
    const mark = () => {
      lastUserScrollRef.current = Date.now();
    };
    window.addEventListener("touchmove", mark, { passive: true });
    window.addEventListener("wheel", mark, { passive: true });
    return () => {
      window.removeEventListener("touchmove", mark);
      window.removeEventListener("wheel", mark);
    };
  }, []);

  const fetchState = useCallback(async (): Promise<number> => {
    const query = sala ? `?sala=${encodeURIComponent(sala)}` : "";
    const headers: Record<string, string> = {
      "x-louvorpro-leitor": readerId(),
    };
    if (etagRef.current) headers["if-none-match"] = etagRef.current;
    const response = await fetch(apiUrl(`/api/acompanhar/estado${query}`), {
      headers,
      cache: "no-store",
    });
    if (response.status === 304) {
      failuresRef.current = 0;
      setLastOkAt(Date.now());
      return followPollDelayMs({ failures: 0, hidden: document.hidden });
    }
    const data = (await response.json()) as EstadoResponse;
    failuresRef.current = 0;
    setLastOkAt(Date.now());
    setServerStatus(data.status);
    if (data.status === "ok" && data.state) {
      etagRef.current = response.headers.get("etag");
      const current = publicStateRef.current;
      if (
        current?.kind === "letra" &&
        data.state.kind === "letra" &&
        current.phrase &&
        current.phrase !== data.state.phrase &&
        current.title === data.state.title
      ) {
        setPreviousPhrase(current.phrase);
      } else if (
        data.state.kind !== "letra" ||
        current?.title !== data.state.title
      ) {
        setPreviousPhrase("");
      }
      publicStateRef.current = data.state;
      setPublicState(data.state);
    } else {
      // Status sem letra: limpa o ETag para a próxima leitura vir
      // inteira quando o operador ligar/voltar.
      etagRef.current = null;
      if (data.status !== "aguardando") {
        publicStateRef.current = null;
        setPublicState(null);
        setPreviousPhrase("");
      }
    }
    return data.status === "desligado" || data.status === "indisponivel"
      ? 5_000
      : followPollDelayMs({ failures: 0, hidden: document.hidden });
  }, [sala]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const tick = async () => {
      let delay: number;
      try {
        delay = await fetchState();
      } catch {
        failuresRef.current += 1;
        delay = followPollDelayMs({
          failures: failuresRef.current,
          hidden: document.hidden,
        });
      }
      if (!cancelled) timer = window.setTimeout(() => void tick(), delay);
    };
    void tick();
    const onVisible = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        if (timer !== undefined) window.clearTimeout(timer);
        void tick();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [fetchState]);

  // Relógio leve para sincronia/contagem (1 s, sem custo de rede).
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Rolagem automática suave: frase atual no centro ao trocar,
  // respeitando reduced-motion e a rolagem manual recente.
  const currentPhrase = publicState?.phrase ?? "";
  useEffect(() => {
    if (!currentPhrase || currentPhrase === phraseRef.current) return;
    phraseRef.current = currentPhrase;
    if (Date.now() - lastUserScrollRef.current < 8_000) return;
    currentRef.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "center",
    });
  }, [currentPhrase, reducedMotion]);

  const enterWithCode = async () => {
    setEntering(true);
    setCodeError(null);
    try {
      const response = await fetch(apiUrl("/api/acompanhar/entrar"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sala: sala ?? undefined, code }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        setCodeError(
          data?.error ?? "Código não confere. Confira com o operador.",
        );
        return;
      }
      setCode("");
      etagRef.current = null;
      await fetchState().catch(() => undefined);
    } catch {
      setCodeError("Sem conexão com o servidor. Confira o Wi-Fi e tente de novo.");
    } finally {
      setEntering(false);
    }
  };

  const sync = followSyncStatus({ lastOkAt, now });
  const showState =
    serverStatus === "ok" && publicState && sync !== "sem-conexao";
  const dimmed = sync === "reconectando" && serverStatus === "ok";
  const announcement = showState
    ? [publicState.title, publicState.phrase].filter(Boolean).join(". ")
    : "";

  return (
    <main className="min-h-screen bg-noite text-texto">
      <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-linha bg-noite/95 px-4 py-2 backdrop-blur">
        <p className="font-display text-base font-black tracking-tight">
          Louvor<span className="text-dourado">Pro</span>
          <span className="ml-2 text-sm font-semibold text-texto-suave">
            Letra no celular
          </span>
        </p>
        <span
          className="ml-auto inline-flex items-center gap-2 text-xs font-semibold text-texto-suave"
          role="status"
        >
          <span
            aria-hidden
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              sync === "sincronizado" && serverStatus === "ok"
                ? "bg-sucesso"
                : "bg-alerta"
            }`}
          />
          {serverStatus === "ok"
            ? sync === "sincronizado"
              ? "Sincronizado com o telão"
              : sync === "reconectando"
                ? "Reconectando…"
                : "Sem conexão"
            : serverStatus === "carregando"
              ? "Conectando…"
              : "Aguardando"}
        </span>
        <span className="inline-flex items-center gap-1">
          <button
            type="button"
            aria-label="Diminuir a fonte"
            onClick={() => changeFont(-1)}
            className="min-h-11 min-w-11 rounded-lg border border-linha-forte bg-superficie px-2 text-sm font-bold text-texto"
          >
            A−
          </button>
          <button
            type="button"
            aria-label="Aumentar a fonte"
            onClick={() => changeFont(1)}
            className="min-h-11 min-w-11 rounded-lg border border-linha-forte bg-superficie px-2 text-base font-bold text-texto"
          >
            A+
          </button>
        </span>
      </header>

      {/* Leitor de tela: anuncia a frase atual sem atropelar. */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <div className="mx-auto w-full max-w-2xl px-5 pt-8 pb-24">
        {serverStatus === "carregando" && (
          <p className="text-center text-lg text-texto-secundario">
            Conectando ao telão…
          </p>
        )}

        {serverStatus === "codigo" && (
          <section aria-label="Código de acesso" className="pt-10 text-center">
            <h1 className="font-display text-2xl font-black">
              Digite o código da igreja
            </h1>
            <p className="mt-2 text-texto-secundario">
              O operador mostra um código de 6 dígitos no telão ou
              anuncia no culto.
            </p>
            <form
              className="mt-6 flex flex-col items-center gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                void enterWithCode();
              }}
            >
              <label htmlFor="codigo-acompanhar" className="sr-only">
                Código de 6 dígitos
              </label>
              <input
                id="codigo-acompanhar"
                value={code}
                onChange={(event) =>
                  setCode(event.target.value.replace(/\D/g, "").slice(0, 6))
                }
                inputMode="numeric"
                autoComplete="off"
                placeholder="000000"
                className="min-h-14 w-56 rounded-xl border border-linha-forte bg-superficie px-4 text-center text-3xl font-black tracking-[0.35em] text-texto placeholder:text-texto-suave"
              />
              {codeError && (
                <p role="alert" className="text-sm font-semibold text-perigo-texto">
                  {codeError}
                </p>
              )}
              <button
                type="submit"
                disabled={entering || code.length !== 6}
                className="min-h-12 rounded-xl bg-dourado px-6 text-base font-black text-sobre-dourado disabled:opacity-50"
              >
                {entering ? "Entrando…" : "Acompanhar a letra"}
              </button>
            </form>
          </section>
        )}

        {(serverStatus === "desligado" || serverStatus === "indisponivel") && (
          <section className="pt-16 text-center" aria-label="Acompanhamento desligado">
            <h1 className="font-display text-2xl font-black">
              Acompanhamento desligado
            </h1>
            <p className="mt-3 text-lg text-texto-secundario">
              O operador ainda não ligou a letra no celular, ou já
              desligou. Acompanhe pelo telão — esta página entra
              sozinha quando ligarem.
            </p>
          </section>
        )}

        {serverStatus === "cheio" && (
          <section className="pt-16 text-center" aria-label="Muitos celulares">
            <h1 className="font-display text-2xl font-black">
              Muitos celulares acompanhando
            </h1>
            <p className="mt-3 text-lg text-texto-secundario">
              Tente de novo em instantes — esta página continua
              tentando sozinha. Enquanto isso, acompanhe pelo telão.
            </p>
          </section>
        )}

        {serverStatus === "aguardando" && sync !== "sem-conexao" && (
          <section className="pt-16 text-center" aria-label="Aguardando o operador">
            <h1 className="font-display text-2xl font-black">Aguardando…</h1>
            <p className="mt-3 text-lg text-texto-secundario">
              O acompanhamento está ligado, mas o operador não está
              publicando agora. A letra aparece aqui assim que voltar.
            </p>
          </section>
        )}

        {sync === "sem-conexao" && serverStatus === "ok" && (
          <section className="pt-16 text-center" aria-label="Sem conexão">
            <h1 className="font-display text-2xl font-black">Sem conexão</h1>
            <p className="mt-3 text-lg text-texto-secundario">
              Perdemos o contato com o servidor da igreja. Confira o
              Wi-Fi — reconectamos sozinhos e a letra atual volta aqui.
              Enquanto isso, acompanhe pelo telão.
            </p>
          </section>
        )}

        {showState && (
          <article
            aria-label="Letra atual"
            className={dimmed ? "opacity-60" : undefined}
            style={{ fontSize: `${fontScale}rem` }}
          >
            {dimmed && (
              <p
                role="status"
                className="mb-6 rounded-xl border border-linha-forte bg-superficie px-4 py-3 text-center text-sm font-bold text-alerta-texto"
              >
                Reconectando… a letra abaixo pode estar atrasada.
              </p>
            )}

            {publicState.title && publicState.kind !== "biblia" && (
              <p className="text-center text-[0.85em] font-bold tracking-[0.2em] text-dourado-luminoso uppercase">
                {publicState.title}
                {publicState.section ? ` · ${publicState.section}` : ""}
              </p>
            )}

            {previousPhrase && publicState.kind === "letra" && (
              <p
                aria-hidden
                className="mt-8 text-center text-[1.15em] leading-snug font-semibold text-texto-suave"
              >
                {previousPhrase}
              </p>
            )}

            <div ref={currentRef} className="scroll-mt-32">
              {publicState.kind === "biblia" && publicState.bible ? (
                <div className="mt-6">
                  <h1 className="text-center font-display text-[1.6em] font-black text-dourado-luminoso">
                    {publicState.bible.label}
                  </h1>
                  <div className="mt-6 space-y-4">
                    {publicState.bible.verses.map((verse) => (
                      <p
                        key={`${verse.number}-${verse.text.slice(0, 24)}`}
                        className="text-[1.35em] leading-relaxed font-semibold"
                      >
                        {verse.role && (
                          <span className="mr-2 text-[0.7em] font-black tracking-widest text-dourado uppercase">
                            {verse.role === "dirigente"
                              ? "Dirigente"
                              : "Congregação"}
                          </span>
                        )}
                        {verse.number > 0 && (
                          <sup className="mr-1 text-[0.6em] font-black text-dourado">
                            {verse.number}
                          </sup>
                        )}
                        {verse.text}
                      </p>
                    ))}
                  </div>
                  <p className="mt-6 text-center text-[0.8em] text-texto-suave">
                    {publicState.bible.version} · {publicState.bible.credit}
                  </p>
                </div>
              ) : (
                <h1 className="mt-8 text-center font-display text-[2em] leading-tight font-extrabold text-balance">
                  {publicState.phrase}
                </h1>
              )}

              {publicState.chordLine && (
                <pre
                  aria-label={`Cifra: ${publicState.chordLine}`}
                  className="mt-6 overflow-x-auto text-left font-mono text-[1em] leading-tight font-bold whitespace-pre text-dourado-luminoso"
                >
                  {(() => {
                    const display = chordLineForDisplay(publicState.chordLine);
                    return `${display.chords}\n${display.lyrics}`;
                  })()}
                </pre>
              )}

              {publicState.countdownEndsAt && (
                <p
                  className="mt-6 text-center font-display text-[2.4em] font-black text-dourado-luminoso tabular-nums"
                  aria-label={`Tempo restante ${formatCountdown(publicState.countdownEndsAt, now)}`}
                >
                  {formatCountdown(publicState.countdownEndsAt, now)}
                </p>
              )}

              {publicState.verseOfDay && (
                <div className="mt-10 text-center">
                  <p className="text-[1.25em] leading-relaxed font-semibold">
                    {publicState.verseOfDay.text}
                  </p>
                  <p className="mt-3 text-[0.85em] font-black tracking-widest text-dourado-luminoso uppercase">
                    {publicState.verseOfDay.label}
                    <span className="ml-2 font-semibold text-texto-suave normal-case">
                      {publicState.verseOfDay.version}
                    </span>
                  </p>
                  <p className="mt-1 text-[0.75em] text-texto-suave">
                    {publicState.verseOfDay.credit}
                  </p>
                </div>
              )}
            </div>

            {publicState.nextPhrase && (
              <div className="mt-12 border-t border-linha pt-6">
                <p className="text-center text-[0.75em] font-black tracking-[0.25em] text-texto-suave uppercase">
                  A seguir
                  {publicState.bible?.nextLabel
                    ? ` · ${publicState.bible.nextLabel}`
                    : ""}
                </p>
                <p className="mt-2 text-center text-[1.2em] leading-snug font-semibold text-texto-secundario">
                  {publicState.nextPhrase}
                </p>
              </div>
            )}

            {publicState.creditsLine && (
              <p className="mt-12 text-center text-[0.8em] text-texto-suave">
                {publicState.creditsLine}
              </p>
            )}
          </article>
        )}
      </div>
    </main>
  );
}
