"use client";

import {
  useEffect,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { isDesktop } from "@/lib/platform/api";
import { QrCode } from "@/components/follow/QrCode";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardTitle,
  Input,
  StatusBadge,
} from "@/components/ui";
import type { FollowOperatorState } from "@/hooks/useFollowOperator";
import { withFollowAlongSettings } from "@/lib/follow-along";
import type { Settings } from "@/lib/types";

/**
 * Letra no celular no painel do operador (decisão D31): ligar/
 * desligar (nasce desligado), QR gerado localmente para a
 * congregação apontar a câmera, link copiável, código curto
 * opcional, QR no telão entre músicas e quantos celulares leem.
 *
 * Somente leitura para o público: ninguém comanda nada pelo
 * acompanhamento, e mensagem do palco nunca aparece nele.
 * Desligar corta a leitura e revoga as sessões na hora.
 */

const STATUS_LABELS: Record<FollowOperatorState["status"], string> = {
  desligado: "Acompanhamento desligado",
  conectando: "Conectando ao servidor…",
  principal: "Publicando para os celulares",
  "outra-aba": "Outra aba é o operador principal",
  "precisa-login": "Precisa fazer login",
  "sem-servidor": "Sem servidor acessível",
  erro: "Erro no acompanhamento",
};

export function FollowPanel({
  settings,
  setSettings,
  follow,
}: {
  settings: Settings;
  setSettings: Dispatch<SetStateAction<Settings>>;
  follow: FollowOperatorState;
}) {
  const config = settings.followAlong;
  const [copied, setCopied] = useState(false);
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- detecção da casca nativa no cliente
    setDesktop(isDesktop());
  }, []);

  const patch = (changes: Parameters<typeof withFollowAlongSettings>[1]) =>
    setSettings((current) => ({
      ...current,
      followAlong: withFollowAlongSettings(current.followAlong, changes),
    }));

  const copyUrl = async () => {
    if (!follow.url) return;
    try {
      await navigator.clipboard.writeText(follow.url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Card as="section" aria-label="Letra no celular" className="mb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <CardTitle>Letra no celular</CardTitle>
        <StatusBadge
          tone={
            follow.status === "principal"
              ? "sucesso"
              : follow.status === "desligado"
                ? "neutro"
                : "alerta"
          }
          pulsing={follow.status === "principal"}
          label={STATUS_LABELS[follow.status]}
        />
      </div>
      <p className="mt-2 max-w-3xl text-sm text-texto-suave">
        A congregação acompanha a letra pelo navegador do celular, sem
        instalar nada e sem conta — é só apontar a câmera para o QR
        code, na mesma rede Wi-Fi da igreja (servidor local) ou pelo
        endereço da nuvem. Somente leitura: ninguém comanda a projeção
        pelo acompanhamento, e avisos do palco nunca aparecem nele.
        Desligar corta a leitura na hora.
      </p>
      {desktop && (
        <p className="mt-2 text-sm text-texto-suave">
          No aplicativo Windows, basta ativar a rede local e conectar os
          celulares ao mesmo Wi-Fi do PC. Sem internet, conta ou servidor
          externo. Se solicitado, permita o aplicativo apenas em redes
          privadas no Firewall do Windows. Use uma rede de confiança.
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button
          variant={config.enabled ? "danger" : "primary"}
          aria-pressed={config.enabled}
          onClick={() => patch({ enabled: !config.enabled })}
        >
          {config.enabled
            ? "Desligar e cortar leitura"
            : desktop ? "Ativar rede local — letra no celular" : "Ligar letra no celular"}
        </Button>
        {config.enabled && follow.mode && (
          <Badge tone="info">
            {follow.mode === "nuvem"
              ? "Servidor: nuvem (conta da igreja)"
              : "Servidor: local (rede da igreja)"}
          </Badge>
        )}
        {config.enabled && follow.status === "principal" && (
          <Badge tone="sucesso">
            {follow.readers === 1
              ? "1 celular acompanhando"
              : `${follow.readers} celulares acompanhando`}
          </Badge>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-texto">
          <input
            type="checkbox"
            className="h-5 w-5 accent-dourado"
            checked={config.requireCode}
            onChange={(event) =>
              patch({ requireCode: event.target.checked })
            }
          />
          <span>
            <strong>Exigir código de acesso</strong> — código curto de 6
            dígitos para não expor a letra fora da igreja. Quem já entrou
            precisa digitar de novo ao ligar/desligar esta opção.
          </span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-texto">
          <input
            type="checkbox"
            className="h-5 w-5 accent-dourado"
            checked={config.showQrOnScreen}
            onChange={(event) =>
              patch({ showQrOnScreen: event.target.checked })
            }
          />
          <span>
            <strong>Mostrar QR no telão entre músicas</strong> — só nas
            telas de logo/ocultar, nunca sobre a letra, emergência ou
            tela preta.
          </span>
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-texto">
          <input
            type="checkbox"
            className="h-5 w-5 accent-dourado"
            checked={config.showChords ?? false}
            onChange={(event) =>
              patch({ showChords: event.target.checked })
            }
          />
          <span>
            <strong>Mostrar cifra no celular (músico)</strong> — inclui a
            cifra da frase, já transposta, para a banda acompanhar pelo
            celular. Desligado, a congregação vê só a letra.
          </span>
        </label>
      </div>

      {config.enabled && follow.status === "precisa-login" && (
        <Alert tone="alerta" className="mt-4">
          Na nuvem, a letra no celular é ligada à conta da igreja: faça
          login no painel de conta acima. Sem login, nada é publicado
          para os celulares.
        </Alert>
      )}
      {config.enabled && follow.status === "sem-servidor" && (
        <Alert tone="alerta" className="mt-4">
          {desktop
            ? follow.error || "Não foi possível iniciar a rede local. Confira a conexão privada e permita o app no Firewall do Windows, se solicitado."
            : "Este endereço não tem o servidor do LouvorPro respondendo. Use o app em servidor na nuvem ou na rede da igreja e abra o celular pelo mesmo endereço."}
        </Alert>
      )}
      {config.enabled && follow.status === "outra-aba" && (
        <Alert
          tone="info"
          className="mt-4"
          actions={
            <Button size="sm" onClick={follow.assumePrincipal}>
              Assumir nesta aba
            </Button>
          }
        >
          Outra aba/janela é o operador principal da letra no celular e
          é ela que publica para os celulares. Assuma aqui se esta é a
          aba do culto.
        </Alert>
      )}
      {follow.error &&
        follow.status !== "precisa-login" &&
        follow.status !== "sem-servidor" && (
          <Alert tone="perigo" className="mt-4">
            {follow.error}
          </Alert>
        )}
      {config.enabled && follow.loopbackWarning && follow.url && (
        <Alert tone="alerta" className="mt-4">
          Você abriu o operador em <strong>localhost</strong>: este QR
          apontaria para o próprio celular de quem lê. Abra o operador
          pelo endereço da rede da igreja (o IP deste computador, ex.:
          http://192.168.0.10:3000) para o QR funcionar na congregação.
        </Alert>
      )}

      {config.enabled && follow.url && (
        <div className="mt-5 flex flex-wrap items-start gap-5">
          <QrCode
            value={follow.url}
            size={192}
            label={`QR code para acompanhar a letra no celular: ${follow.url}`}
          />
          <div className="min-w-64 flex-1">
            <p className="text-sm font-semibold text-texto">
              Mostre este QR para a congregação
            </p>
            <p className="mt-1 text-sm text-texto-suave">
              A câmera do celular abre a página da letra, sincronizada
              com o telão. Sem instalar e sem conta.
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <Input
                label="Endereço de acompanhamento"
                value={follow.url}
                readOnly
                onFocus={(event) => event.target.select()}
                wrapperClassName="min-w-72 flex-1"
              />
              <Button onClick={() => void copyUrl()}>
                {copied ? "Link copiado" : "Copiar link"}
              </Button>
            </div>
            {config.requireCode && follow.code && (
              <div className="mt-4">
                <p className="text-sm text-texto-suave">
                  Código de acesso para anunciar/mostrar na igreja:
                </p>
                <p
                  className="mt-1 text-4xl font-black tracking-[0.3em] text-texto"
                  aria-label={`Código de acesso ${follow.code.split("").join(" ")}`}
                >
                  {follow.code}
                </p>
                <Button
                  size="sm"
                  variant="ghost"
                  className="mt-2"
                  onClick={() => void follow.rotateCode()}
                >
                  Gerar novo código (quem entrou precisa digitar de novo)
                </Button>
              </div>
            )}
            {follow.mode === "nuvem" && (
              <Button
                size="sm"
                variant="ghost"
                className="mt-3"
                onClick={() => void follow.rotateAddress()}
              >
                Gerar novo endereço (QR/link antigos param de funcionar)
              </Button>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}
