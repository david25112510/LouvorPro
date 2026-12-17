"use client";

import dynamic from "next/dynamic";

// A página pública lê o endereço da sala e faz polling no servidor
// do app — só no navegador, como o remoto. Leve para celular fraco:
// sem tema do telão, sem animação, um snapshot compartilhado.
const FollowAlong = dynamic(
  () =>
    import("@/components/follow/FollowAlong").then((mod) => mod.FollowAlong),
  { ssr: false },
);

export default function FollowAlongPage() {
  return <FollowAlong />;
}
