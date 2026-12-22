import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import { deslocarMes } from "./insights";
import { limiteContasAPagar, mesDeConferencia, itensParaConferir, type ContaAPagar } from "./inicio";
import { consultarCobertura, seloDoMes } from "./para-onde-foi-consulta";

type DB = SupabaseClient<Database>;

/**
 * TODAS as contas a pagar vencidas ou até o fim do mês exibido. A view não tem
 * id único (BOLETO e FATURA têm origens diferentes), então pagina por tipo e
 * origem_id, como planejamento-consulta.ts. Erro sobe: nunca vira lista vazia.
 */
export async function consultarContasAPagar(db: DB, hoje: string, mes: string): Promise<ContaAPagar[]> {
  const limite = limiteContasAPagar(hoje, mes);
  const linhas: ContaAPagar[] = [];
  for (const tipo of ["BOLETO", "FATURA"]) {
    let cursor: string | null = null;
    for (;;) {
      let q = db.from("vw_contas_a_pagar").select("tipo, origem_id, transacao_id, descricao, competencia, data_vencimento, status, valor").eq("tipo", tipo).lt("data_vencimento", limite).order("origem_id").limit(500).abortSignal(AbortSignal.timeout(15000));
      if (cursor) q = q.gt("origem_id", cursor);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      if (!data) throw new Error("Consulta de contas sem resposta.");
      if (data.length === 0) break;
      const proximo = data[data.length - 1].origem_id as string;
      if (cursor && proximo <= cursor) throw new Error("Consulta de contas não avançou.");
      linhas.push(...(data as ContaAPagar[]));
      cursor = proximo;
      if (linhas.length > 100_000) throw new Error("Há mais de 100 mil contas; reduza o histórico.");
    }
  }
  return linhas.sort((a, b) => a.data_vencimento.localeCompare(b.data_vencimento) || a.origem_id.localeCompare(b.origem_id));
}

/** Itens a conferir no mês de referência, com as mesmas funções e consultas de Para onde foi. */
export async function consultarFaltaConferir(db: DB, mes: string, mesCorrente: string) {
  const mesRef = mesDeConferencia(mes, mesCorrente);
  const incluiCorrente = mes === mesCorrente;
  const inicio = `${mesRef}-01`;
  const fim = `${deslocarMes(incluiCorrente ? mesCorrente : mesRef, 1)}-01`;
  const cobertura = await consultarCobertura(db, inicio, fim);
  const pendentes = cobertura.pendentes.filter((p) => p.data.slice(0, 7) === mesCorrente).length;
  return {
    mesRef,
    temConta: cobertura.contas.length > 0,
    itens: itensParaConferir(seloDoMes(cobertura, mesRef).faltas, mesRef, incluiCorrente ? { mesCorrente, pendentes } : null),
  };
}
