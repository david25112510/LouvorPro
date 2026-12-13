"use client";

/**
 * Avisos do operador: Alert (fixo na tela, com ação opcional) e Toast
 * (flutuante e temporário). Tons derivados dos estados oficiais; erro e
 * atenção usam role="alert", os demais role="status".
 */

import type { ReactNode } from "react";
import { Button } from "./Button";

export type AlertTone = "info" | "sucesso" | "alerta" | "perigo";

const TONES: Record<AlertTone, string> = {
  info: "border-info/40 bg-info/10 text-info-texto",
  sucesso: "border-sucesso/40 bg-sucesso/10 text-sucesso-texto",
  alerta: "border-alerta/40 bg-alerta/10 text-alerta-texto",
  perigo: "border-perigo/40 bg-perigo/10 text-perigo-texto",
};

export function Alert({
  tone = "info",
  title,
  children,
  actions,
  onDismiss,
  dismissLabel = "Fechar",
  className = "",
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  actions?: ReactNode;
  onDismiss?: () => void;
  dismissLabel?: string;
  className?: string;
}) {
  const urgent = tone === "perigo" || tone === "alerta";
  return (
    <div
      role={urgent ? "alert" : "status"}
      className={`animate-surgir flex flex-wrap items-center justify-between gap-3 rounded-cartao border px-5 py-4 ${TONES[tone]} ${className}`}
    >
      <div className="min-w-0">
        {title && <p className="font-bold">{title}</p>}
        {children && <div className={title ? "mt-0.5" : ""}>{children}</div>}
      </div>
      {(actions || onDismiss) && (
        <div className="flex flex-wrap gap-2">
          {actions}
          {onDismiss && (
            <Button size="sm" onClick={onDismiss}>
              {dismissLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Aviso flutuante no canto inferior; quem usa controla tempo e remoção. */
export function Toast({
  tone = "info",
  children,
  onDismiss,
}: {
  tone?: AlertTone;
  children: ReactNode;
  onDismiss?: () => void;
}) {
  return (
    <div className="pointer-events-auto w-full max-w-sm shadow-elevado">
      <Alert tone={tone} onDismiss={onDismiss} dismissLabel="Fechar aviso">
        {children}
      </Alert>
    </div>
  );
}

/** Região fixa que empilha os toasts sem cobrir os controles do culto. */
export function ToastViewport({ children }: { children: ReactNode }) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col items-end gap-2"
    >
      {children}
    </div>
  );
}
