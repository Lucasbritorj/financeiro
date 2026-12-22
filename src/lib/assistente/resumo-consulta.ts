import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { normalizarTransacoes, type LinhaTransacao } from "../dashboard-dados";
import { deslocarMes, type TransacaoInsight } from "../insights";
import { lerTodasPaginas } from "../leitura-paginada";
import { consultarCobertura, seloDoMes } from "../para-onde-foi-consulta";
import { mesesComGasto, montarDestinos, sugerirCortes } from "../para-onde-foi";
import { calcularFluxo } from "../previsao-caixa";
import { consultarPrevisao } from "../previsao-consulta";
import { MESES_HISTORICO, montarContexto } from "./contexto";
import { montarResumo, type PrevisaoResumo } from "./resumo";

const soma = (valores: number[]) => valores.reduce((s, v) => s + v, 0);

/** A Análise já traz o mês escolhido e os 3 anteriores; faltam os 3 mais antigos. */
const MESES_JA_LIDOS = 3;

/** Previsão dos próximos 30 dias. Falha aqui vira null: o resto do resumo continua útil. */
async function previsaoDe30Dias(db: SupabaseClient<Database>, hoje: string): Promise<PrevisaoResumo | null> {
  try {
    const dados = await consultarPrevisao(db, hoje);
    const limite = new Date(`${hoje}T12:00:00Z`);
    limite.setUTCDate(limite.getUTCDate() + 29);
    const ate = limite.toISOString().slice(0, 10);
    const fluxo = calcularFluxo(dados.livre, dados.eventos, hoje, ate);
    return {
      ate,
      entradas: soma(fluxo.dias.map((d) => d.entradas)),
      saidas: soma(fluxo.dias.map((d) => d.saidas)),
      menorSaldo: fluxo.minimo,
      dataMenorSaldo: fluxo.dataMinimo,
      livreHoje: dados.livre,
    };
  } catch {
    return null;
  }
}

/**
 * Texto do resumo do mês para copiar. Recebe as transações que a Análise já leu
 * (mês escolhido e 3 anteriores) e lê só o que falta: os 3 meses mais antigos do
 * histórico, a cobertura dos meses usados e a previsão. Erro de consulta sobe, menos o
 * da previsão. Devolve null quando o mês não tem gasto.
 */
export async function consultarResumo(
  db: SupabaseClient<Database>,
  { mes, hoje, transacoes }: { mes: string; hoje: string; transacoes: readonly TransacaoInsight[] },
): Promise<string | null> {
  const corrente = hoje.slice(0, 7);
  const emCurso = mes >= corrente;
  // Cortes usam 3 meses completos: até o escolhido se já acabou, senão até o anterior ao corrente.
  const ultimo = emCurso ? deslocarMes(corrente, -1) : mes;
  const mesesCortes = [deslocarMes(ultimo, -2), deslocarMes(ultimo, -1), ultimo];
  // Num mês futuro distante, a janela dos cortes começa antes do histórico.
  const inicioHistorico = deslocarMes(mes, -MESES_HISTORICO);
  const inicio = `${mesesCortes[0] < inicioHistorico ? mesesCortes[0] : inicioHistorico}-01`;
  const fimAntigos = `${deslocarMes(mes, -MESES_JA_LIDOS)}-01`;

  const [antigos, cobertura, previsao] = await Promise.all([
    lerTodasPaginas((cursor, n) => {
      let q = db.from("vw_movimentos_competencia").select("id, descricao, valor_total, tipo, data_compra, natureza, categorias").gte("data_compra", inicio).lt("data_compra", fimAntigos).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(AbortSignal.timeout(15000));
    }),
    consultarCobertura(db, inicio, `${deslocarMes(mes, 1)}-01`),
    previsaoDe30Dias(db, hoje),
  ]);

  const todas = [...normalizarTransacoes(antigos as LinhaTransacao[]), ...transacoes];
  const contexto = montarContexto(todas, mes, new Date(`${hoje}T12:00:00Z`));
  const destinos = montarDestinos(todas, mesesCortes);
  const conferido = (m: string) => m < corrente && seloDoMes(cobertura, m).conferido;
  return montarResumo({
    contexto,
    mesesParciais: contexto.historico.map((h) => h.mes).filter((m) => !conferido(m)),
    parcial: emCurso ? "o mês ainda não acabou" : conferido(mes) ? null : "falta conferir extrato ou fatura",
    semContas: cobertura.contas.length === 0,
    cortes: sugerirCortes(destinos),
    mesesCortes,
    mesesUsados: mesesComGasto(destinos),
    cortesPrevia: mesesCortes.some((m) => !conferido(m)),
    previsao,
  });
}
