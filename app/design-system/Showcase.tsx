"use client";

/**
 * Catálogo vivo do design system: identidade, paleta, tipografia,
 * tokens e todos os componentes de components/ui com variantes e
 * estados. Sem dados fictícios de produção — textos são rótulos de
 * catálogo. Guia de uso em docs/DESIGN-SYSTEM.md.
 */

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Logo, LogoSymbol } from "@/components/brand/Logo";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  LoadingState,
  Modal,
  Select,
  StatusBadge,
  Tabs,
  Textarea,
  Toast,
  ToastViewport,
  Tooltip,
} from "@/components/ui";
import {
  CORES,
  ESPACAMENTO,
  MOVIMENTO,
  RAIOS,
  SOMBRAS,
  TIPOGRAFIA,
} from "@/lib/design-tokens";
import { THEMES } from "@/lib/themes";

function Secao({
  titulo,
  descricao,
  children,
}: {
  titulo: string;
  descricao?: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-12">
      <h2 className="font-display flex items-center gap-2.5 text-2xl font-extrabold tracking-tight before:h-6 before:w-1 before:rounded-full before:bg-dourado before:content-['']">
        {titulo}
      </h2>
      {descricao && (
        <p className="mt-2 max-w-3xl leading-relaxed text-texto-suave">
          {descricao}
        </p>
      )}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function Amostra({ rotulo, children }: { rotulo: string; children: ReactNode }) {
  return (
    <div>
      <p className="mb-2 text-xs font-bold tracking-wider text-texto-suave uppercase">
        {rotulo}
      </p>
      {children}
    </div>
  );
}

export function Showcase() {
  const [aba, setAba] = useState<"um" | "dois" | "tres">("um");
  const [modalAberto, setModalAberto] = useState(false);
  const [toastVisivel, setToastVisivel] = useState(false);
  const [selecionado, setSelecionado] = useState(true);

  return (
    <main className="animate-surgir mx-auto min-h-screen w-full max-w-6xl px-4 py-8 text-texto">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <Logo tagline="Identidade visual e design system" />
          <p className="mt-4 max-w-3xl leading-relaxed text-texto-secundario">
            A linguagem nasce do telão aprovado: noite profunda, névoa
            luminosa, feixes de luz, halo, partículas e a palavra atual em
            dourado. O operador usa a mesma língua em versão discreta —
            cara de operação audiovisual, não de dashboard genérico.
          </p>
        </div>
        <Link
          href="/"
          className="font-semibold text-texto-secundario underline-offset-4 transition hover:text-dourado-luminoso hover:underline"
        >
          ← Voltar ao operador
        </Link>
      </header>

      <Secao
        titulo="Identidade"
        descricao="Símbolo original: três feixes convergindo sob um halo, com partículas de poeira luminosa; o feixe central é o dourado da palavra atual. Arquivos oficiais em public/brand/ (SVG). Nome LouvorPro provisório."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="flex flex-col items-start gap-4">
            <Badge tone="dourado">Versão escura · fundos escuros</Badge>
            <Logo />
            <LogoSymbol className="h-14 w-14" />
          </Card>
          <div className="flex flex-col items-start gap-4 rounded-cartao bg-texto p-5">
            <Badge>Versão clara · fundos claros</Badge>
            <Logo variant="clara" />
            <LogoSymbol variant="clara" className="h-14 w-14" />
          </div>
          <div className="flex flex-col items-start gap-4 rounded-cartao bg-texto p-5">
            <Badge>Monocromática</Badge>
            <Logo variant="mono" />
          </div>
          <Card className="flex flex-col items-start gap-4">
            <Badge>Monocromática branca</Badge>
            <Logo variant="mono-branca" />
          </Card>
        </div>
      </Secao>

      <Secao
        titulo="Paleta oficial"
        descricao="Derivada dos temas originais do telão (5 aprovados + variações de conferência da Fase 8) e do dourado da palavra atual. Todas as duplas texto/fundo usadas na interface passam em WCAG AA (mínimo medido: 5,87:1)."
      >
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Object.entries(CORES).map(([nome, valor]) => (
            <li
              key={nome}
              className="overflow-hidden rounded-campo border border-linha bg-superficie"
            >
              <span
                aria-hidden
                className="block h-14 border-b border-linha"
                style={{ background: valor }}
              />
              <span className="block px-3 py-2">
                <span className="block text-sm font-bold">{nome}</span>
                <span className="block text-xs text-texto-suave uppercase">
                  {valor}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-6 mb-2 text-xs font-bold tracking-wider text-texto-suave uppercase">
          Temas embutidos do telão (lib/themes.ts) — personalizáveis no estúdio de temas
        </p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {THEMES.map((theme) => (
            <li
              key={theme.name}
              className="flex h-24 items-end overflow-hidden rounded-campo border border-linha p-3"
              style={{ background: theme.background }}
            >
              <span className="text-sm font-bold" style={{ color: theme.highlight }}>
                {theme.name}
              </span>
            </li>
          ))}
        </ul>
      </Secao>

      <Secao
        titulo="Tipografia"
        descricao="Archivo para tudo: títulos pesados como no telão e texto de interface legível na mesma família, embutida no build (offline no culto, sem CDN)."
      >
        <Card className="space-y-3">
          <p className="font-display text-5xl font-black tracking-tight">
            Louvor <span className="text-dourado-luminoso">ao vivo</span>
          </p>
          <p className="font-display text-3xl font-extrabold tracking-tight">
            Título de tela · Archivo 800
          </p>
          <p className="font-display text-xl font-bold">
            Título de seção · Archivo 700
          </p>
          <p className="max-w-2xl leading-relaxed text-texto-secundario">
            Texto de interface · Archivo 400/500. O voluntário opera sem
            treinamento: rótulos claros, contraste AA e foco de teclado
            sempre visível no dourado luminoso.
          </p>
          <p className="text-sm text-texto-suave">
            Legenda · Archivo 500 — escala:{" "}
            {Object.entries(TIPOGRAFIA.escala)
              .map(([nome, valor]) => `${nome} ${valor}`)
              .join(" · ")}
          </p>
        </Card>
      </Secao>

      <Secao
        titulo="Tokens"
        descricao="Fonte da verdade em lib/design-tokens.ts, espelhada em app/globals.css (@theme) para os utilitários do Tailwind."
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardTitle className="mb-3">Espaçamento (base 4px)</CardTitle>
            <ul className="space-y-2">
              {Object.entries(ESPACAMENTO).map(([nome, valor]) => (
                <li key={nome} className="flex items-center gap-3 text-sm">
                  <span
                    aria-hidden
                    className="h-3 rounded-sm bg-dourado"
                    style={{ width: valor }}
                  />
                  <span className="font-semibold">{nome}</span>
                  <span className="text-texto-suave">{valor}</span>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardTitle className="mb-3">Raios, sombras e movimento</CardTitle>
            <div className="flex flex-wrap items-end gap-3">
              {Object.entries(RAIOS).map(([nome, valor]) => (
                <span
                  key={nome}
                  className="border border-linha-forte bg-superficie-alta px-4 py-3 text-sm font-semibold"
                  style={{ borderRadius: valor }}
                >
                  {nome} · {valor}
                </span>
              ))}
            </div>
            <ul className="mt-4 space-y-1.5 text-sm text-texto-secundario">
              {Object.entries(SOMBRAS).map(([nome]) => (
                <li key={nome}>
                  sombra <strong className="text-texto">{nome}</strong>
                </li>
              ))}
              <li>
                movimento {MOVIMENTO.rapido} / {MOVIMENTO.base} /{" "}
                {MOVIMENTO.lento} · {MOVIMENTO.easing}
              </li>
            </ul>
          </Card>
        </div>
      </Secao>

      <Secao
        titulo="Botões"
        descricao="Dourado só para a ação principal da operação. Estados: hover, foco visível, pressionado, desabilitado e carregando."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <Amostra rotulo="Variantes">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary">Primário</Button>
              <Button>Secundário</Button>
              <Button variant="ghost">Discreto</Button>
              <Button variant="danger">Perigo</Button>
            </div>
          </Amostra>
          <Amostra rotulo="Tamanhos">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm">Pequeno</Button>
              <Button>Médio</Button>
              <Button variant="primary" size="lg">
                Grande
              </Button>
            </div>
          </Amostra>
          <Amostra rotulo="Estados">
            <div className="flex flex-wrap gap-2">
              <Button variant="primary" loading>
                Carregando
              </Button>
              <Button disabled>Desabilitado</Button>
              <Button
                variant={selecionado ? "primary" : "secondary"}
                size="sm"
                aria-pressed={selecionado}
                onClick={() => setSelecionado((v) => !v)}
              >
                {selecionado ? "Selecionado" : "Selecionar"}
              </Button>
            </div>
          </Amostra>
          <Amostra rotulo="Abas (setas do teclado funcionam)">
            <Tabs
              label="Exemplo de abas"
              value={aba}
              onChange={setAba}
              items={[
                { value: "um", label: "Primeira" },
                { value: "dois", label: "Segunda" },
                { value: "tres", label: "Terceira" },
              ]}
            />
          </Amostra>
        </div>
      </Secao>

      <Secao
        titulo="Formulários"
        descricao="Label sempre visível (ou só para leitor de tela), dica e erro ligados ao campo por aria-describedby."
      >
        <div className="grid gap-6 sm:grid-cols-2">
          <Input
            label="Campo de texto"
            placeholder="Digite aqui"
            hint="Dica curta do campo."
          />
          <Input
            label="Campo com erro"
            defaultValue="valor inválido"
            error="Explique o que corrigir, sem culpar o voluntário."
          />
          <Select label="Seleção" defaultValue="a">
            <option value="a">Primeira opção</option>
            <option value="b">Segunda opção</option>
          </Select>
          <Textarea
            label="Área de texto"
            placeholder={"Uma frase por linha…"}
            rows={3}
          />
        </div>
      </Secao>

      <Secao titulo="Cartões, etiquetas e estados ao vivo">
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardTitle>Cartão padrão</CardTitle>
            <p className="mt-2 text-sm leading-relaxed text-texto-suave">
              Superfície dos painéis do operador, com filete dourado no
              título.
            </p>
          </Card>
          <Card tone="raised">
            <CardTitle>Cartão elevado</CardTitle>
            <p className="mt-2 text-sm leading-relaxed text-texto-suave">
              Para destaque e sobreposição.
            </p>
          </Card>
          <Card tone="inset">
            <CardTitle>Cartão rebaixado</CardTitle>
            <p className="mt-2 text-sm leading-relaxed text-texto-suave">
              Listas internas e campos.
            </p>
          </Card>
        </div>
        <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Badge>Neutro</Badge>
          <Badge tone="dourado">Dourado</Badge>
          <Badge tone="sucesso">Sucesso</Badge>
          <Badge tone="alerta">Alerta</Badge>
          <Badge tone="perigo">Perigo</Badge>
          <Badge tone="info">Info</Badge>
          <Badge tone="nevoa">Névoa</Badge>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <StatusBadge tone="sucesso" pulsing label="Online e sincronizado" />
          <StatusBadge tone="dourado" label="Projetando" />
          <StatusBadge tone="perigo" label="Offline" />
          <Tooltip text="Dica curta, também no foco de teclado">
            <Button size="sm">Passe o mouse / foque</Button>
          </Tooltip>
        </div>
      </Secao>

      <Secao titulo="Avisos">
        <div className="space-y-3">
          <Alert tone="info">Informação neutra para o operador.</Alert>
          <Alert tone="sucesso" title="Deu certo">
            Confirmação do que acabou de acontecer.
          </Alert>
          <Alert
            tone="alerta"
            actions={<Button size="sm">Ação sugerida</Button>}
            onDismiss={() => undefined}
          >
            Atenção: algo pede uma decisão, sem urgência de erro.
          </Alert>
          <Alert tone="perigo" onDismiss={() => undefined} dismissLabel="Entendi">
            Erro compreensível, com o próximo passo claro.
          </Alert>
          <Button
            onClick={() => {
              setToastVisivel(true);
              window.setTimeout(() => setToastVisivel(false), 4000);
            }}
          >
            Mostrar toast
          </Button>
        </div>
        <ToastViewport>
          {toastVisivel && (
            <Toast tone="sucesso" onDismiss={() => setToastVisivel(false)}>
              Toast temporário no canto da tela.
            </Toast>
          )}
        </ToastViewport>
      </Secao>

      <Secao titulo="Diálogo">
        <Button variant="primary" onClick={() => setModalAberto(true)}>
          Abrir diálogo
        </Button>
        <Modal
          open={modalAberto}
          onClose={() => setModalAberto(false)}
          title="Título do diálogo"
          actions={
            <>
              <Button onClick={() => setModalAberto(false)}>Cancelar</Button>
              <Button variant="primary" onClick={() => setModalAberto(false)}>
                Confirmar
              </Button>
            </>
          }
        >
          Esc fecha, clique no fundo fecha e o foco volta para quem abriu.
          Usar para confirmações e formulários curtos.
        </Modal>
      </Secao>

      <Secao titulo="Estados de tela">
        <div className="grid gap-4 md:grid-cols-3">
          <EmptyState
            title="Nada por aqui ainda"
            description="O estado vazio explica o que falta e qual é o próximo passo."
            action={<Button size="sm">Ação principal</Button>}
          />
          <Card>
            <LoadingState label="Carregando…" />
            <LoadingState skeleton className="mt-5" label="Carregando lista" />
          </Card>
          <ErrorState
            title="Algo tropeçou"
            description="O erro diz o que aconteceu e como recuperar, sem tela branca."
            action={<Button size="sm">Tentar de novo</Button>}
          />
        </div>
      </Secao>

      <footer className="mt-14 flex flex-wrap items-center justify-between gap-3 border-t border-linha pt-5 text-sm text-texto-suave">
        <span className="inline-flex items-center gap-2">
          <LogoSymbol className="h-6 w-6" />
          LouvorPro — design system da Fase 3 da evolução.
        </span>
        <span>Guia escrito: docs/DESIGN-SYSTEM.md</span>
      </footer>
    </main>
  );
}
