import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { normalizarTransacoes, type LinhaTransacao } from "./dashboard-dados";
import { deslocarMes } from "./insights";
import { lerTodasPaginas } from "./leitura-paginada";
import { montarDestinos, seloMes, sugerirCortes } from "./para-onde-foi";
import { coberturaMes } from "./reserva-inteligente";

/** Dados de cobertura (contas, faturas e lançamentos soltos) entre `inicio` e `fim` (exclusivo). Erro de consulta sobe: nunca vira zero. */
export async function consultarCobertura(db: SupabaseClient<Database>, inicio: string, fim: string) {
  const prazo = () => AbortSignal.timeout(15000);
  const [contas, cartoes, lotes, pendentes, soltos] = await Promise.all([
    lerTodasPaginas((cursor, n) => {
      let q = db.from("contas_bancarias").select("id,nome,data_inicial,fechado_ate").order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(prazo());
    }),
    lerTodasPaginas((cursor, n) => {
      let q = db.from("cartoes_credito").select("id,nome").is("deleted_at", null).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(prazo());
    }),
    lerTodasPaginas((cursor, n) => {
      let q = db.from("lotes_fatura").select("id,cartao_id,competencia").is("desfeita_em", null).gte("competencia", inicio).lt("competencia", fim).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(prazo());
    }),
    lerTodasPaginas((cursor, n) => {
      let q = db.from("linhas_extrato_conta").select("id,conta_id,data").is("movimento_id", null).eq("ignorada", false).gte("data", inicio).lt("data", fim).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(prazo());
    }),
    lerTodasPaginas((cursor, n) => {
      let q = db.from("vw_lancamentos_sem_conta").select("id,data,competencia,em_aberto,valor_total,tipo,forma_pagamento").or(`and(data.gte.${inicio},data.lt.${fim}),and(competencia.gte.${inicio},competencia.lt.${fim})`).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(prazo());
    }),
  ]);
  return { contas, cartoes, lotes, pendentes, soltos };
}
export type Cobertura = Awaited<ReturnType<typeof consultarCobertura>>;

/** Selo de conferência de um mês (YYYY-MM) dentro da janela consultada. */
export function seloDoMes(c: Cobertura, mes: string) {
  return seloMes(coberturaMes(mes, c.contas, c.cartoes, c.lotes, c.pendentes), c.soltos);
}

/** Janela de três meses completos terminando em `ultimo` (YYYY-MM). Erro de consulta sobe: nunca vira zero. */
export async function consultarParaOndeFoi(db: SupabaseClient<Database>, ultimo: string) {
  const meses = [deslocarMes(ultimo, -2), deslocarMes(ultimo, -1), ultimo];
  const inicio = `${meses[0]}-01`;
  const fim = `${deslocarMes(ultimo, 1)}-01`;
  const [movimentos, cobertura] = await Promise.all([
    lerTodasPaginas((cursor, n) => {
      let q = db.from("vw_movimentos_competencia").select("id, descricao, valor_total, tipo, data_compra, natureza, categorias").gte("data_compra", inicio).lt("data_compra", fim).order("id").limit(n);
      if (cursor) q = q.gt("id", cursor);
      return q.abortSignal(AbortSignal.timeout(15000));
    }),
    consultarCobertura(db, inicio, fim),
  ]);
  const destinos = montarDestinos(normalizarTransacoes(movimentos as LinhaTransacao[]), meses);
  return {
    destinos,
    cortes: sugerirCortes(destinos),
    selos: meses.map((m) => seloDoMes(cobertura, m)),
    dinheiroVivo: cobertura.soltos.reduce((s, l) => s + (l.forma_pagamento === "DINHEIRO" && l.tipo === "DESPESA" ? l.valor_total : 0), 0),
    ate: new Date(Date.parse(fim) - 86400000).toISOString().slice(0, 10),
  };
}
export type DadosParaOndeFoi = Awaited<ReturnType<typeof consultarParaOndeFoi>>;
