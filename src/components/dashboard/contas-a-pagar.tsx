import Link from "next/link";
import { formatarCentavos, formatarData, formatarCompetencia } from "@/lib/money";
import type { ContaAPagar } from "@/lib/inicio";
import BotaoAcaoRpc from "@/components/botao-acao-rpc";

// Contas a pagar do Início: só o vencido e o que vence até o fim do mês exibido
// (a mesma lista e o mesmo total do cartão "Falta pagar"). Faturas de cartão e
// boletos têm a mesma natureza (obrigação com vencimento) e dividem a lista.
export default function ContasAPagarInicio({ contas, total, hoje }: { contas: ContaAPagar[] | null; total: number; hoje: string }) {
  return (
    <section className="vidro-soberano min-w-0 p-5 md:p-6" aria-labelledby="contas-a-pagar-titulo">
      <header className="mb-4 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 id="contas-a-pagar-titulo" className="serifa text-lg font-medium">Contas a pagar</h2>
        <span className="text-xs" style={{ color: "var(--grafite)" }}>
          {contas && contas.length > 0 && <span className="numero-soberano">total {formatarCentavos(total)} · </span>}
          <Link href="/faturas" className="underline-offset-2 hover:underline" style={{ color: "var(--ouro)" }}>Ver todas</Link>
        </span>
      </header>
      {contas === null ? (
        <p role="alert" className="text-sm" style={{ color: "var(--telha)" }}>
          Indisponível: não foi possível ler as contas a pagar. Tente de novo em instantes; nenhum total está sendo mostrado.
        </p>
      ) : contas.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--grafite)" }}>
          Nada vencido nem a vencer neste mês. Faturas de cartão e boletos (luz, água, gás…) aparecem aqui, ordenados por vencimento.
        </p>
      ) : (
        <ul className="grid gap-2">
          {contas.map((c) => {
            const vencido = c.data_vencimento < hoje;
            return (
              <li key={`${c.tipo}-${c.origem_id}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b pb-2 last:border-b-0" style={{ borderColor: "var(--borda)" }}>
                <span className={`selo ${c.tipo === "BOLETO" ? "selo-boleto" : "selo-fatura"}`}>{c.tipo === "BOLETO" ? "boleto" : "fatura"}</span>
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{c.descricao}</span>
                <span className="text-xs" style={{ color: "var(--grafite)" }}>{formatarCompetencia(c.competencia)}</span>
                <span className="text-xs" style={{ color: vencido ? "var(--telha)" : "var(--grafite)" }}>
                  {vencido ? "venceu" : "vence"} {formatarData(c.data_vencimento)}
                </span>
                <span className="ml-auto flex items-center gap-3">
                <span className="numero-soberano font-medium">{formatarCentavos(c.valor)}</span>
                {c.tipo === "BOLETO" && c.transacao_id ? (
                  <BotaoAcaoRpc
                    acao={{ rpc: "pagar_boleto", args: { p_transacao_id: c.transacao_id } }}
                    rotulo="Pagar"
                    rotuloPendente="Pagando..."
                    tituloConfirmacao="Pagar boleto"
                    confirmacao={`Marcar "${c.descricao}" como pago? Sai da carteira.`}
                    sucesso="Boleto pago."
                  />
                ) : (
                  <BotaoAcaoRpc
                    acao={{ rpc: "processar_pagamento_fatura", args: { p_fatura_id: c.origem_id } }}
                    rotulo="Pagar"
                    rotuloPendente="Pagando..."
                    tituloConfirmacao="Pagar fatura"
                    confirmacao={`Marcar a fatura de ${formatarCompetencia(c.competencia)} como paga? As parcelas serão quitadas e sai da carteira.`}
                    sucesso="Fatura paga."
                  />
                )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
