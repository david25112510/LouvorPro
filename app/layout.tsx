import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "LouvorPro — Projeção de louvor",
  description:
    "Letra animada palavra por palavra, temas e fundo que pulsa com a banda, para o telão da igreja.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}
