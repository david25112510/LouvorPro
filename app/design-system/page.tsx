import type { Metadata } from "next";
import { Showcase } from "./Showcase";

export const metadata: Metadata = {
  title: "Design system — LouvorPro",
  description:
    "Catálogo vivo da identidade visual, dos tokens e dos componentes do LouvorPro.",
};

/**
 * Vitrine do design system (Fase 3 da evolução): só catálogo de
 * identidade, tokens e componentes — nenhum dado de produção.
 * Guia escrito em docs/DESIGN-SYSTEM.md.
 */
export default function DesignSystemPage() {
  return <Showcase />;
}
