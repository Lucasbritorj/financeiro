"use client";

import { useEffect, useId, useRef, useState, type ComponentProps } from "react";
import NovaTransacaoForm from "@/components/nova-transacao-form";

// "Novo lançamento": botão que mostra o formulário atual logo abaixo das ações.
// O formulário fica sempre montado e só ganha `hidden` ao fechar — assim o que
// foi digitado sobrevive a Esc e a um novo clique. `children` são as outras
// ações da linha (ex.: exportar CSV).
export default function NovoLancamento({
  children,
  ...props
}: ComponentProps<typeof NovaTransacaoForm> & { children?: React.ReactNode }) {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const painel = useRef<HTMLDivElement>(null);
  const id = useId();

  useEffect(() => {
    if (aberto) painel.current?.querySelector<HTMLElement>("select, input, textarea")?.focus();
  }, [aberto]);

  function aoTeclar(e: React.KeyboardEvent) {
    if (e.key !== "Escape") return;
    setAberto(false);
    botao.current?.focus();
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <button
          ref={botao}
          type="button"
          className="botao-soberano text-sm"
          aria-expanded={aberto}
          aria-controls={id}
          onClick={() => setAberto((a) => !a)}
        >
          Novo lançamento
        </button>
        {children}
      </div>
      <div ref={painel} id={id} hidden={!aberto} onKeyDown={aoTeclar}>
        <NovaTransacaoForm {...props} />
      </div>
    </>
  );
}
