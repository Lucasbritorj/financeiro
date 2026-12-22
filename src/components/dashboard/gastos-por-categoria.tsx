import Link from "next/link";
import { formatarCentavos } from "@/lib/money";
import type { GastoCategoria } from "@/lib/insights";

function avisoOrcamento({ gasto, orcamento }: GastoCategoria) {
  if (orcamento === null || gasto === 0) return null;
  if (gasto > orcamento) return { texto: "estourou o orçamento", cor: "var(--telha)" };
  return gasto >= orcamento * 0.8 ? { texto: "80% ou mais do orçamento", cor: "var(--ouro)" } : null;
}

// Gastos do mês por categoria em barras horizontais, do maior para o menor.
// Valor e percentual também em texto: a barra sozinha não carrega o número.
export default function GastosPorCategoria({ categorias }: { categorias: GastoCategoria[] }) {
  const total = categorias.reduce((soma, c) => soma + c.gasto, 0);
  const ordenadas = [...categorias].sort((a, b) => b.gasto - a.gasto);
  return (
    <section className="vidro-soberano min-w-0 p-5 md:p-6" aria-labelledby="gastos-categoria-titulo">
      <h2 id="gastos-categoria-titulo" className="serifa mb-4 text-lg font-medium">Gastos por categoria</h2>
      {total === 0 ? (
        <p className="text-sm" style={{ color: "var(--grafite)" }}>
          Sem despesas neste mês ainda. Lance uma transação ou envie um arquivo para ver a distribuição por categoria.
        </p>
      ) : (
        <ul className="grid gap-3">
          {ordenadas.map((c) => {
            const pct = (c.gasto / total) * 100;
            const aviso = avisoOrcamento(c);
            return (
              <li key={c.id ?? "sem"} className="grid gap-1.5">
                <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 text-sm">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <Link href={`/transacoes?categoria=${c.id ?? "sem"}`} className="underline-offset-2 hover:underline" title={`Ver transações de ${c.nome}`}>{c.nome}</Link>
                    {aviso && <b className="ml-2 text-xs font-semibold" style={{ color: aviso.cor }}>{aviso.texto}</b>}
                  </span>
                  <span className="numero-soberano whitespace-nowrap">
                    {formatarCentavos(c.gasto)}{c.orcamento !== null && <small style={{ color: "var(--grafite)" }}> de {formatarCentavos(c.orcamento)}</small>} <small style={{ color: "var(--grafite)" }}>· {pct > 0 && pct < 1 ? "<1" : Math.round(pct)}%</small>
                  </span>
                </div>
                <span className="envelope-trilha" aria-hidden="true">
                  <i style={{ width: `${pct}%`, background: c.cor ?? "var(--grafite)" }} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
