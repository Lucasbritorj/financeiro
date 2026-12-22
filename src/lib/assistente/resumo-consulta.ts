import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../database.types";
import { normalizarTransacoes, type LinhaTransacao } from "../dashboard-dados";
import { deslocarMes, type TransacaoInsight } from "../insights";
import { lerTodasPaginas } from "../leitura-paginada";
import { consultarCobertura, seloDoMes } from "../para-onde-foi-consulta";
import { montarDestinos, sugerirCortes } from "../para-onde-foi";
import { calcularFluxo } from "../previsao-caixa";
import { consultarPrevisao } from "../previsao-consulta";
import { montarContexto } from "./contexto";
import { montarResumo, type PrevisaoResumo } from "./resumo";

const soma = (valores: number[]) => valores.reduce((s, v) => s + v, 0);

/** Meses de histórico que o contexto do assistente usa, além do mês escolhido. */
const MESES_ANTERIORES = 6;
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
 * histórico, a cobertura dos cortes e a previsão. Erro de consulta sobe, menos o
 * da previsão. Devolve null quando o mês não tem gasto.
 */
export async function consultarResumo(
  db: SupabaseClient<Database>,
  { mes, hoje, transacoes }: { mes: string; hoje: string; transacoes: readonly TransacaoInsight[] },
): Promise<string | null> {
  const corrente = hoje.slice(0, 7);
  const emCurso = mes >= corrente;
  // Cortes usam 3 meses completos: o escolhido se já acabou, senão o anterior.
  const ultimo = emCurso ? deslocarMes(mes, -1) : mes;
  const mesesCortes = [deslocarMes(ultimo, -2), deslocarMes(ultimo, -1), ultimo];
  const inicioCortes = `${mesesCortes[0]}-01`;
  const fimCortes = `${deslocarMes(ultimo, 1)}-01`;
  const inicioAntigos = `${deslocarMes(mes, -MESES_ANTERIORES)}-01`;
  const fimAntigos = `${deslocarMes(mes, -MESES_JA_LIDOS)}-01`;

  const [antigos, cobertura, previsao] = await Promise.all([
    lerTodasPaginas((cursor, n) => {
      let q = db.from("vw_movimentos_competencia").select("id, descricao, valor_total, tipo, data_compra, natureza, categorias").gte("data_compra", inicioAntigos).lt("data_compra", fimAntigos).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(AbortSignal.timeout(15000));
    }),
    consultarCobertura(db, inicioCortes, fimCortes),
    previsaoDe30Dias(db, hoje),
  ]);

  const todas = [...normalizarTransacoes(antigos as LinhaTransacao[]), ...transacoes];
  const cortes = sugerirCortes(montarDestinos(todas, mesesCortes));
  return montarResumo({
    contexto: montarContexto(todas, mes, new Date(`${hoje}T12:00:00Z`)),
    mesesComDados: [...new Set(todas.map((t) => t.data_compra.slice(0, 7)))].sort(),
    // Mês encerrado é o último da janela dos cortes, então a cobertura dele já foi lida.
    parcial: emCurso ? "o mês ainda não acabou" : seloDoMes(cobertura, mes).conferido ? null : "falta conferir extrato ou fatura",
    semContas: cobertura.contas.length === 0,
    cortes,
    cortesPrevia: mesesCortes.some((m) => !seloDoMes(cobertura, m).conferido),
    previsao,
  });
}
