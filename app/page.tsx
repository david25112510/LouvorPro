"use client";

import dynamic from "next/dynamic";

// O app lê o localStorage já na primeira renderização (músicas, setlist e
// configurações), então ele roda só no navegador — sem SSR nesta fase.
const LouvorApp = dynamic(
  () => import("@/components/LouvorApp").then((mod) => mod.LouvorApp),
  { ssr: false },
);

export default function Home() {
  return <LouvorApp />;
}
