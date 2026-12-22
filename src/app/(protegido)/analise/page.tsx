import { createClient } from "@/lib/supabase/server";
import { formatarCentavos } from "@/lib/money";
import { analisarFinancas } from "@/lib/analise";
import Link from "next/link";
import { nomeMes, deslocarMes, resumoDoMes } from "@/lib/insights";
import { ehMesValido, mesCorrenteSaoPaulo, normalizarTransacoes, type LinhaTransacao } from "@/lib/dashboard-dados";
import SeletorMes from '@/components/dashboard/seletor-mes';
import { lerTodasPaginas } from "@/lib/leitura-paginada";
import CartaoObservacao from "@/components/analise/cartao-observacao";
import { hojeSaoPaulo } from "@/lib/data";
import CopiarTexto from "@/components/copiar-texto";
import { consultarResumo } from "@/lib/assistente/resumo-consulta";

// Assistente de análise: leitura determinística dos gastos e ganhos.
// Não é chat — são observações geradas por regras sobre os agregados dos
// últimos 4 meses (o comparativo precisa de histórico).
function inicioJanela(mesISO: string): string {
  const [ano, mes] = mesISO.split("-").map(Number);
  return new Date(Date.UTC(ano, mes - 1 - 3, 1)).toISOString().slice(0, 10);
}

export default async function AnalisePage({searchParams}: {searchParams?:Promise<{mes?:string;resumo?:string}>}={}) {
  const supabase = await createClient();
  const sp=await searchParams;
  const corrente=mesCorrenteSaoPaulo();
  const mes = ehMesValido(sp?.mes) ? sp.mes : corrente;
  const hoje = hojeSaoPaulo();

  const data = await lerTodasPaginas((cursor, tamanho) => {
    let consulta = supabase
    .from("vw_movimentos_competencia")
    .select(
      "id, descricao, valor_total, tipo, data_compra, natureza, categorias"
    )
    .gte("data_compra", inicioJanela(mes))
    .lt("data_compra", `${deslocarMes(mes, 1)}-01`)
    .order("id").limit(tamanho);
    if (cursor) consulta = consulta.gt("id", cursor);
    return consulta.abortSignal(AbortSignal.timeout(15000));
  });

  const transacoes = normalizarTransacoes(data as LinhaTransacao[]);

  const observacoes = analisarFinancas(transacoes, {
    mesISO: mes,
    hojeISO: hoje,
    formatar: formatarCentavos,
    limite: 8,
  });

  // As consultas extras do resumo só rodam quando a pessoa pede (?resumo=1).
  const temGasto = resumoDoMes(transacoes, mes).saidas > 0;
  let resumo: string | null = null;
  let resumoFalhou = false;
  if (temGasto && sp?.resumo === "1") {
    try {
      resumo = await consultarResumo(supabase, { mes, hoje, transacoes });
    } catch {
      resumoFalhou = true;
    }
  }

  return (
    <div className="grid min-w-0 gap-6">
      <div className="grid gap-1">
        <h1 className="serifa text-2xl font-medium">Análise</h1>
        <SeletorMes mes={mes} proximoAtivo={mes<corrente} base="/analise"/>
        <p className="text-sm" style={{ color: "var(--grafite)" }}>
          Uma leitura dos seus números em {nomeMes(mes)} — tendências, limites e
          padrões. Cartão pelo mês da cobrança, movimentos à vista pela data;
          previsões ficam separadas. Os dados são calculados no aplicativo.
        </p>
      </div>

      <section aria-labelledby="resumo-ia" className="vidro-soberano grid min-w-0 gap-3 p-4">
        <h2 id="resumo-ia" className="serifa text-lg font-medium">Resumo para a IA</h2>
        {!temGasto ? (
          <p className="text-sm" style={{ color: "var(--grafite)" }}>
            Não há gasto lançado em {nomeMes(mes)}, então não há o que resumir. Receba o extrato em{" "}
            <Link href="/contas" className="underline">Contas</Link> ou{" "}
            <Link href="/importar" className="underline">importe a fatura</Link> e volte aqui.
          </p>
        ) : resumoFalhou ? (
          <p role="alert" className="text-sm">
            Não foi possível montar o resumo agora. A análise abaixo continua valendo. Tente de novo em instantes.
          </p>
        ) : resumo ? (
          <>
            <p className="text-sm" style={{ color: "var(--grafite)" }}>
              Este é o texto inteiro, já com os números calculados aqui. Copie e cole no Claude para conversar sobre o mês.
              A leitura é educativa e não é recomendação de investimento.
            </p>
            <CopiarTexto texto={resumo} rotulo="Texto do resumo" />
          </>
        ) : (
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            <p className="min-w-0 text-sm" style={{ color: "var(--grafite)" }}>
              Monte um texto com os totais do mês para conversar com a IA. Nada é enviado por este app.
            </p>
            <Link href={`/analise?mes=${mes}&resumo=1`} className="botao-fantasma text-sm">Resumo para a IA</Link>
          </div>
        )}
      </section>

      {observacoes.length === 0 ? (
        <p className="text-sm" style={{ color: "var(--grafite)" }}>
          Ainda não há movimento suficiente neste mês para analisar. Lance ou
          importe algumas transações e volte aqui.
        </p>
      ) : (
        <div className="grid gap-3">
          {observacoes.map((o) => (
            <CartaoObservacao key={o.id} observacao={o} />
          ))}
        </div>
      )}
    </div>
  );
}
