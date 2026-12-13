"use client";

import { Badge, Button, Card } from "@/components/ui";

/**
 * Modo simplificado do voluntário (Fase 4): só frase atual, próxima,
 * avançar/voltar, emergência e sair do modo. Opera sempre em direto —
 * avançar vai ao telão na hora, mesmo se o modo salvo for prévia.
 */
export function SimpleMode({
  title,
  currentText,
  nextText,
  emergency,
  onPrev,
  onNext,
  onToggleEmergency,
  onExit,
}: {
  title: string;
  currentText: string;
  nextText: string;
  emergency: boolean;
  onPrev: () => void;
  onNext: () => void;
  onToggleEmergency: () => void;
  onExit: () => void;
}) {
  return (
    <section aria-label="Modo simplificado" className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Badge tone="dourado">Modo simplificado</Badge>
        <Button onClick={onExit}>Sair do modo simplificado</Button>
      </div>
      <Card className="text-center">
        <p className="text-sm font-bold tracking-wider text-texto-suave uppercase">
          {title}
        </p>
        {emergency ? (
          <p className="mt-6 text-3xl font-black text-perigo-texto">
            Tela de emergência no telão
          </p>
        ) : (
          <>
            <p className="mt-6 text-3xl leading-snug font-black text-texto sm:text-4xl">
              {currentText}
            </p>
            {nextText && (
              <p className="mt-6 text-lg text-texto-suave">
                <span className="font-bold tracking-wider uppercase">
                  Próxima:{" "}
                </span>
                {nextText}
              </p>
            )}
          </>
        )}
        <div className="mt-8 flex flex-wrap items-stretch justify-center gap-3">
          <Button size="lg" onClick={onPrev}>
            ← Voltar
          </Button>
          <Button
            variant="primary"
            size="lg"
            className="min-w-52 text-lg"
            onClick={onNext}
          >
            Avançar →
          </Button>
          <Button
            size="lg"
            variant={emergency ? "danger" : "secondary"}
            aria-pressed={emergency}
            onClick={onToggleEmergency}
          >
            Emergência
          </Button>
        </div>
        <p className="mt-5 text-sm text-texto-suave">
          Espaço ou → avança · ← volta · E emergência.
        </p>
      </Card>
    </section>
  );
}
