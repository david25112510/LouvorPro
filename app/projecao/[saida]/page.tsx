import { OutputWindow, UnknownOutput } from "@/components/projection/OutputWindow";
import { outputRoleFromSlug } from "@/lib/outputs";

export function generateStaticParams() {
  return [{ saida: "palco" }, { saida: "transmissao" }, { saida: "celular" }];
}

/**
 * Saídas além do telão (Fase 7): retorno do palco, transmissão e
 * celular, cada uma em janela/rota própria recebendo o mesmo estado
 * ao vivo. Slug desconhecido mostra a tela calma com identidade —
 * nunca um erro técnico para a congregação.
 */
export default async function SaidaPage({
  params,
}: {
  params: Promise<{ saida: string }>;
}) {
  const { saida } = await params;
  const role = outputRoleFromSlug(saida);
  if (!role || role === "main") return <UnknownOutput />;
  return <OutputWindow role={role} />;
}
