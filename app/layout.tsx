import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

// Tipografia oficial (Fase 3): Archivo para o telão (pesos altos) e
// para a interface do operador (400–600), embutida no build via
// next/font — nenhum CDN em tempo de culto, funciona offline.
const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "LouvorPro — Projeção de louvor",
  description:
    "Letras em slides completos, temas editáveis e fundo que pulsa com a banda, para o telão da igreja.",
  manifest: "/manifest.webmanifest",
  // Favicon: app/icon.svg (convenção do Next). Ícones PWA no manifest.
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
