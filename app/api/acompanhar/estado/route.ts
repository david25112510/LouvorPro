import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import {
  FOLLOW_READ_LIMIT,
  followEtag,
} from "@/lib/follow-along";
import { databaseErrorResponse, jsonError } from "@/lib/server/http";
import {
  cachedFollowBody,
  followMode,
  followRateLimited,
  followReadStatus,
  presentedFollowSession,
  registerFollowReader,
  resolveFollowRoomForRead,
} from "@/lib/server/follow-along";
import { clientIp } from "@/lib/server/remote";

/**
 * Leitura pública da letra no celular (D31) — somente leitura.
 *
 * Um snapshot por sala, dezenas de leitores: polling com ETag
 * (304 quando nada mudou), corpo serializado uma vez por versão,
 * teto de leitores simultâneos e rate limit por leitor. O público
 * nunca recebe biblioteca, plano, operador nem mensagem do palco —
 * só o estado público (lista branca) ou o status honesto
 * (desligado/código/aguardando), sem letra velha fingindo ser atual.
 * Nenhum dado pessoal é coletado: o id do leitor é efêmero da aba.
 */

const READER_ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;

export async function GET(request: Request) {
  try {
    const now = Date.now();
    if (followMode() === "indisponivel") {
      return NextResponse.json(
        { status: "indisponivel", version: 0, serverTime: now },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    const url = new URL(request.url);
    const room = await resolveFollowRoomForRead(url.searchParams.get("sala"));
    if (!room) {
      // Endereço errado/antigo não revela se a sala existe.
      return NextResponse.json(
        { status: "desligado", version: 0, serverTime: now },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const presented = await presentedFollowSession();
    const status = followReadStatus({ room, presentedSession: presented, now });

    if (status === "codigo") {
      return NextResponse.json(
        { status, version: room.stateVersion, serverTime: now },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Leitor identificado pela aba; sem id, o IP hasheado agrupa
    // (NAT da igreja conta como um leitor de reserva — declarado).
    const headerReader = request.headers.get("x-louvorpro-leitor") ?? "";
    const readerId = READER_ID_PATTERN.test(headerReader)
      ? headerReader
      : `ip-${createHash("sha256").update(clientIp(request)).digest("hex").slice(0, 16)}`;

    if (
      followRateLimited(
        `acompanhar-leitura:${room.roomKey}:${readerId}`,
        FOLLOW_READ_LIMIT,
        now,
      )
    ) {
      return jsonError(
        429,
        "Muitas leituras seguidas. Aguarde alguns segundos e tente de novo.",
      );
    }

    if (status === "ok") {
      const registration = registerFollowReader(room.roomKey, readerId, now);
      if (!registration.ok) {
        return NextResponse.json(
          {
            status: "cheio",
            version: room.stateVersion,
            serverTime: now,
            error:
              "Muitos celulares acompanhando agora. Tente de novo em instantes.",
          },
          { status: 503, headers: { "Cache-Control": "no-store" } },
        );
      }
    }

    const etag = followEtag({
      status,
      stateVersion: room.stateVersion,
      codeVersion: room.codeVersion,
    });
    if (request.headers.get("if-none-match") === etag) {
      return new NextResponse(null, {
        status: 304,
        headers: { ETag: etag, "Cache-Control": "no-store" },
      });
    }

    // Corpo cacheado por versão não carrega relógio: o celular mede
    // a própria sincronia pelo sucesso da leitura, não por este campo.
    const body = cachedFollowBody(room.roomKey, etag, () =>
      JSON.stringify({
        status,
        version: room.stateVersion,
        state: status === "ok" ? room.state : undefined,
      }),
    );
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/json",
        ETag: etag,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return databaseErrorResponse(error);
  }
}
