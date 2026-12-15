import { NextResponse } from "next/server";
import { currentUser } from "@/lib/server/auth";
import { remoteMode } from "@/lib/server/remote";

/**
 * Estado do canal remoto neste servidor, para a interface declarar o
 * limite com honestidade antes de ligar qualquer coisa:
 * - nuvem: banco configurado; operador precisa estar logado;
 * - local: servidor na rede da igreja, sem banco/conta (memória).
 * Nenhum dado de dispositivo/código sai daqui.
 */
export async function GET() {
  const mode = remoteMode();
  const user = mode === "nuvem" ? await currentUser() : null;
  return NextResponse.json({
    mode,
    unavailable: mode === "indisponivel",
    requiresLogin: mode === "nuvem",
    operatorAuthenticated: mode === "local" ? null : Boolean(user),
    serverTime: Date.now(),
  });
}
