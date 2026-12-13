"use client";

import dynamic from "next/dynamic";

// A tela do remoto lê o cookie de sessão e faz polling no servidor
// do app — só no navegador, como o operador.
const RemoteControl = dynamic(
  () =>
    import("@/components/remote/RemoteControl").then(
      (mod) => mod.RemoteControl,
    ),
  { ssr: false },
);

export default function RemotePage() {
  return <RemoteControl />;
}
