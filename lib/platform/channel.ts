/**
 * Adaptador de canal de mensagens entre janelas.
 *
 * Na web é o BroadcastChannel (operador ↔ projeção, aba ↔ aba); no
 * futuro app desktop (Tauri) o mesmo contrato pode ser atendido por
 * eventos entre janelas nativas, sem mudar quem publica/assina.
 * Sem canal disponível, publish/subscribe degradam em silêncio e a
 * reserva por armazenamento (evento `storage`) continua valendo.
 */
export interface MessageChannelPort {
  publish(message: unknown): void;
  subscribe(onMessage: (data: unknown) => void): () => void;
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
      return () => channel?.close();
    },
  };
}
