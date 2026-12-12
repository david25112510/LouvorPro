import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

// Fonte do telão embutida no build (next/font): nenhum CDN em tempo de
// culto, funciona offline depois de carregada.
const archivo = Archivo({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800", "900"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LouvorPro — Projeção de louvor",
  description:
    "Letra animada palavra por palavra, temas e fundo que pulsa com a banda, para o telão da igreja.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icons/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#0a0a12",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={archivo.variable}>
      <body>
        <ServiceWorker />
        {children}
      </body>
    </html>
  );
}
