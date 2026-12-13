/**
 * Adaptador de armazenamento chave-valor.
 *
 * O domínio (repository, projection) fala com esta interface, não com
 * `window.localStorage` direto: na web a implementação é o localStorage;
 * no futuro app desktop (Tauri, Fase 20 da evolução) troca-se só este
 * adaptador, sem tocar nas regras de negócio.
 */
export interface KeyValueStorage {
  get(key: string): string | null;
  /** Lança em falha (cheio/bloqueado) — quem chama decide o feedback. */
  set(key: string, value: string): void;
  remove(key: string): void;
}

export const browserStorage: KeyValueStorage = {
  get(key) {
    return window.localStorage.getItem(key);
  },
  set(key, value) {
    window.localStorage.setItem(key, value);
  },
  remove(key) {
    window.localStorage.removeItem(key);
  },
};

/**
 * Assina mudanças de armazenamento feitas por outra janela/aba
 * (evento `storage` do navegador). Devolve a função de cancelamento.
 */
export function subscribeStorageChanges(
  onChange: (key: string, newValue: string | null) => void,
): () => void {
  const listener = (event: StorageEvent) => {
    if (event.key !== null) onChange(event.key, event.newValue);
  };
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}
