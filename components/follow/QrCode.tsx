"use client";

import { useMemo } from "react";
import { encodeQr, qrSvgPath } from "@/lib/qr";

/**
 * QR code desenhado localmente (D31): matriz gerada em lib/qr.ts e
 * um único caminho SVG — nenhum serviço externo, nenhuma imagem
 * baixada. Fundo claro e módulos escuros para leitura confiável da
 * câmera; o endereço também vai em texto ao lado (acessibilidade).
 */
export function QrCode({
  value,
  size = 192,
  label,
}: {
  value: string;
  size?: number;
  label: string;
}) {
  const qr = useMemo(() => encodeQr(value), [value]);
  if (!qr) {
    return (
      <p className="text-sm text-texto-suave">
        {value
          ? "Conteúdo longo demais para o QR. Reduza o conteúdo ou use as informações exibidas."
          : "Nenhum conteúdo disponível para gerar o QR."}
      </p>
    );
  }
  const { viewBox, path } = qrSvgPath(qr);
  return (
    <svg
      viewBox={viewBox}
      width={size}
      height={size}
      role="img"
      aria-label={label}
      className="shrink-0 rounded-lg bg-white p-1"
      shapeRendering="crispEdges"
    >
      <rect width="100%" height="100%" fill="#ffffff" />
      <path d={path} fill="#0a0a12" />
    </svg>
  );
}
