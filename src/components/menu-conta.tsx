"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";

// Menu da conta: <details> nativo (teclado e leitor de tela de graça) com o
// e-mail, o tema e o sair. Fecha com Esc (foco volta ao resumo), clique fora
// e troca de tela. O resumo se chama "Minha conta" porque /contas tem um campo
// "Conta".
export default function MenuConta({ email, children }: { email: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const detalhes = ref.current;
    if (!detalhes) return;
    function aoTeclar(e: KeyboardEvent) {
      if (e.key !== "Escape" || !detalhes?.open) return;
      detalhes.open = false;
      detalhes.querySelector("summary")?.focus();
    }
    function aoClicar(e: Event) {
      if (detalhes?.open && !detalhes.contains(e.target as Node)) detalhes.open = false;
    }
    document.addEventListener("keydown", aoTeclar);
    document.addEventListener("pointerdown", aoClicar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      document.removeEventListener("pointerdown", aoClicar);
    };
  }, []);

  return (
    <details ref={ref} className="menu-conta relative">
      <summary
        aria-label="Minha conta"
        className="grid h-9 w-9 cursor-pointer list-none place-items-center rounded-full border text-sm font-semibold"
        style={{ borderColor: "var(--borda-forte)", color: "var(--giz)" }}
      >
        <span aria-hidden>{email.charAt(0).toUpperCase() || "?"}</span>
      </summary>
      <div
        className="vidro-soberano absolute right-0 top-full z-30 mt-2 grid w-64 max-w-[calc(100vw-2rem)] gap-3 p-4 text-sm"
        style={{ background: "var(--pergaminho)" }}
      >
        <p className="break-words" style={{ color: "var(--grafite)", overflowWrap: "anywhere" }}>
          {email}
        </p>
        <div className="flex items-center gap-3">{children}</div>
      </div>
    </details>
  );
}
