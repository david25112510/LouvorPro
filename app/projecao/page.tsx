import { OutputWindow } from "@/components/projection/OutputWindow";

/**
 * Janela do telão principal (rota histórica, links antigos valem).
 * As demais saídas vivem em /projecao/palco, /projecao/transmissao e
 * /projecao/celular — todas sincronizadas pelo mesmo estado ao vivo.
 */
export default function ProjecaoPage() {
  return <OutputWindow role="main" />;
}
