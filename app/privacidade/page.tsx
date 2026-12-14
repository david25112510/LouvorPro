import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import {
  ACCOUNT_DELETION_GRACE_DAYS,
  PERSONAL_DATA_INVENTORY,
  PRIVACY_POLICY_UPDATED_AT,
  PRIVACY_POLICY_VERSION,
  privacyContactFromEnv,
} from "@/lib/privacy";

// Canal do encarregado vem do ambiente em tempo de execução.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacidade — LouvorPro",
  description:
    "Quais dados o LouvorPro trata, para quê, por quanto tempo e como exercer seus direitos (LGPD).",
};

/**
 * Página pública de privacidade (Fase 17, LGPD): linguagem clara,
 * inventário completo vindo de lib/privacy.ts (fonte única) e
 * canal do encarregado configurável por variável de ambiente
 * (PRIVACY_DPO_EMAIL / PRIVACY_CONTROLLER_NAME). Sem canal
 * configurado, a página declara o limite em vez de inventar um.
 */
export default function PrivacidadePage() {
  const contact = privacyContactFromEnv(process.env);
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-10 text-texto">
      <Logo tagline="Privacidade" />
      <h1 className="mt-8 text-2xl font-bold">Política de privacidade</h1>
      <p className="mt-2 text-sm text-texto-secundario">
        Versão {PRIVACY_POLICY_VERSION} · atualizada em{" "}
        {PRIVACY_POLICY_UPDATED_AT}
        {contact.controllerName
          ? ` · Controlador dos dados: ${contact.controllerName}`
          : ""}
      </p>

      <section className="mt-6 space-y-3 text-sm leading-6">
        <p>
          O LouvorPro projeta as letras do culto. Ele funciona{" "}
          <strong>sem conta e sem internet</strong>: nesse modo, suas
          músicas, planos e preferências ficam{" "}
          <strong>só no navegador deste aparelho</strong> e não são
          enviados para servidor nenhum. A conta na nuvem é opcional e
          serve para sincronizar entre aparelhos e trabalhar em equipe.
        </p>
        <p>
          Não vendemos dados, não exibimos anúncio e não usamos
          rastreador de terceiros. Senha, tokens e códigos de convite
          nunca são guardados em claro: no servidor existe só um hash
          deles.
        </p>
      </section>

      <h2 className="mt-8 text-lg font-bold">Quais dados, para quê e por quanto tempo</h2>
      <div className="mt-4 space-y-4">
        {PERSONAL_DATA_INVENTORY.map((item) => (
          <article
            key={item.id}
            className="rounded-xl border border-linha bg-superficie px-4 py-3"
          >
            <h3 className="font-semibold">{item.categoria}</h3>
            <dl className="mt-2 space-y-1 text-sm leading-6 text-texto-secundario">
              <div>
                <dt className="inline font-medium text-texto">Dados: </dt>
                <dd className="inline">{item.dados}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-texto">Finalidade: </dt>
                <dd className="inline">{item.finalidade}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-texto">Base legal: </dt>
                <dd className="inline">{item.baseLegal}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-texto">Onde fica: </dt>
                <dd className="inline">{item.onde}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-texto">Retenção: </dt>
                <dd className="inline">{item.retencao}</dd>
              </div>
              <div>
                <dt className="inline font-medium text-texto">
                  Compartilhamento:{" "}
                </dt>
                <dd className="inline">{item.compartilhamento}</dd>
              </div>
            </dl>
          </article>
        ))}
      </div>

      <h2 className="mt-8 text-lg font-bold">Seus direitos</h2>
      <section className="mt-3 space-y-3 text-sm leading-6">
        <p>
          Pela LGPD (art. 18), você pode confirmar se tratamos dados
          seus, acessá-los, corrigi-los, pedir anonimização ou
          eliminação, saber com quem compartilhamos e revogar
          consentimento. No painel da conta você já consegue, sem
          pedir para ninguém:
        </p>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Exportar todos os dados da conta</strong> em um
            arquivo JSON (perfil, igrejas, conteúdo, sessões e
            auditoria);
          </li>
          <li>
            <strong>Excluir a conta</strong> com confirmação forte e{" "}
            {ACCOUNT_DELETION_GRACE_DAYS} dias de prazo de graça
            cancelável — nada é apagado na hora nem sem recuperação;
          </li>
          <li>revogar sessões de outros aparelhos e sair da equipe;</li>
          <li>
            no modo local, apagar tudo limpando os dados do site no
            navegador (o backup do app guarda uma cópia sua, se você
            exportar antes).
          </li>
        </ul>
        <p>
          {contact.dpoEmail ? (
            <>
              Para qualquer pedido sobre dados pessoais, fale com o
              encarregado pelo tratamento de dados:{" "}
              <a
                className="font-medium underline"
                href={`mailto:${contact.dpoEmail}`}
              >
                {contact.dpoEmail}
              </a>
              . Respondemos no prazo da LGPD e podemos pedir uma prova
              de identidade proporcional ao pedido.
            </>
          ) : (
            <>
              O canal do encarregado pelo tratamento de dados ainda não
              foi configurado neste servidor. Enquanto isso, fale com
              quem cuida do LouvorPro na sua igreja ou com o mantenedor
              do servidor — os direitos acima continuam valendo e a
              exportação/exclusão pelo painel da conta funcionam sem
              intermediário.
            </>
          )}
        </p>
        <p>
          Se esta política mudar de forma relevante, a nova versão
          aparece aqui com a data e o app pede um novo aceite — sem
          travar o culto de ninguém.
        </p>
      </section>

      <p className="mt-8 text-sm">
        <Link className="font-medium underline" href="/">
          Voltar para o LouvorPro
        </Link>
      </p>
    </main>
  );
}
