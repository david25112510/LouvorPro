"use client";

/**
 * Diálogo modal do design system, sobre o <dialog> nativo: Esc fecha,
 * clique no fundo fecha, foco fica preso pelo navegador e volta a quem
 * abriu. Usar para confirmações e formulários curtos — nunca durante a
 * projeção ao vivo sem necessidade.
 */

import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "./Button";

export function Modal({
  open,
  onClose,
  title,
  children,
  actions,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId().replace(/[^a-zA-Z0-9]/g, "");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open ]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`modal-${titleId}`}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className="animate-surgir m-auto w-[min(92vw,28rem)] rounded-cartao border border-linha-forte bg-superficie p-0 text-texto shadow-elevado backdrop:bg-noite-profunda/80 backdrop:backdrop-blur-sm"
    >
      <div className="p-6">
        <div className="flex items-start justify-between gap-4">
          <h2
            id={`modal-${titleId}`}
            className="font-display text-xl font-bold tracking-tight"
          >
            {title}
          </h2>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            aria-label="Fechar diálogo"
            className="-mt-1 -mr-2 px-2.5"
          >
            ✕
          </Button>
        </div>
        {children && (
          <div className="mt-3 leading-relaxed text-texto-secundario">
            {children}
          </div>
        )}
        {actions && (
          <div className="mt-6 flex flex-wrap justify-end gap-2">{actions}</div>
        )}
      </div>
    </dialog>
  );
}
