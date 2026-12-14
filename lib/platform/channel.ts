import { isDesktop } from "./api";

/**
 * Adaptador de canal de mensagens entre janelas.
 *
 * Na web é o BroadcastChannel (operador ↔ projeção, aba ↔ aba). No
 * aplicativo Windows (Tauri, Fase 20) as janelas nativas compartilham
 * a origem, mas BroadcastChannel entre WebViews separados não é
 * garantia da plataforma — então o desktop publica/assina TAMBÉM por
 * eventos do Tauri (`emit`/`listen`), que atravessam janelas por
 * construção. Os dois transportes juntos são seguros: as mensagens
 * do domínio são validadas e deduplicadas por seq/sessão/originId
 * (lib/projection.ts, lib/repository.ts), e a reserva por
 * armazenamento (evento `storage`) continua valendo.
 *
 * Sem canal disponível, publish/subscribe degradam em silêncio.
 */
export interface MessageChannelPort {
  publish(message: unknown): void;
  subscribe(onMessage: (data: unknown) => void): () => void;
}

/** Nome do evento nativo por canal (só desktop). */
export function desktopChannelEvent(name: string): string {
  return `louvorpro-canal:${name}`;
}

export function browserChannel(name: string): MessageChannelPort {
  return {
    publish(message) {
      try {
        const channel = new BroadcastChannel(name);
        channel.postMessage(message);
        channel.close();
      } catch {
        // Navegador sem BroadcastChannel: fica a reserva por armazenamento.
      }
      if (isDesktop()) {
        void import("@tauri-apps/api/event")
          .then(({ emit }) => emit(desktopChannelEvent(name), message))
          .catch(() => undefined);
      }
    },
    subscribe(onMessage) {
      let channel: BroadcastChannel | null = null;
      try {
        channel = new BroadcastChannel(name);
        channel.onmessage = (event: MessageEvent<unknown>) =>
          onMessage(event.data);
      } catch {
        channel = null;
      }
      let unlisten: (() => void) | null = null;
      let cancelled = false;
      if (isDesktop()) {
        void import("@tauri-apps/api/event")
          .then(({ listen }) =>
            listen<unknown>(desktopChannelEvent(name), (event) =>
              onMessage(event.payload),
            ),
          )
          .then((stop) => {
            if (cancelled) stop();
            else unlisten = stop;
          })
          .catch(() => undefined);
      }
      return () => {
        cancelled = true;
        channel?.close();
        unlisten?.();
      };
    },
  };
}
