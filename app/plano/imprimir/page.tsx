"use client";

import dynamic from "next/dynamic";

// O plano imprimível lê o localStorage já na primeira renderização,
// então roda só no navegador — sem SSR, como a home.
const PrintablePlan = dynamic(
  () =>
    import("@/components/setlist/PrintablePlan").then(
      (mod) => mod.PrintablePlan,
    ),
  { ssr: false },
);

export default function ImprimirPlanoPage() {
  return <PrintablePlan />;
}
