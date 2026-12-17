import type { Metadata } from "next";

/**
 * Página pública da congregação (D31): título próprio e fora de
 * buscadores — o endereço é para quem está na igreja (QR/link do
 * operador), não para indexação.
 */
export const metadata: Metadata = {
  title: "Letra no celular — LouvorPro",
  description:
    "Acompanhe a letra do louvor pelo celular, sincronizada com o telão da igreja.",
  robots: { index: false, follow: false },
};

export default function FollowAlongLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return children;
}
