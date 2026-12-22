"use client";

import { useState } from "react";

/** Mostra o texto inteiro antes de copiar. Se a cópia falhar, ele continua selecionável. */
export default function CopiarTexto({ texto, rotulo, desabilitado = false }: { texto: string; rotulo: string; desabilitado?: boolean }) {
  // Guarda o que foi copiado: se o texto muda depois, o aviso some sozinho.
  const [copiado, setCopiado] = useState<string | null>(null);
  const [falhou, setFalhou] = useState(false);

  async function copiar() {
    setFalhou(false);
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(texto);
    } catch {
      setFalhou(true);
    }
  }

  return (
    <div className="grid min-w-0 gap-3">
      <label className="grid min-w-0 gap-1 text-sm">
        {rotulo}
        <textarea readOnly value={texto} rows={10} className="campo-soberano w-full min-w-0 text-xs" onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={copiar} disabled={desabilitado} className="botao-soberano text-sm">Copiar texto</button>
        <span role="status" className="text-sm" style={{ color: "var(--grafite)" }}>
          {falhou ? "Não foi possível copiar. Selecione o texto acima e copie à mão." : copiado === texto ? "Copiado. Cole no Claude." : ""}
        </span>
      </div>
      <p className="text-xs" style={{ color: "var(--grafite)" }}>
        O app não envia nada. Ao colar no Claude, este texto fica no histórico da sua conta lá.
      </p>
    </div>
  );
}
